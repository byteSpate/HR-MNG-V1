import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"

import type { Role, SalesRole } from "@/lib/api/types"
import { NEWS_ID, newsFor, newsIsDone } from "./whats-new"

const ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "FINANCE_OFFICER", "REPORTING_MANAGER", "EMPLOYEE"]
const ids = (role: Role, salesRole: SalesRole | null = null) => newsFor({ role, salesRole }).map((item) => item.id)

test("each person reads only about the pages they can open", () => {
  const sales = ["tasks", "connected", "new-opportunity", "phone"]
  assert.deepEqual(ids("EMPLOYEE"), [])
  assert.deepEqual(ids("HR_ADMIN"), [])
  assert.deepEqual(ids("EMPLOYEE", "SALES_USER"), sales)
  assert.deepEqual(ids("EMPLOYEE", "SALES_MANAGER"), sales)
  assert.deepEqual(ids("SUPER_ADMIN"), sales)
})

test("a seller is sent to their own accounts, and a manager to every account", () => {
  const href = (role: Role, salesRole: SalesRole | null) => newsFor({ role, salesRole }).find((item) => item.id === "new-opportunity")?.href
  assert.equal(href("EMPLOYEE", "SALES_USER"), "/sales/my-accounts")
  assert.equal(href("EMPLOYEE", "SALES_MANAGER"), "/sales/accounts")
  assert.equal(href("SUPER_ADMIN", null), "/sales/accounts")
})

test("every button opens a page that exists", () => {
  for (const role of ROLES) {
    for (const { id, href } of newsFor({ role, salesRole: "SALES_USER" })) {
      if (!href) continue
      assert.ok(["app/(dashboard)", "app/(sales)"].some((group) => existsSync(`${group}${href}/page.tsx`)), `${role} ${id}: ${href}`)
    }
  }
})

test("the words are short and in both languages", () => {
  for (const role of ROLES) {
    for (const { title, text } of newsFor({ role, salesRole: "SALES_USER" })) {
      for (const words of [title, text]) {
        assert.ok(words.en && /[\u0980-\u09ff]/.test(words.bn), words.en)
        assert.ok(!/[—–]/.test(words.en + words.bn), words.en)
        for (const sentence of words.en.split(/[.?!] /)) assert.ok(sentence.split(" ").length <= 20, sentence)
      }
    }
  }
})

test("a person with no news is done with it at once, so the announcement window can open", () => {
  assert.equal(newsIsDone({ role: "EMPLOYEE", salesRole: null }, undefined), true)
  assert.equal(newsIsDone({ role: "HR_ADMIN", salesRole: null }, ["2027-02"]), true)
  assert.equal(newsIsDone({ role: "EMPLOYEE", salesRole: "SALES_USER" }, ["2027-02"]), false)
  assert.equal(newsIsDone({ role: "EMPLOYEE", salesRole: "SALES_USER" }, [NEWS_ID]), true)
})
