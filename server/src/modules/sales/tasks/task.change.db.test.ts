import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, race, type Person } from "../../../test/db.testkit"
import { addDays, formatDateOnly } from "../../../utils/dates"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"
import { getDayLog } from "../daylog/daylog.service"
import { accountsVisitedByEmployee } from "../../kpi/kpi.source.sales"

const day = (offset: number) => formatDateOnly(addDays(officeDateOf(new Date()), offset))
const date = (offset: number) => addDays(officeDateOf(new Date()), offset)

/** What the KPI "Accounts visited" counts today. */
async function visited(employeeId: string): Promise<number> {
  const period = { start: officeInstantOf(date(0), "00:00"), end: officeInstantOf(date(1), "00:00") }
  const lists = await accountsVisitedByEmployee({ employeeIds: [employeeId], period, today: date(0) } as never, prisma)
  return lists.get(employeeId)!.length
}

let seller: Person
let other: Person
let manager: Person
let accountId: string
let secondId: string
let dealId: string

beforeEach(async () => {
  await emptyDatabase()
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  other = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  manager = await person("EMPLOYEE", { salesRole: "SALES_MANAGER" })
  const account = (name: string, ownerEmployeeId: string) => prisma.salesAccount.create({ data: { name, ownerEmployeeId } })
  accountId = (await account("Delta Freight", seller.employeeId)).id
  secondId = (await account("Lakeview Hospital", seller.employeeId)).id
  dealId = (await prisma.opportunity.create({
    data: { serial: "T-1", salesAccountId: accountId, name: "Mail servers", ownerEmployeeId: seller.employeeId, stage: "ON_DECK" },
  })).id
})
afterAll(() => prisma.$disconnect())

const newTask = async (over: object = {}, who = seller) =>
  (await call("post", "/api/sales/tasks", who, { title: "Call the IT head", dueOn: day(0), salesAccountId: accountId, opportunityId: dealId, ...over })).body
const logVisit = async () =>
  (await call("post", "/api/sales/tasks/done", seller, { title: "Visited the site", type: "VISIT_FOLLOW_UP", doneOn: day(0), salesAccountId: accountId })).body
const deal = () => prisma.opportunity.findUniqueOrThrow({ where: { id: dealId } })
const step = (body: object, who = seller) => call("patch", `/api/sales/opportunities/${dealId}/next-step`, who, body)

describe("deleting", () => {
  it("takes a visit out of every list, count and the KPI, and Undo brings it back", async () => {
    const { id } = await logVisit()
    const range = `from=${day(0)}&to=${day(0)}`
    const seen = async () => ({
      list: (await call("get", `/api/sales/tasks?mine=true&${range}`, seller)).body.items.length,
      one: (await call("get", `/api/sales/tasks/${id}`, seller)).status,
      dayLog: JSON.stringify(await getDayLog({ from: day(0), to: day(0) }, { sub: seller.userId } as never)).includes("Visited the site"),
      timeline: JSON.stringify((await call("get", `/api/sales/accounts/${accountId}/timeline`, seller)).body).includes("Visited the site"),
      kpi: await visited(seller.employeeId),
    })
    const before = await seen()
    expect(before).toEqual({ list: 1, one: 200, dayLog: true, timeline: true, kpi: 1 })

    expect((await call("delete", `/api/sales/tasks/${id}`, seller)).status).toBe(204)
    const gone = await seen()
    expect(gone).toEqual({ list: 0, one: 404, dayLog: false, timeline: false, kpi: 0 })

    expect((await call("post", `/api/sales/tasks/${id}/restore`, other)).status).toBe(404)
    expect((await call("post", `/api/sales/tasks/${id}/restore`, seller)).status).toBe(200)
    expect(await seen()).toEqual(before)
  })

  it("refuses late work, a take-out, and another person's task", async () => {
    const late = await prisma.salesTask.create({
      data: { title: "Late one", dueOn: date(5), firstDueOn: date(-1), assignedToEmployeeId: seller.employeeId },
    })
    const refused = await call("delete", `/api/sales/tasks/${late.id}`, seller)
    expect(refused.status).toBe(409)
    expect(refused.body.error).toBe("This task is late, so it cannot be deleted. Finish it, or cancel it and say why.")

    const given = (await call("post", "/api/sales/funnel/take-outs", manager, { assignedToEmployeeId: seller.employeeId, title: "Ask for the PO", opportunityId: dealId })).body
    expect((await call("delete", `/api/sales/tasks/${given.id}`, seller)).status).toBe(409)

    const { id } = await newTask()
    for (const who of [other, manager]) expect((await call("delete", `/api/sales/tasks/${id}`, who)).status).toBe(404)
  })

  it("stops Undo after ten minutes", async () => {
    const { id } = await newTask()
    await call("delete", `/api/sales/tasks/${id}`, seller)
    await prisma.salesTask.update({ where: { id }, data: { deletedAt: new Date(Date.now() - 11 * 60_000) } })
    expect((await call("post", `/api/sales/tasks/${id}/restore`, seller)).status).toBe(409)
  })
})

