import assert from "node:assert/strict"
import { test } from "node:test"

import { ALL_QUARTERS, currentQuarter, quarterChoices, quarterFilterChoices } from "./quarters"

const DEC = new Date(2026, 11, 20)

test("every quarter of this year and the next two, in order", () => {
  const choices = quarterChoices(DEC)
  assert.equal(choices.length, 12)
  assert.equal(choices[0].value, "2026-Q1")
  assert.equal(choices[11].value, "2028-Q4")
  assert.ok(choices.some((c) => c.value === "2027-Q2" && c.label === "Q2 2027"))
})

test("the current quarter says so", () => {
  assert.equal(currentQuarter(DEC), "2026-Q4")
  assert.equal(currentQuarter(new Date(2027, 3, 1)), "2027-Q2")
  assert.equal(quarterChoices(DEC)[3].label, "This quarter (Q4 2026)")
})

test("the filter starts with All quarters, then No closing date", () => {
  assert.deepEqual(quarterFilterChoices(DEC).slice(0, 2), [
    { value: ALL_QUARTERS, label: "All quarters" },
    { value: "NONE", label: "No closing date" },
  ])
  assert.equal(quarterFilterChoices(DEC).length, 14)
})
