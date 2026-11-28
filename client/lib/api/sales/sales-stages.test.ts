import assert from "node:assert/strict"
import test from "node:test"

import type { OpportunityStage, SalesTrack } from "../types"
import { NETWORKING_STAGES, SOFTWARE_STAGES } from "./stages"
import {
  fitsPair, nearestSalesStage, nearestWorkStage, nextWorkStage, NETWORKING_SALES_STAGES, pickPair,
  SOFTWARE_SALES_STAGES, salesStagesFor,
} from "./sales-stages"

// The spec's rule table, written out again here on purpose. The server has its
// own copy and its own test. A typo in either copy fails against this one.
const RULES: Record<SalesTrack, [OpportunityStage, number, number][]> = {
  NETWORKING: [
    ["ON_DECK", 1, 4], ["DISCOVERY_QUALIFICATION", 2, 5], ["SOLUTIONING", 2, 7], ["DEMO_POC", 2, 7],
    ["BID_SUBMISSION", 5, 9], ["TECHNICAL_WIN", 5, 10], ["TECHNICAL_LOSS", 1, 9],
  ],
  SOFTWARE_DEVELOPMENT: [
    ["ON_DECK", 1, 4], ["REQUIREMENT_GATHERING", 2, 4], ["BRD_SRS", 2, 7], ["DEMO_POC", 2, 7],
    ["PROPOSAL_SUBMISSION", 2, 9], ["TECHNICAL_WIN", 5, 10], ["TECHNICAL_LOSS", 1, 9],
  ],
}

test("each track has ten sales stages, and the two lists share only the first", () => {
  assert.equal(NETWORKING_SALES_STAGES.length, 10)
  assert.equal(SOFTWARE_SALES_STAGES.length, 10)
  assert.equal(salesStagesFor("NETWORKING"), NETWORKING_SALES_STAGES)
  assert.equal(salesStagesFor("SOFTWARE_DEVELOPMENT"), SOFTWARE_SALES_STAGES)
  assert.deepEqual(NETWORKING_SALES_STAGES.filter((s) => SOFTWARE_SALES_STAGES.includes(s)), ["PENDING_INITIAL_MEETING"])
  assert.equal(NETWORKING_SALES_STAGES[9], "PURCHASE_ORDER_RECEIVED")
  assert.equal(SOFTWARE_SALES_STAGES[9], "WORK_ORDER_RECEIVED")
})

test("the rule table covers every Technical Stage of both tracks", () => {
  assert.deepEqual(RULES.NETWORKING.map((r) => r[0]), NETWORKING_STAGES)
  assert.deepEqual(RULES.SOFTWARE_DEVELOPMENT.map((r) => r[0]), SOFTWARE_STAGES)
})

for (const track of ["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const) {
  for (const [work, min, max] of RULES[track]) {
    test(`${track} ${work} allows sales stages ${min} to ${max} only`, () => {
      salesStagesFor(track).forEach((sales, index) => {
        const number = index + 1
        assert.equal(fitsPair(track, work, sales), number >= min && number <= max, `${work} with sales stage ${number}`)
      })
    })
  }
}

test("a sales stage of the other track never fits", () => {
  assert.equal(fitsPair("NETWORKING", "SOLUTIONING", "NEED_UNDERSTOOD"), false)
})

test("nearestSalesStage clamps to the nearest allowed stage", () => {
  assert.equal(nearestSalesStage("NETWORKING", "BID_SUBMISSION", "AWARENESS"), "PROJECT_FUNDED_AND_KICKED_OFF")
  assert.equal(nearestSalesStage("NETWORKING", "ON_DECK", "DECISION_TO_FUND"), "BUDGET_AND_TIMING_DETERMINATION")
  assert.equal(nearestSalesStage("NETWORKING", "DEMO_POC", "AWARENESS"), "AWARENESS")
})

test("nearestWorkStage picks the allowed Technical Stage closest to the current one, the earlier on a tie", () => {
  assert.equal(nearestWorkStage("NETWORKING", "SOLUTIONING", "DECISION_TO_FUND"), "BID_SUBMISSION")
  assert.equal(nearestWorkStage("NETWORKING", "BID_SUBMISSION", "AWARENESS"), "DEMO_POC")
  assert.equal(nearestWorkStage("NETWORKING", "DEMO_POC", "AWARENESS"), "DEMO_POC")
  assert.equal(nearestWorkStage("NETWORKING", "DEMO_POC", "PURCHASE_ORDER_RECEIVED"), "TECHNICAL_WIN")
})

test("Technical Loss is never picked for the user", () => {
  // From Technical Win, Technical Loss is the closest stage that allows stage 1.
  assert.equal(nearestWorkStage("NETWORKING", "TECHNICAL_WIN", "PENDING_INITIAL_MEETING"), "ON_DECK")
})

test("pickPair: the other stage stays when it still fits", () => {
  const result = pickPair("NETWORKING", { work: "SOLUTIONING", sales: "AWARENESS" }, { work: "DEMO_POC" })
  assert.deepEqual(result, { work: "DEMO_POC", sales: "AWARENESS", moved: null })
})

test("pickPair: the sales stage moves when the new Technical Stage does not allow it, and says so", () => {
  const result = pickPair("NETWORKING", { work: "SOLUTIONING", sales: "AWARENESS" }, { work: "BID_SUBMISSION" })
  assert.deepEqual(result, { work: "BID_SUBMISSION", sales: "PROJECT_FUNDED_AND_KICKED_OFF", moved: "sales" })
})

test("pickPair: the Technical Stage moves when the new sales stage does not fit it, and says so", () => {
  const result = pickPair("NETWORKING", { work: "SOLUTIONING", sales: "AWARENESS" }, { sales: "DECISION_TO_FUND" })
  assert.deepEqual(result, { work: "BID_SUBMISSION", sales: "DECISION_TO_FUND", moved: "work" })
})

test("pickPair: an Opportunity with no sales stage keeps none when the Technical Stage moves", () => {
  for (const work of NETWORKING_STAGES) {
    const result = pickPair("NETWORKING", { work: "ON_DECK", sales: null }, { work })
    assert.deepEqual(result, { work, sales: null, moved: null })
  }
})

test("pickPair: picking a sales stage on an Opportunity with none still works", () => {
  const result = pickPair("SOFTWARE_DEVELOPMENT", { work: "BRD_SRS", sales: null }, { sales: "NEED_UNDERSTOOD" })
  assert.deepEqual(result, { work: "BRD_SRS", sales: "NEED_UNDERSTOOD", moved: null })
})

test("nextWorkStage stops at the quote stage: Win and Loss are picked by hand", () => {
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "BRD_SRS"), "DEMO_POC")
  assert.equal(nextWorkStage("NETWORKING", "ON_DECK"), "DISCOVERY_QUALIFICATION")
  assert.equal(nextWorkStage("NETWORKING", "DEMO_POC"), "BID_SUBMISSION")
  assert.equal(nextWorkStage("NETWORKING", "BID_SUBMISSION"), null)
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "TECHNICAL_WIN"), null)
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "TECHNICAL_LOSS"), null)
})

test("pickPair: picking Not set clears the sales stage and never moves the Technical Stage", () => {
  const result = pickPair("NETWORKING", { work: "SOLUTIONING", sales: "AWARENESS" }, { sales: null })
  assert.deepEqual(result, { work: "SOLUTIONING", sales: null, moved: null })
})
