import assert from "node:assert/strict"
import test from "node:test"

import type { KpiReviews, KpiScorecardResult, KpiScorecardRow } from "@/lib/api/kpi"
import { UI } from "./guides"
import { cardStates, listFacts, listStates, myStates, rowPlaces, teamStates } from "./kpi-states"

const row = (over: object) =>
  ({ status: "ACTIVE", totalMarks: "100.00", rating: null, waitingCount: 0, employee: { employeeCode: "BS-1" }, ...over }) as KpiScorecardRow
const line = (over: object, result: object = {}) => ({ id: "l", metricKey: null, kind: "COUNT", checkpoints: [], result: { state: "NO_RESULT", waitingCount: 0, evidenceCount: null, ...result }, ...over })
const card = (over: object) => ({ status: "ACTIVE", totalMarks: "100.00", canAdd: true, canDecide: true, final: null, lines: [], ...over }) as unknown as KpiScorecardResult

test("with no period, HR can only make one", () => {
  assert.deepEqual(listStates(false, []), {
    person: UI.noPeriod, kpis: UI.noDraft, start: UI.noFullDraft, check: UI.noResult, again: UI.noFinal,
  })
  assert.deepEqual(listFacts(false, []), [])
})

test("each kind of scorecard opens its own step", () => {
  assert.deepEqual(listStates(true, [row({ status: "DRAFT", totalMarks: "60.00" })]), { start: UI.noFullDraft, check: UI.noResult, again: UI.noFinal })
  assert.deepEqual(listStates(true, [row({ status: "DRAFT" }), row({ waitingCount: 1 }), row({ rating: "Meets" })]), {})
})

test("work that is already there counts as done", () => {
  assert.deepEqual(listFacts(true, [row({ status: "DRAFT", totalMarks: "60.00" })]), ["period", "person"])
  assert.deepEqual(listFacts(true, [row({ status: "DRAFT" })]), ["period", "person", "kpis"])
  assert.deepEqual(listFacts(true, [row({})]), ["period", "person", "kpis", "start"])
})

test("the names of a row, and none on HR's own scorecard", () => {
  assert.equal(rowPlaces(row({ status: "DRAFT", totalMarks: "60.00" }), "BS-9"), "draft-row")
  assert.equal(rowPlaces(row({ status: "DRAFT" }), "BS-9"), "draft-row ready-row")
  assert.equal(rowPlaces(row({ waitingCount: 2, rating: null }), "BS-9"), "waiting-row")
  assert.equal(rowPlaces(row({ rating: "Meets" }), "BS-9"), "final-row")
  assert.equal(rowPlaces(row({ status: "DRAFT" }), "BS-1"), "")
})

test("on one scorecard, only the steps of that scorecard are open", () => {
  const open = (c: KpiScorecardResult, isSuperAdmin = false) => {
    const states = cardStates(c, isSuperAdmin)
    return ["period", "person", "kpis", "start", "check", "again"].filter((id) => !states[id])
  }
  assert.deepEqual(open(card({ status: "DRAFT", totalMarks: "0.00" })), ["kpis"])
  assert.deepEqual(open(card({ status: "DRAFT" })), ["kpis", "start"])
  assert.deepEqual(open(card({ lines: [line({}, { waitingCount: 1 })] })), ["check"])
  assert.deepEqual(open(card({ final: {} })), [])
  assert.deepEqual(open(card({ final: {} }), true), ["again"])
})

const noAnswer = { canReply: true, months: [{ latest: null }], final: { saved: null } } as unknown as KpiReviews
const toAnswer = { canReply: true, months: [{ latest: { agreed: null } }], final: { saved: null } } as unknown as KpiReviews

test("a person sees only the steps that fit their KPIs", () => {
  assert.deepEqual(myStates(card({ lines: [line({})] }), noAnswer), { proof: "hide", reply: UI.nothingToAnswer })
  assert.deepEqual(myStates(card({ lines: [line({ metricKey: "WON" })] }), toAnswer), { proof: UI.nothingCounted, add: "hide" })
  assert.deepEqual(myStates(card({ canAdd: false, lines: [line({ metricKey: "WON" }, { evidenceCount: 3 }), line({})] }), undefined), {
    add: UI.nothingToAdd, reply: UI.nothingToAnswer,
  })
})

test("a manager with no started scorecards has nothing to open", () => {
  assert.deepEqual(teamStates(0), { team: UI.noTeam, open: UI.noTeam })
  assert.deepEqual(teamStates(2), {})
})
