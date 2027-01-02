import assert from "node:assert/strict"
import { test } from "node:test"

import { freeChallenges } from "./challenges"

const row = (id: string, over = {}) => ({ id, solvedAt: null, opportunity: null, opportunityHidden: false, ...over })

test("only the challenges that an Opportunity can still take are offered", () => {
  const list = [
    row("free"),
    row("solved", { solvedAt: "2027-01-01" }),
    row("taken", { opportunity: { id: "o1", serial: "S1", name: "Backup" } }),
    row("taken-by-one-I-cannot-see", { opportunityHidden: true }),
  ]
  assert.deepEqual(freeChallenges(list).map((c) => c.id), ["free"])
})

test("the one this Opportunity already has stays in the list, even when it is solved", () => {
  const mine = row("mine", { solvedAt: "2027-01-01", opportunity: { id: "o1", serial: "S1", name: "Backup" } })
  assert.deepEqual(freeChallenges([mine, row("free")], "mine").map((c) => c.id), ["mine", "free"])
})
