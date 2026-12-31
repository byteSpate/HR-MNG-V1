import assert from "node:assert/strict"
import { test } from "node:test"

import { salesStageMeter } from "./sales-stage-meter"

test("ten blocks in the server's three groups: 1 to 4, 5 to 7, 8 to 10", () => {
  for (const track of ["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const) {
    assert.deepEqual(salesStageMeter(track, null).groups.map((g) => [g.forecast, g.stages.length, g.range]), [["PIPELINE", 4, "1 to 4"], ["BEST_CASE", 3, "5 to 7"], ["COMMIT", 3, "8 to 10"]])
  }
})

test("it fills up to the stage, names its group and says what comes next", () => {
  const meter = salesStageMeter("NETWORKING", "PROJECT_FUNDED_AND_KICKED_OFF")
  assert.equal(meter.position, 5)
  assert.equal(meter.forecast, "BEST_CASE")
  assert.equal(meter.next, "SOLUTION_SHARED_COMPETITIVE_POSITION")
  assert.equal(meter.groups.flatMap((g) => g.stages).filter((s) => s.reached).length, 5)
})

test("not set fills nothing and starts at the first stage, and the last stage has no next", () => {
  const empty = salesStageMeter("NETWORKING", null)
  assert.equal(empty.position, 0)
  assert.equal(empty.forecast, "NOT_SET")
  assert.equal(empty.next, "PENDING_INITIAL_MEETING")
  assert.equal(salesStageMeter("NETWORKING", "PURCHASE_ORDER_RECEIVED").next, null)
})

test("a stage from the other track counts as not placed, not as stage 0 of this one", () => {
  assert.equal(salesStageMeter("SOFTWARE_DEVELOPMENT", "AWARENESS").position, 0)
})
