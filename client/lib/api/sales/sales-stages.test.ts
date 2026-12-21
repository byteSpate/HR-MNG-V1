import assert from "node:assert/strict"
import test from "node:test"

import { nextWorkStage, NETWORKING_SALES_STAGES, SOFTWARE_SALES_STAGES, salesStagesFor } from "./sales-stages"

test("each track has ten sales stages, and the two lists share only the first", () => {
  assert.equal(NETWORKING_SALES_STAGES.length, 10)
  assert.equal(SOFTWARE_SALES_STAGES.length, 10)
  assert.equal(salesStagesFor("NETWORKING"), NETWORKING_SALES_STAGES)
  assert.equal(salesStagesFor("SOFTWARE_DEVELOPMENT"), SOFTWARE_SALES_STAGES)
  assert.deepEqual(NETWORKING_SALES_STAGES.filter((s) => SOFTWARE_SALES_STAGES.includes(s)), ["PENDING_INITIAL_MEETING"])
  assert.equal(NETWORKING_SALES_STAGES[9], "PURCHASE_ORDER_RECEIVED")
  assert.equal(SOFTWARE_SALES_STAGES[9], "WORK_ORDER_RECEIVED")
})

test("nextWorkStage stops at the quote stage: Win and Loss are picked by hand", () => {
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "BRD_SRS"), "DEMO_POC")
  assert.equal(nextWorkStage("NETWORKING", "ON_DECK"), "DISCOVERY_QUALIFICATION")
  assert.equal(nextWorkStage("NETWORKING", "DEMO_POC"), "BID_SUBMISSION")
  assert.equal(nextWorkStage("NETWORKING", "BID_SUBMISSION"), null)
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "TECHNICAL_WIN"), null)
  assert.equal(nextWorkStage("SOFTWARE_DEVELOPMENT", "TECHNICAL_LOSS"), null)
})
