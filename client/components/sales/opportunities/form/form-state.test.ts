import assert from "node:assert/strict"
import test from "node:test"

import type { OpportunityDetail } from "@/lib/api/types"
import { buyingDay, changedBody, EMPTY_FORM, fieldsOf, nameOf, newBody, problemOf, type OpportunityFields } from "./form-state"

const TODAY = "2027-01-02"
const row = (name: string, quantity = "1") => ({ key: name, name, quantity })
const ready: OpportunityFields = {
  ...EMPTY_FORM, needId: "new", needText: "Mail goes down every week", nextStep: "Visit them", nextStepDay: "2027-01-05", ownerId: "e1",
  rows: [row("Mail server", "2"), row("Firewall")],
}

test("the name follows the products until somebody types their own", () => {
  assert.equal(nameOf(ready), "Mail server, Firewall")
  assert.equal(nameOf({ ...ready, name: "New mail setup" }), "New mail setup")
  assert.equal(nameOf({ ...ready, rows: [row(" "), row("Firewall")] }), "Firewall")
  assert.ok(nameOf({ ...ready, rows: Array.from({ length: 40 }, (_, i) => row(`Long product ${i}`)) }).length <= 180)
})

test("when they want to buy becomes the last day of that time", () => {
  assert.equal(buyingDay({ ...ready, buyWhen: "UNKNOWN" }, TODAY), "")
  assert.equal(buyingDay({ ...ready, buyWhen: "MONTH" }, TODAY), "2027-01-31")
  assert.equal(buyingDay({ ...ready, buyWhen: "QUARTER" }, TODAY), "2027-03-31")
  assert.equal(buyingDay({ ...ready, buyWhen: "NEXT_QUARTER" }, TODAY), "2027-06-30")
  assert.equal(buyingDay({ ...ready, buyWhen: "NEXT_QUARTER" }, "2026-12-20"), "2027-03-31")
  assert.equal(buyingDay({ ...ready, buyWhen: "MONTH" }, "2028-02-10"), "2028-02-29")
  assert.equal(buyingDay({ ...ready, buyWhen: "DAY", buyOn: "2027-02-14" }, TODAY), "2027-02-14")
})

test("the first missing answer is named, with its field", () => {
  assert.equal(problemOf(ready, "new"), null)
  assert.equal(problemOf({ ...ready, needId: "" }, "new")?.field, "need")
  assert.equal(problemOf({ ...ready, needText: " " }, "new")?.field, "need-text")
  assert.equal(problemOf({ ...ready, rows: [] }, "new")?.field, "name")
  assert.equal(problemOf({ ...ready, rows: [row("Switch", "0")] }, "new")?.field, "rows")
  assert.equal(problemOf({ ...ready, buyWhen: "DAY" }, "new")?.field, "buy-on")
  assert.equal(problemOf({ ...ready, nextStep: "" }, "new")?.field, "next-step")
  assert.equal(problemOf({ ...ready, nextStepDay: "" }, "new")?.field, "next-step-day")
  assert.equal(problemOf({ ...ready, hasPrice: true, amount: "about 5" }, "new")?.field, "amount")
  assert.equal(problemOf({ ...ready, hasPrice: true, amount: "4,50,000" }, "new"), null)
})

test("only the answers for the chosen type are sent", () => {
  const both = { ...ready, brief: { ...EMPTY_FORM.brief, brandWanted: "Dell", mustInstall: true, platform: "WEB" as const, userCount: "25", connectTo: "Tally" } }
  const net = newBody(both, "a1", TODAY)
  assert.deepEqual(net.brief, { brandWanted: "Dell", mustInstall: true })
  assert.deepEqual(net.items, [{ name: "Mail server", quantity: 2 }, { name: "Firewall", quantity: 1 }])
  const soft = newBody({ ...both, track: "SOFTWARE_DEVELOPMENT" }, "a1", TODAY)
  // "Which system?" only counts after Yes.
  assert.deepEqual(soft.brief, { platform: "WEB", userCount: 25 })
  assert.deepEqual(soft.items, [{ name: "Mail server" }, { name: "Firewall" }])
  // What a template says about a module comes with it.
  assert.deepEqual(newBody({ ...ready, rows: [{ ...row("Payroll"), description: "Salary and tax" }], track: "SOFTWARE_DEVELOPMENT" }, "a1", TODAY).items, [{ name: "Payroll", description: "Salary and tax" }])
})

