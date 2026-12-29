import { describe, expect, it } from "vitest"

import { checkLines, checkReadyToStart, type LineInput } from "./kpi.lines"

const period = { startsOn: new Date("2026-12-01"), endsOn: new Date("2026-12-31") }

const count = (over: Partial<LineInput> = {}): LineInput => ({
  title: "Visits", kind: "COUNT", unit: "visits", target: "6", marks: "60", checkpoints: [], ...over,
})
const deliverable = (over: Partial<LineInput> = {}): LineInput => ({
  title: "New website", kind: "DELIVERABLE", marks: "40",
  checkpoints: [
    { label: "Design", dueOn: "2026-12-10", marks: "15" },
    { label: "Live", dueOn: "2026-12-31", marks: "25" },
  ],
  ...over,
})

describe("checkLines", () => {
  it("accepts a count, a rate and a deliverable", () => {
    const rate = count({ title: "On time", kind: "RATE", unit: undefined, target: "90", marks: "10" })
    expect(() => checkLines([count({ marks: "50" }), rate, deliverable()], period)).not.toThrow()
  })

  it.each([
    ["a count with no target", count({ target: undefined }), "needs a target"],
    ["a target of zero", count({ target: "0" }), "needs a target"],
    ["a count with no unit", count({ unit: undefined }), "needs a unit"],
    ["a rate above 100%", count({ kind: "RATE", target: "101" }), "not more than 100"],
    ["zero marks", count({ marks: "0" }), "more than 0 marks"],
    ["a deliverable with a target", deliverable({ target: "1" }), "does not use a target"],
    ["a deliverable with no due date", deliverable({ checkpoints: [] }), "at least one due date"],
    ["checkpoint marks that do not add up", deliverable({ marks: "50" }), "add up to 40, not 50"],
    ["a checkpoint with no marks", deliverable({ checkpoints: [{ label: "Live", dueOn: "2026-12-31" }] }), "needs marks"],
    ["a day outside the period", count({ checkpoints: [{ label: "Plan", dueOn: "2027-01-01", planned: "3" }] }), "outside the KPI period"],
    ["a count plan with no number", count({ checkpoints: [{ label: "Plan", dueOn: "2026-12-10" }] }), "needs a planned number"],
    ["a count plan with marks", count({ checkpoints: [{ label: "Plan", dueOn: "2026-12-10", planned: "3", marks: "5" }] }), "cannot have its own marks"],
    ["an automatic KPI of the wrong kind", deliverable({ metricKey: "OPPORTUNITIES_WON" }), "is counted as a number"],
    ["an earlier first day on a KPI kept by hand", count({ countFrom: "2026-11-01" }), "entered by hand"],
    ["a first day inside the period", count({ metricKey: "OPPORTUNITIES_OPENED", countFrom: "2026-12-05" }), "before the KPI period starts"],
    ["a first day more than a year earlier", count({ metricKey: "OPPORTUNITIES_OPENED", countFrom: "2025-11-30" }), "more than one year"],
    ["follow-ups on time as a count", count({ metricKey: "FOLLOW_UPS_ON_TIME" }), "is counted as a percentage"],
  ])("refuses %s", (_name, line, message) => {
    expect(() => checkLines([line], period)).toThrow(message)
  })

  it("names the line in the message", () => {
    expect(() => checkLines([count({ target: "0" })], period)).toThrow('"Visits"')
  })

  it("refuses more than 100 marks", () => {
    expect(() => checkLines([count({ marks: "70" }), deliverable()], period)).toThrow("110")
  })

  it("lets a draft have less than 100 marks", () => {
    expect(() => checkLines([count()], period)).not.toThrow()
  })
})

describe("checkReadyToStart", () => {
  it("accepts exactly 100 marks", () => {
    expect(() => checkReadyToStart([{ marks: "60" }, { marks: "40" }])).not.toThrow()
  })
  it.each([[["95"]], [[]], [["60", "39.99"]]])("refuses the marks %j", (marks) => {
    expect(() => checkReadyToStart(marks.map((m) => ({ marks: m })))).toThrow("must add up to 100")
  })
})
