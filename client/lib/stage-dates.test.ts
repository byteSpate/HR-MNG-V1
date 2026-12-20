import assert from "node:assert/strict"
import { test } from "node:test"

import { earliestMove, quarterNote, startNote } from "./stage-dates"

const row = (stage: string, reachedOn: string | null, isCurrent = false) => ({ id: stage, stage, reachedOn, isCurrent })

test("a move cannot be dated before the stage it leaves", () => {
  assert.equal(earliestMove([row("ON_DECK", "2026-12-01"), row("DEMO_POC", "2026-12-16", true)]), "2026-12-16")
})

test("the opening stage alone sets no limit, so late entries can have their real dates", () => {
  assert.equal(earliestMove([row("ON_DECK", "2026-12-20", true)]), undefined)
})

test("a stage whose date nobody knows sets no limit", () => {
  assert.equal(earliestMove([row("AWARENESS", null, true)]), undefined)
  assert.equal(earliestMove([]), undefined)
  assert.equal(earliestMove([row("AWARENESS", "2026-12-01"), row("DECISION_TO_FUND", "2026-12-05")]), undefined)
})

test("a Won date in another quarter says which quarter the sale counts in", () => {
  assert.equal(quarterNote("2026-09-30", "2026-12-20"), "This sale will count in Q3 2026.")
  assert.equal(quarterNote("2026-10-01", "2026-12-20"), null)
  assert.equal(quarterNote("", "2026-12-20"), null)
})

test("a Won date before the app started says money cannot be recorded", () => {
  assert.match(startNote("2026-08-31", "2026-09-01") ?? "", /money cannot be recorded/)
  assert.equal(startNote("2026-09-01", "2026-09-01"), null)
})