test("a new one sends the need, the next step and no price that was not given", () => {
  const body = newBody({ ...ready, amount: "500", hasPrice: false }, "a1", TODAY)
  assert.deepEqual(body.need, { text: "Mail goes down every week", asNew: true })
  assert.equal(body.nextStep, "Visit them")
  assert.equal("amount" in body, false)
  assert.equal("expectedCloseDate" in body, false)
  assert.deepEqual(newBody({ ...ready, needId: "c1" }, "a1", TODAY).need, { challengeId: "c1" })
})

const deal = {
  name: "Mail setup", track: "NETWORKING", amount: "500.00", quotes: [], expectedCloseDate: "2027-01-31T00:00:00.000Z", expectedQuoteOn: null,
  oemAccountManager: null, ownerEmployeeId: "e1", nextStep: "Call", nextStepDueOn: "2027-01-04T00:00:00.000Z", lines: [],
  need: { text: "Mail goes down", challengeId: "c1" }, contacts: [{ id: "p1" }], fromMeeting: null,
  brief: { ...EMPTY_FORM.brief, brandWanted: "Dell", userCount: null, connectTo: null, goLiveOn: null },
} as unknown as OpportunityDetail

test("an edit sends only what changed", () => {
  const f = fieldsOf(deal)
  assert.equal(changedBody(deal, f, TODAY), null)
  assert.deepEqual(changedBody(deal, { ...f, name: "Mail and backup", brief: { ...f.brief, brandWanted: "" } }, TODAY), { name: "Mail and backup", brief: { brandWanted: null } })
  assert.deepEqual(changedBody(deal, { ...f, contactIds: [] }, TODAY), { contactIds: [] })
  assert.deepEqual(changedBody(deal, { ...f, buyWhen: "UNKNOWN" }, TODAY), { expectedCloseDate: null })
  assert.deepEqual(changedBody(deal, { ...f, nextStepDay: "2027-01-09" }, TODAY), { nextStep: "Call", nextStepDueOn: "2027-01-09" })
  assert.deepEqual(changedBody(deal, { ...f, needId: "new", needText: "No backup" }, TODAY), { need: { text: "No backup", asNew: true } })
})

test("an edit can take the price off, but never while a quote sets it", () => {
  assert.deepEqual(changedBody(deal, { ...fieldsOf(deal), hasPrice: false }, TODAY), { amount: null })
  const quoted = { ...deal, quotes: [{}] } as unknown as OpportunityDetail
  assert.equal(changedBody(quoted, { ...fieldsOf(quoted), amount: "9" }, TODAY), null)
})

test("an old Opportunity with no need or next step can still be edited", () => {
  const old = { ...deal, need: null, nextStep: null, nextStepDueOn: null } as unknown as OpportunityDetail
  assert.equal(problemOf(fieldsOf(old), "edit"), null)
  assert.equal(problemOf({ ...fieldsOf(old), nextStep: "Call" }, "edit")?.field, "next-step-day")
  assert.equal(changedBody(old, fieldsOf(old), TODAY), null)
})

test("an old next step with no day does not stop an edit of something else", () => {
  const old = { ...deal, nextStepDueOn: null } as unknown as OpportunityDetail
  const was = fieldsOf(old)
  assert.equal(problemOf({ ...was, name: "Mail and backup" }, "edit", was), null)
  assert.equal(problemOf({ ...was, nextStep: "Visit them" }, "edit", was)?.field, "next-step-day")
})

test("emptying the next step says how to take it off", () => {
  const was = fieldsOf(deal)
  const found = problemOf({ ...was, nextStep: " " }, "edit", was)
  assert.equal(found?.field, "next-step")
  assert.match(found?.text ?? "", /Done/)
})
