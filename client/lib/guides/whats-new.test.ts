import assert from "node:assert/strict"
import { existsSync } from "node:fs"
import test from "node:test"

import type { Role, SalesRole } from "@/lib/api/types"
import { newsFor } from "./whats-new"

const ROLES: Role[] = ["SUPER_ADMIN", "HR_ADMIN", "FINANCE_OFFICER", "REPORTING_MANAGER", "EMPLOYEE"]
const ids = (role: Role, salesRole: SalesRole | null = null) => newsFor({ role, salesRole }).map((item) => item.id)

test("each person reads only about the pages they can open", () => {
  assert.deepEqual(ids("EMPLOYEE"), [])
  assert.deepEqual(ids("EMPLOYEE", "SALES_USER"), ["funnel", "stages", "won"])
  assert.deepEqual(ids("EMPLOYEE", "SALES_MANAGER"), ["funnel", "stages", "won", "weekly"])
  assert.deepEqual(ids("HR_ADMIN"), ["sales-team"])
  assert.deepEqual(ids("SUPER_ADMIN"), ["sales-team", "funnel", "stages", "won", "weekly"])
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
