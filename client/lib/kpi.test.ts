import assert from "node:assert/strict"
import test from "node:test"

import {
  changedCount,
  changeKind,
  chooseMetric,
  dayLabel,
  draftOf,
  emptyLine,
  firstProblem,
  marksTotal,
  pickPeriod,
  plainNumber,
  resultText,
  targetText,
  toLineInput,
} from "./kpi"

const line = {
  id: "l1", title: "Visits", description: null, kind: "COUNT" as const, unit: "visits", target: "6.00", marks: "40.00",
  metricKey: null, metricVersion: null, checkpoints: [{ id: "c1", label: "Half", dueOn: "2026-12-15", planned: "3.00", marks: null }],
}
const site = {
  ...line, id: "l2", title: "Website", kind: "DELIVERABLE" as const, unit: null, target: null,
  checkpoints: [{ id: "c2", label: "Live", dueOn: "2026-12-31", planned: null, marks: "40.00" }],
}

test("a number loses the zeros it does not need", () => {
  assert.equal(plainNumber("80.00"), "80")
  assert.equal(plainNumber("9.50"), "9.5")
  assert.equal(plainNumber("100.00"), "100")
  assert.equal(plainNumber("0.00"), "0")
  assert.equal(plainNumber("5000000.00"), "5,000,000")
})

test("a day is written the same in every timezone", () => {
  assert.equal(dayLabel("2026-12-01"), "1 Dec 2026")
})

test("a saved line goes through the form and back without changing", () => {
  assert.deepEqual(toLineInput(draftOf(line)), {
    id: "l1", title: "Visits", description: null, kind: "COUNT", unit: "visits", target: "6", marks: "40", metricKey: null,
    checkpoints: [{ id: "c1", label: "Half", dueOn: "2026-12-15", planned: "3", marks: null }],
  })
  assert.deepEqual(toLineInput(draftOf(site)).checkpoints, [{ id: "c2", label: "Live", dueOn: "2026-12-31", planned: null, marks: "40" }])
})

test("a deliverable never sends a unit or a target left over from another type", () => {
  const input = toLineInput({ ...draftOf(site), unit: "visits", target: "6" })
  assert.equal(input.unit, null)
  assert.equal(input.target, null)
})

test("marks add up without decimal mistakes", () => {
  const drafts = ["33.33", "33.33", "33.34"].map((marks) => ({ ...emptyLine(), marks }))
  assert.equal(marksTotal(drafts), "100")
  assert.equal(marksTotal([{ ...emptyLine(), marks: "" }]), "0")
})

test("changing between a number and due dates drops the old dates, because their numbers mean something else", () => {
  assert.deepEqual(changeKind(draftOf(line), "DELIVERABLE").checkpoints, [])
  assert.equal(changeKind(draftOf(line), "RATE").checkpoints.length, 1)
})

test("changing the type stops automatic counting", () => {
  assert.equal(changeKind({ ...draftOf(line), metricKey: "OPPORTUNITIES_WON" }, "RATE").metricKey, "")
})

test("choosing an automatic KPI fills in its name and unit, but keeps a name already written", () => {
  const metric = { key: "OPPORTUNITIES_WON", version: 1, title: "Opportunities won", kind: "COUNT" as const, unit: "wins", description: "" }
  assert.deepEqual(
    (({ title, unit, metricKey }) => ({ title, unit, metricKey }))(chooseMetric(emptyLine(), metric)),
    { title: "Opportunities won", unit: "wins", metricKey: "OPPORTUNITIES_WON" }
  )
  assert.equal(chooseMetric({ ...emptyLine(), title: "POs received" }, metric).title, "POs received")
  assert.equal(chooseMetric({ ...emptyLine(), metricKey: "X" }, null).metricKey, "")
})

test("the first thing missing is named, with the KPI it is in", () => {
  const good = draftOf(line)
  assert.equal(firstProblem([good, draftOf(site)]), null)
  assert.match(firstProblem([good, { ...good, title: " " }])!, /^KPI 2: write a name/)
  assert.match(firstProblem([{ ...good, marks: "abc" }])!, /marks/)
  assert.match(firstProblem([{ ...good, target: "" }])!, /target/)
  assert.match(firstProblem([{ ...good, unit: "" }])!, /unit/)
  assert.match(firstProblem([{ ...good, checkpoints: [{ key: "a", label: "Half", dueOn: "", value: "3" }] }])!, /day/)
})

test("the period that covers today opens first, then the newest one that has started", () => {
  const periods = [
    { id: "next", name: "", from: "2027-04-01", to: "2027-06-30" },
    { id: "now", name: "", from: "2026-12-01", to: "2027-03-31" },
    { id: "old", name: "", from: "2026-09-01", to: "2026-11-30" },
  ]
  assert.equal(pickPeriod(periods, "2026-12-22"), "now")
  assert.equal(pickPeriod(periods, "2030-01-01"), "next")
  assert.equal(pickPeriod(periods, "2020-01-01"), "old")
  assert.equal(pickPeriod([], "2026-12-22"), "")
})

test("targets and results are said in words", () => {
  assert.equal(targetText(line), "6 visits")
  assert.equal(targetText({ ...line, kind: "RATE", unit: "%", target: "90.00" }), "90%")
  assert.equal(targetText(site), "1 due date")
  const counted = { state: "COUNTED" as const, actual: "0.00", attainmentPercent: "0.00", earned: "0.00", evidenceCount: 0 }
  assert.equal(resultText({ ...line, result: counted }), "0 visits")
  const none = { actual: null, attainmentPercent: null, earned: null, evidenceCount: null }
  assert.equal(resultText({ ...line, result: { state: "NO_RESULT_YET", ...none } }), "No result yet")
  assert.equal(resultText({ ...line, result: { state: "NOT_STARTED", ...none } }), "Not started")
})

test("the list says when the number changed after the page was opened", () => {
  assert.equal(changedCount(8, 8), null)
  assert.equal(changedCount(8, 7), "This number changed. It was 8 when you opened the page, and it is 7 now.")
})
