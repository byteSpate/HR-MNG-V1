import assert from "node:assert/strict"
import { test } from "node:test"

import type { AccountListFacts, SalesAccountSummary } from "@/lib/api/types"
import { ACCOUNT_NEEDS, inAccountTab, matchesNeed, sortAccounts } from "./account-list"

const NOW = new Date("2026-12-31T06:00:00Z")
const facts = (over: Partial<AccountListFacts> = {}): AccountListFacts => ({
  openDealCount: 0, openDealAmount: null, wonThisYearAmount: null, lastActivityAt: null, nextMeetingAt: null, hasChampion: true, unverifiedContactCount: 0, ...over,
})
const account = (id: string, over: Partial<SalesAccountSummary> = {}) =>
  ({ id, name: id, ownerName: "Owner", status: "ACTIVE", ownerActive: true, viewerIsOwner: false, canManage: false, ...over }) as SalesAccountSummary

test("each tab holds the accounts its name says", () => {
  assert.ok(inAccountTab(account("a"), "all"))
  assert.ok(inAccountTab(account("a"), "active"))
  assert.ok(!inAccountTab(account("a"), "notActive"))
  assert.ok(inAccountTab(account("a", { status: "INACTIVE" }), "notActive"))
  assert.ok(inAccountTab(account("a", { ownerActive: false }), "needOwner"))
})

test("no activity in 30 days counts an account nobody ever touched, and not day 30 itself", () => {
  assert.ok(matchesNeed(facts(), "cold", NOW))
  assert.ok(matchesNeed(facts({ lastActivityAt: "2026-11-29T06:00:00Z" }), "cold", NOW))
  assert.ok(!matchesNeed(facts({ lastActivityAt: "2026-12-01T06:00:00Z" }), "cold", NOW))
})

test("the other needs read their own fact, and an account with no facts matches none", () => {
  assert.ok(matchesNeed(facts({ openDealCount: 1 }), "open", NOW))
  assert.ok(matchesNeed(facts({ hasChampion: false }), "noChampion", NOW))
  assert.ok(matchesNeed(facts({ unverifiedContactCount: 2 }), "unverified", NOW))
  for (const need of ACCOUNT_NEEDS) assert.ok(!matchesNeed(undefined, need, NOW))
})

test("an empty value sorts last both ways", () => {
  const rows = [account("none"), account("small"), account("big")]
  const all = { none: facts(), small: facts({ openDealAmount: "9.00" }), big: facts({ openDealAmount: "100.00" }) }
  assert.deepEqual(sortAccounts(rows, all, "open", "desc").map((r) => r.id), ["big", "small", "none"])
  assert.deepEqual(sortAccounts(rows, all, "open", "asc").map((r) => r.id), ["small", "big", "none"])
})

test("names sort by letter whatever the capitals, and You puts your own first", () => {
  assert.deepEqual(sortAccounts([account("beta"), account("Alpha")], {}, "name", "asc").map((r) => r.id), ["Alpha", "beta"])
  const mine = account("mine", { viewerIsOwner: true, canManage: true })
  const help = account("help", { canManage: true })
  assert.deepEqual(sortAccounts([account("x"), help, mine], {}, "you", "asc").map((r) => r.id), ["mine", "help", "x"])
})
