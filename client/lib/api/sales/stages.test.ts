import assert from "node:assert/strict"
import test from "node:test"

import { BEFORE_QUOTE_STAGES, NETWORKING_STAGES, QUOTED_STAGES, quoteAskFor, SOFTWARE_STAGES, STAGE_LINK_FIELDS, stagesFor } from "./stages"

test("Networking has the seven Technical Stages, in order", () => {
  assert.deepEqual(NETWORKING_STAGES, [
    "ON_DECK", "DISCOVERY_QUALIFICATION", "SOLUTIONING", "DEMO_POC",
    "BID_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
  ])
})

test("Software has the seven Technical Stages, in order", () => {
  assert.deepEqual(SOFTWARE_STAGES, [
    "ON_DECK", "REQUIREMENT_GATHERING", "BRD_SRS", "DEMO_POC",
    "PROPOSAL_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
  ])
})

test("each track offers its own stages", () => {
  assert.equal(stagesFor("NETWORKING"), NETWORKING_STAGES)
  assert.equal(stagesFor("SOFTWARE_DEVELOPMENT"), SOFTWARE_STAGES)
})

test("five stages ask for a link, in easy words", () => {
  const expected: Record<string, [string, string, string]> = {
    REQUIREMENT_GATHERING: ["Requirement document", "No requirement document link added yet.", "Requirement v1"],
    SOLUTIONING: ["Design files", "No design file link added yet.", "Design v1"],
    BRD_SRS: ["BRD and SRS files", "No BRD or SRS link added yet.", "BRD v1"],
    DEMO_POC: ["Validation report", "No validation report link added yet.", "Validation v1"],
    BID_SUBMISSION: ["Costing and BOQ link", "No costing or BOQ link added yet.", "Costing v1"],
  }
  assert.deepEqual(Object.keys(STAGE_LINK_FIELDS).sort(), Object.keys(expected).sort())
  for (const [stage, [title, empty, placeholder]] of Object.entries(expected)) {
    const box = STAGE_LINK_FIELDS[stage as keyof typeof STAGE_LINK_FIELDS]
    assert.equal(box?.title, title, `${stage} title`)
    assert.equal(box?.empty, empty, `${stage} empty text`)
    assert.equal(box?.namePlaceholder, placeholder, `${stage} name hint`)
  }
})

test("only Bid & Submission has the costing box", () => {
  const costing = Object.entries(STAGE_LINK_FIELDS).filter(([, box]) => box?.kind === "COSTING_BOQ")
  assert.deepEqual(costing.map(([stage]) => stage), ["BID_SUBMISSION"])
})

test("before quotation is the first four stages of each track, like the server", () => {
  assert.deepEqual(BEFORE_QUOTE_STAGES.NETWORKING, NETWORKING_STAGES.slice(0, 4))
  assert.deepEqual(BEFORE_QUOTE_STAGES.SOFTWARE_DEVELOPMENT, SOFTWARE_STAGES.slice(0, 4))
  for (const track of ["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const) {
    for (const stage of BEFORE_QUOTE_STAGES[track]) assert.equal(QUOTED_STAGES.has(stage), false, `${stage} is before the quote`)
  }
})

test("the first move into a quote stage needs the quote, and nothing else asks", () => {
  assert.equal(quoteAskFor("BID_SUBMISSION", { offeredOn: null }), "REQUIRED")
  assert.equal(quoteAskFor("PROPOSAL_SUBMISSION", { offeredOn: null }), "REQUIRED")
  assert.equal(quoteAskFor("TECHNICAL_WIN", { offeredOn: null }), "REQUIRED")
  assert.equal(quoteAskFor("TECHNICAL_WIN", { offeredOn: "2026-10-01" }), null)
  assert.equal(quoteAskFor("TECHNICAL_LOSS", { offeredOn: null }), null)
  assert.equal(quoteAskFor("DEMO_POC", { offeredOn: null }), null)
})
