import assert from "node:assert/strict"
import { test } from "node:test"

import type { OpportunitySummary } from "@/lib/api/types"
import { closeChecks, targetEffect } from "./close-check"

const deal = (over: object = {}) => ({ track: "NETWORKING", quotes: [], lines: [], unmarginedLineCount: 0, ...over }) as unknown as OpportunitySummary
const line = (supplier: object | null) => ({ supplier })
const ready = (d: OpportunitySummary, people = { champion: true, economicBuyer: true }) => Object.fromEntries(closeChecks(d, people).map((c) => [c.key, c.ready]))

test("an empty Networking Opportunity is ready in nothing but its people", () => {
  assert.deepEqual(ready(deal()), { quote: false, supplier: false, margin: false, people: true })
})

test("one product with no supplier or no margin keeps that check open", () => {
  const d = deal({ quotes: [{}], lines: [line({}), line(null)], unmarginedLineCount: 1 })
  assert.deepEqual(ready(d), { quote: true, supplier: false, margin: false, people: true })
  assert.deepEqual(ready(deal({ quotes: [{}], lines: [line({})] })), { quote: true, supplier: true, margin: true, people: true })
})

test("software buys nothing, so it has no supplier or margin check", () => {
  assert.deepEqual(Object.keys(ready(deal({ track: "SOFTWARE_DEVELOPMENT" }))), ["quote", "people"])
})

test("people need both the Champion and the Economic Buyer, and unknown is not asked", () => {
  assert.equal(ready(deal(), { champion: true, economicBuyer: false }).people, false)
  assert.equal(closeChecks(deal(), undefined).some((c) => c.key === "people"), false)
})

test("the target bar adds this win to what is already won, and never divides by nothing", () => {
  assert.deepEqual(targetEffect({ target: "1000.00", valueWon: "350.00" }, "430.00"), { now: 35, after: 78 })
  assert.deepEqual(targetEffect({ target: "1000.00", valueWon: "900.00" }, "600.00"), { now: 90, after: 150 })
  assert.equal(targetEffect({ target: null, valueWon: "0.00" }, "10"), null)
  assert.equal(targetEffect({ target: "0.00", valueWon: "0.00" }, "10"), null)
  assert.equal(targetEffect({ target: "1000.00", valueWon: "0.00" }, null), null)
})