describe("editing", () => {
  it("moves a log to another account, and takes the old Opportunity off", async () => {
    const { id } = await newTask()
    const moved = await call("patch", `/api/sales/tasks/${id}`, seller, { salesAccountId: secondId })
    expect(moved.body).toMatchObject({ salesAccountId: secondId, opportunityId: null })
    const theirs = await prisma.salesAccount.create({ data: { name: "Theirs", ownerEmployeeId: other.employeeId } })
    expect((await call("patch", `/api/sales/tasks/${id}`, seller, { salesAccountId: theirs.id })).status).toBe(404)
  })

  it("corrects what came of a finished task, and only a finished one", async () => {
    const { id } = await newTask()
    expect((await call("patch", `/api/sales/tasks/${id}`, seller, { outcome: "They want 3 years" })).status).toBe(400)
    await call("patch", `/api/sales/tasks/${id}/status`, seller, { status: "DONE", outcome: "Wrong" })
    expect((await call("patch", `/api/sales/tasks/${id}`, seller, { outcome: "They want 3 years" })).body.outcome).toBe("They want 3 years")
  })

  it("plans the next one on the same account and Opportunity", async () => {
    const { id } = await newTask()
    await call("patch", `/api/sales/tasks/${id}/status`, seller, { status: "DONE", next: { title: "Send the quote", dueOn: day(1) } })
    const open = (await call("get", "/api/sales/tasks?mine=true&status=PENDING", seller)).body.items
    expect(open).toHaveLength(1)
    expect(open[0]).toMatchObject({ title: "Send the quote", dueOn: day(1), salesAccountId: accountId, opportunityId: dealId, isNextStep: false })
  })
})

