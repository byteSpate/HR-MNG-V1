import assert from "node:assert/strict"
import test from "node:test"

import {
  changedCount,
  changeKind,
  chooseMetric,
  dateResultText,
  dayLabel,
  draftOf,
  emptyEntry,
  emptyLine,
  entryProblem,
  entryText,
  finalStep,
  firstProblem,
  marksTotal,
  monthLabel,
  monthMarks,
  nameList,
  monthStatus,
  pickPeriod,
  plainNumber,
  resultText,
  salesTargetText,
  splitLine,
  takaText,
  targetText,
  toEntryInput,
  toLineInput,
  totalText,
  uncountedText,
} from "./kpi"
import type { KpiReview } from "./api/kpi"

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
    id: "l1", title: "Visits", description: null, kind: "COUNT", unit: "visits", target: "6", marks: "40", metricKey: null, countFrom: null,
    checkpoints: [{ id: "c1", label: "Half", dueOn: "2026-12-15", planned: "3", marks: null }],
  })
  assert.deepEqual(toLineInput(draftOf(site)).checkpoints, [{ id: "c2", label: "Live", dueOn: "2026-12-31", planned: null, marks: "40" }])
})

test("the first day to count is kept for a KPI the app counts, and dropped when it is entered by hand", () => {
  const draft = draftOf({ ...line, metricKey: "OPPORTUNITIES_OPENED", countFrom: "2026-11-01" })
  assert.equal(toLineInput(draft).countFrom, "2026-11-01")
  assert.equal(toLineInput(chooseMetric(draft, null)).countFrom, null)
  assert.equal(changeKind(draft, "RATE").countFrom, "")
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
  const counted = { state: "COUNTED" as const, actual: "0.00", attainmentPercent: "0.00", earned: "0.00", evidenceCount: 0, waitingCount: 0 }
  assert.equal(resultText({ ...line, checkpoints: [], result: counted }), "0 visits")
  const none = { actual: null, attainmentPercent: null, earned: null, evidenceCount: null, waitingCount: 0 }
  assert.equal(resultText({ ...line, checkpoints: [], result: { state: "NO_RESULT_YET", ...none } }), "No result yet")
  assert.equal(resultText({ ...line, checkpoints: [], result: { state: "NOT_STARTED", ...none } }), "Not started")
})

test("the list says when the number changed after the page was opened", () => {
  assert.equal(changedCount(8, 8), null)
  assert.equal(changedCount(8, 7), "This number changed. It was 8 when you opened the page, and it is 7 now.")
})

test("splitting a KPI gives each half of the marks, and loses none", () => {
  const [first, second] = splitLine({ ...draftOf(line), marks: "20" })
  assert.deepEqual([first.marks, second.marks], ["10", "10"])
  assert.equal(first.id, "l1")
  assert.equal(second.id, undefined)
  assert.notEqual(first.key, second.key)
  assert.deepEqual([second.title, second.target, second.metricKey, second.checkpoints], ["Visits (part 2)", "", "", []])
  const odd = splitLine({ ...draftOf(line), marks: "5.01" })
  assert.deepEqual([odd[0].marks, odd[1].marks], ["2.51", "2.5"])
  assert.equal(splitLine({ ...draftOf(line), marks: "" })[1].marks, "")
})

const dated = (state: "NOT_DUE" | "WAITING" | "MISSING" | "ON_TIME" | "LATE", daysLate = 0, earned: string | null = null) => ({
  id: state, label: state, dueOn: "2026-12-31", planned: null, marks: "20.00", result: { state, daysLate, earned },
})

test("each due date says what happened to it", () => {
  assert.equal(dateResultText(dated("NOT_DUE")), "Not due yet")
  assert.equal(dateResultText(dated("WAITING")), "Waiting for HR")
  assert.equal(dateResultText(dated("MISSING", 0, "0.00")), "Late, no result: 0 of 20 marks")
  assert.equal(dateResultText(dated("ON_TIME", 0, "20.00")), "On time: 20 of 20 marks")
  assert.equal(dateResultText(dated("LATE", 1, "14.00")), "1 day late: 14 of 20 marks")
  assert.equal(dateResultText(dated("LATE", 21, "8.00")), "21 days late: 8 of 20 marks")
})

