import assert from "node:assert/strict"
import test from "node:test"

import type { SalesTaskSummary } from "@/lib/api/types"
import { changedTaskBody, EMPTY_TASK, fieldsOf, newLogBody, newTaskBody, taskProblem } from "./task-fields"

const TASK = {
  title: "Call them", dueOn: "2027-01-04", doneOn: null, status: "PENDING", type: "CALL_OR_EMAIL", priority: "HIGH",
  salesAccountId: "a1", opportunityId: "o1", meetingId: null, detail: "About the price", outcome: null,
} as SalesTaskSummary

test("an edit sends only what changed", () => {
  const f = fieldsOf(TASK)
  assert.equal(changedTaskBody(TASK, f), null)
  assert.deepEqual(changedTaskBody(TASK, { ...f, title: " Call them today ", detail: "" }), { title: "Call them today", detail: null })
})

test("another account takes the Opportunity and the meeting off", () => {
  assert.deepEqual(changedTaskBody(TASK, { ...fieldsOf(TASK), accountId: "a2", opportunityId: "", meetingId: "" }), {
    salesAccountId: "a2", opportunityId: null, meetingId: null,
  })
})

test("what came of it is sent only for a finished task", () => {
  assert.equal(changedTaskBody(TASK, { ...fieldsOf(TASK), outcome: "They agreed" }), null)
  const done = { ...TASK, status: "DONE", doneOn: "2027-01-03" } as SalesTaskSummary
  assert.equal(fieldsOf(done).day, "2027-01-03")
  assert.deepEqual(changedTaskBody(done, { ...fieldsOf(done), outcome: "They agreed" }), { outcome: "They agreed" })
})

test("new work with no account sends no links", () => {
  const f = { ...EMPTY_TASK, title: "Read the manual", day: "2027-01-04", opportunityId: "o1" }
  assert.deepEqual(newTaskBody(f), { title: "Read the manual", dueOn: "2027-01-04", type: "OTHER", priority: "NORMAL" })
  assert.deepEqual(newLogBody({ ...f, accountId: "a1" }), { title: "Read the manual", doneOn: "2027-01-04", type: "OTHER", salesAccountId: "a1", opportunityId: "o1" })
})

test("says what is missing, and where", () => {
  const f = { ...EMPTY_TASK, title: "Visit", day: "2027-01-05" }
  assert.equal(taskProblem(f, "task", "2027-01-04"), null)
  assert.equal(taskProblem(f, "log", "2027-01-04")?.field, "day")
  assert.equal(taskProblem({ ...f, title: " " }, "task", "2027-01-04")?.field, "title")
  assert.equal(taskProblem({ ...f, day: "" }, "task", "2027-01-04")?.field, "day")
})