describe("the next step is one job", () => {
  const tasks = () => prisma.salesTask.findMany({ orderBy: { createdAt: "asc" } })

  it("makes one task for the owner, and edits the same one from either side", async () => {
    const made = await step({ nextStep: "Send the quote", nextStepDueOn: day(1) }, manager)
    expect(made.status).toBe(200)
    expect(await tasks()).toMatchObject([{ title: "Send the quote", assignedToEmployeeId: seller.employeeId, opportunityId: dealId }])
    const [{ id }] = await tasks()
    expect(made.body.nextStepTask.id).toBe(id)

    await step({ nextStep: "Send the new quote", nextStepDueOn: day(2) })
    expect(await tasks()).toMatchObject([{ id, title: "Send the new quote", dueOn: date(2) }])

    await call("patch", `/api/sales/tasks/${id}`, seller, { title: "Send quote 2", dueOn: day(3) })
    expect(await deal()).toMatchObject({ nextStep: "Send quote 2", nextStepDueOn: date(3) })
    expect((await call("get", `/api/sales/tasks/${id}`, seller)).body.isNextStep).toBe(true)
  })

  it("is done, cancelled, deleted and brought back in both places", async () => {
    await step({ nextStep: "Send the quote", nextStepDueOn: day(1) })
    const [{ id }] = await tasks()
    const status = (body: object) => call("patch", `/api/sales/tasks/${id}/status`, seller, body)

    await status({ status: "DONE" })
    expect((await deal()).nextStep).toBeNull()
    await status({ status: "PENDING" })
    expect((await deal()).nextStep).toBe("Send the quote")
    await status({ status: "CANCELLED", reason: "Not needed" })
    expect((await deal()).nextStep).toBeNull()
    await status({ status: "PENDING" })
    await call("delete", `/api/sales/tasks/${id}`, seller)
    expect((await deal()).nextStep).toBeNull()
    await call("post", `/api/sales/tasks/${id}/restore`, seller)
    expect(await deal()).toMatchObject({ nextStep: "Send the quote", nextStepDueOn: date(1) })

    await step({ done: true, outcome: "Sent", next: { title: "Call them", dueOn: day(4) } })
    expect(await tasks()).toMatchObject([{ id, status: "DONE", outcome: "Sent" }, { title: "Call them", status: "PENDING" }])
    expect(await deal()).toMatchObject({ nextStep: "Call them", nextStepDueOn: date(4) })
  })

  it("starts another and leaves the old one in Tasks", async () => {
    await step({ nextStep: "Send the quote", nextStepDueOn: day(1) })
    await step({ nextStep: "Visit them", nextStepDueOn: day(2), mode: "REPLACE" })
    expect(await tasks()).toMatchObject([{ title: "Send the quote", status: "PENDING" }, { title: "Visit them", status: "PENDING" }])
    expect((await deal()).nextStep).toBe("Visit them")
  })

  it("needs words and a day", async () => {
    expect((await step({ nextStep: "Send the quote" })).body.error).toBe("Choose a day for the next step, so it can show in Tasks.")
    expect((await step({ nextStepDueOn: day(1) })).body.error).toBe("Write what the next step is.")
    expect((await step({ done: true })).body.error).toBe("There is no next step to finish.")
  })

  it("leaves a step saved before it was a task alone until somebody changes it", async () => {
    const old = { nextStep: "Old step", nextStepDueOn: date(-30) }
    await prisma.opportunity.update({ where: { id: dealId }, data: old })
    expect((await call("get", `/api/sales/opportunities/${dealId}`, seller)).body).toMatchObject({ nextStep: "Old step", nextStepTask: null })
    expect(await tasks()).toEqual([])

    await step({ done: true })
    expect(await tasks()).toMatchObject([{ title: "Old step", status: "DONE", loggedDone: true, firstDueOn: date(0) }])
    expect((await deal()).nextStep).toBeNull()

    await prisma.opportunity.update({ where: { id: dealId }, data: old })
    await step({ nextStepDueOn: day(1) })
    expect((await tasks())[1]).toMatchObject({ title: "Old step", status: "PENDING", firstDueOn: date(1) })
  })

  it("goes to the new owner, unless it is late", async () => {
    await step({ nextStep: "Send the quote", nextStepDueOn: day(1) })
    const give = (ownerEmployeeId: string) => call("patch", `/api/sales/opportunities/${dealId}`, manager, { ownerEmployeeId, addAssignment: true })
    expect((await give(other.employeeId)).status).toBe(200)
    expect((await tasks())[0].assignedToEmployeeId).toBe(other.employeeId)
    await prisma.salesTask.updateMany({ data: { firstDueOn: date(-1) } })
    await give(seller.employeeId)
    expect((await tasks())[0].assignedToEmployeeId).toBe(other.employeeId)
  })

  it("lets a meeting's job become the next step", async () => {
    const meeting = await prisma.salesMeeting.create({
      data: { salesAccountId: accountId, opportunityId: dealId, title: "Walk-through", scheduledAt: new Date(Date.now() - 3_600_000), attendees: { create: { side: "OURS", employeeId: seller.employeeId } } },
    })
    await step({ nextStep: "Send the quote", nextStepDueOn: day(1) })
    const done = await call("patch", `/api/sales/meetings/${meeting.id}/status`, seller, {
      status: "COMPLETED", nextSteps: [{ title: "Ask for the BOQ", dueOn: day(2) }, { title: "Visit the branch", dueOn: day(3), makeNextStep: true }],
    })
    expect(done.status).toBe(200)
    expect(await deal()).toMatchObject({ nextStep: "Visit the branch", nextStepDueOn: date(3) })
    expect((await tasks()).filter((t) => t.status === "PENDING")).toHaveLength(3)
  })

  it("says the same thing in both places when two people change it at the same moment", async () => {
    await step({ nextStep: "Send the quote", nextStepDueOn: day(1) })
    const [{ id }] = await tasks()
    const finish = () => call("patch", `/api/sales/tasks/${id}/status`, seller, { status: "DONE" })
    const edit = () => step({ nextStep: "Send it again", nextStepDueOn: day(2) }, manager)

    const a = await race("Opportunity", [dealId], finish, edit)
    expect([a.overlapped, a.first.status, a.second.status]).toEqual([2, 200, 200])
    // Finished first: the edit starts a new job.
    expect(await tasks()).toMatchObject([{ id, status: "DONE", title: "Send the quote" }, { status: "PENDING", title: "Send it again" }])
    expect((await deal()).nextStep).toBe("Send it again")

    const second = (await tasks())[1].id
    const b = await race("Opportunity", [dealId],
      () => step({ nextStep: "Third", nextStepDueOn: day(3) }, manager),
      () => call("patch", `/api/sales/tasks/${second}/status`, seller, { status: "DONE" }))
    expect([b.overlapped, b.first.status, b.second.status]).toEqual([2, 200, 200])
    expect((await tasks())[1]).toMatchObject({ title: "Third", status: "DONE" })
    expect((await deal()).nextStep).toBeNull()
  })
})