test("work with due dates says how many dates are done", () => {
  const result = { state: "COUNTED" as const, actual: null, attainmentPercent: "70.00", earned: "14.00", evidenceCount: 1, waitingCount: 0 }
  assert.equal(resultText({ ...site, checkpoints: [dated("LATE", 1, "14.00"), dated("MISSING")], result }), "1 of 2 done")
})

test("the form sends only the numbers its type needs", () => {
  const form = { ...emptyEntry(), doneOn: "2026-12-10", proofUrl: " https://example.test ", quantity: "3", part: "18", whole: "20", checkpointId: "c2", note: " " }
  const base = { doneOn: "2026-12-10", proofUrl: "https://example.test", note: null }
  const none = { quantity: null, part: null, whole: null, checkpointId: null }
  assert.deepEqual(toEntryInput(line, form), { ...none, ...base, lineId: "l1", quantity: "3" })
  assert.deepEqual(toEntryInput({ ...line, kind: "RATE" }, form), { ...none, ...base, lineId: "l1", part: 18, whole: 20 })
  assert.deepEqual(toEntryInput(site, form), { ...none, ...base, lineId: "l2", checkpointId: "c2" })
})

test("the form says what is missing", () => {
  const good = { ...emptyEntry(), doneOn: "2026-12-10", proofUrl: "https://example.test", quantity: "3" }
  assert.equal(entryProblem(line, good), null)
  assert.match(entryProblem(line, { ...good, quantity: "" })!, /how many visits/)
  assert.match(entryProblem({ ...line, kind: "RATE" }, { ...good, part: "1.5", whole: "2" })!, /whole numbers/)
  assert.match(entryProblem(site, good)!, /due date/)
  assert.match(entryProblem(line, { ...good, doneOn: "" })!, /day/)
  assert.match(entryProblem(line, { ...good, proofUrl: "my file" })!, /https:/)
})

test("a result is said in words", () => {
  const entry = { quantity: "3.00", part: null, whole: null, checkpointId: null }
  assert.equal(entryText(line, entry), "3 visits")
  assert.equal(entryText({ ...line, kind: "RATE" }, { ...entry, quantity: null, part: 18, whole: 20 }), "18 of 20")
  assert.equal(entryText(site, { ...entry, quantity: null, checkpointId: "c2" }), "Live")
})

const score = { earned: "34.00", measuredMarks: "100.00", totalMarks: "100.00", complete: true }
const saved = { id: "r1", version: 1 } as KpiReview
const month = { month: "2026-12", from: "2026-12-01", to: "2026-12-31", isFinished: true, checkBy: "2027-01-05", waitingCount: 0, score, latest: null, changed: false }

test("a month has a name", () => {
  assert.equal(monthLabel("2026-12"), "December 2026")
})

test("each month says where its check stands", () => {
  const today = "2027-01-04"
  assert.deepEqual(monthStatus({ ...month, isFinished: false, score: null }, today), { label: "Not finished yet", tone: "neutral" })
  assert.deepEqual(monthStatus(month, today), { label: "Check by 5 Jan 2027", tone: "yellow" })
  assert.deepEqual(monthStatus(month, "2027-01-05"), { label: "Check by 5 Jan 2027", tone: "yellow" })
  assert.deepEqual(monthStatus(month, "2027-01-06"), { label: "Late to check", tone: "red" })
  assert.deepEqual(monthStatus({ ...month, latest: saved }, today), { label: "Checked", tone: "green" })
  assert.deepEqual(monthStatus({ ...month, latest: saved, changed: true }, today), { label: "Changed after check", tone: "yellow" })
})

test("the final score says the first thing that is still to do", () => {
  const period = { id: "p", name: "", from: "2026-12-01", to: "2026-12-31" }
  const final = { isPeriodOver: true, score, waitingCount: 0, noResultLines: [], saved: null }
  assert.equal(finalStep({ months: [{ ...month, latest: saved }], final }, period), null)
  assert.match(finalStep({ months: [month], final: { ...final, isPeriodOver: false } }, period)!, /after 31 Dec 2026/)
  assert.match(finalStep({ months: [month], final: { ...final, waitingCount: 2 } }, period)!, /December 2026/)
  assert.match(finalStep({ months: [{ ...month, latest: saved }], final: { ...final, waitingCount: 2 } }, period)!, /2 results/)
})

test("a KPI that HR confirmed as nothing says so", () => {
  const result = { state: "NONE_CONFIRMED" as const, actual: null, attainmentPercent: "0.00", earned: "0.00", evidenceCount: 0, waitingCount: 0 }
  assert.equal(resultText({ ...line, checkpoints: [], result }), "No results")
})

test("a percentage shows the two numbers behind it", () => {
  const result = { state: "COUNTED" as const, actual: "90.00", attainmentPercent: "90.00", earned: "36.00", evidenceCount: 20, share: { part: 18, whole: 20 }, waitingCount: 0 }
  assert.equal(resultText({ ...line, kind: "RATE", unit: null, result } as never), "90% (18 of 20)")
})

test("a team's percentage is one total divided by the other, and nothing due is not 0%", () => {
  const rate = { kind: "RATE" as const }
  assert.equal(totalText(rate, { counted: 18, total: 20 }), "90% (18 of 20)")
  assert.equal(totalText(rate, { counted: 1, total: 3 }), "33.33% (1 of 3)")
  assert.equal(totalText(rate, { counted: 0, total: 0 }), "None due")
  assert.equal(totalText({ kind: "COUNT" }, { counted: 0, total: 0 }), "0")
})

test("a month with no result is not shown as 0 marks", () => {
  assert.deepEqual(monthMarks({ earned: "0.00", measuredMarks: "0.00" }), { text: "No result" })
  assert.deepEqual(monthMarks({ earned: "15.00", measuredMarks: "60.00" }), { text: "15", sub: "of 60" })
})

test("a long list of names is cut, and says how many are left", () => {
  assert.equal(nameList(["A", "B"], 3), "A, B")
  assert.equal(nameList(["A", "B", "C", "D", "E"], 3), "A, B, C and 2 more")
})

test("taka is written as on the Sales pages, and keeps its exact value", () => {
  assert.equal(takaText("1000000.00"), "৳10,00,000")
  assert.equal(takaText("336956.52"), "৳3,36,956.52")
  assert.equal(takaText("999.00"), "৳999")
  assert.equal(takaText("0.00"), "৳0")
  assert.equal(targetText({ ...line, unit: "taka", target: "12345678.50" }), "৳1,23,45,678.5")
})

test("the team's total of a money KPI is money, not a number of deals", () => {
  assert.equal(totalText({ kind: "COUNT" }, { counted: 2, total: 2, amount: "500000.00" }), "৳5,00,000")
})

test("HR reads that a won deal with no price adds nothing", () => {
  assert.match(uncountedText({ metricKey: "VALUE_OF_DEALS_WON", count: 1 }), /^1 won deal of this person has no price, so it adds ৳0\./)
  assert.match(uncountedText({ metricKey: "VALUE_OF_DEALS_WON", count: 2 }), /^2 won deals of this person have no price, so they add ৳0\./)
})

test("HR reads what the Sales target is for the KPI dates", () => {
  const year = { year: 2026, from: "2026-12-01", to: "2026-12-31", yearlyTarget: "9200000.00", amount: "775000.00" }
  const none = { year: 2027, from: "2027-01-01", to: "2027-03-31", yearlyTarget: null, amount: null }
  assert.equal(salesTargetText({ suggested: "775000.00", years: [year], changed: null }), "The Sales target for these dates is ৳7,75,000.")
  assert.equal(
    salesTargetText({ suggested: "775000.00", years: [year, none], changed: null }),
    "The Sales target for these dates is ৳7,75,000. This is only for 2026. Sales has no target for 2027 yet."
  )
  assert.equal(salesTargetText({ suggested: null, years: [none], changed: null }), "Sales has no target for this person in these dates. Write the amount yourself.")
})
