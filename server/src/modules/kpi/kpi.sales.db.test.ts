/** Customer visits and new opportunities, made with the real Sales requests. */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { addDays, formatDateOnly } from "../../utils/dates"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"
import { officeDateOf } from "../attendance/attendance.time"
import { kpiPeriod } from "./kpi.period"
import { readEvidence } from "./kpi.sources"

let admin: Person
let seller: Person
let helper: Person
let accountId: string

const today = officeDateOf(new Date())
const day = (n: number) => formatDateOnly(addDays(today, n))
const at = (n: number) => `${day(n)}T06:00:00.000Z`
const period = kpiPeriod(day(-20), day(5))

beforeEach(async () => {
  await emptyDatabase()
  admin = await person("SUPER_ADMIN")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  helper = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  accountId = await account("Example Ltd")
})
afterAll(() => prisma.$disconnect())

const account = async (name: string) =>
  (
    await prisma.salesAccount.create({
      data: { name, ownerEmployeeId: seller.employeeId, assignments: { create: [{ employeeId: seller.employeeId }, { employeeId: helper.employeeId }] } },
    })
  ).id
const sales = (method: "post" | "patch", path: string, body: object, who = seller) => call(method, `/api/sales${path}`, who, body)
const evidence = async (key: string, who: Person) =>
  (await readEvidence({ employeeIds: [who.employeeId], keys: [key], period, today })).get(who.employeeId)!.get(key)!

describe("customer visits", () => {
  const visits = (who: Person) => evidence("CUSTOMER_VISITS", who)
  async function visit({ on = -2, mode = "CUSTOMER_SITE", salesAccountId = accountId, done = true } = {}): Promise<string> {
    const made = await sales("post", "/meetings", { salesAccountId, title: "Visit", mode, scheduledAt: at(on), attendees: [{ side: "OURS", employeeId: helper.employeeId }] })
    expect(made.status).toBe(201)
    if (done) expect((await sales("patch", `/meetings/${made.body.id}/status`, { status: "COMPLETED" })).status).toBe(200)
    return made.body.id
  }

  it("counts a completed visit for everybody of ours who was there, on the day of the visit", async () => {
    const id = await visit()
    for (const who of [seller, helper]) expect(await visits(who)).toEqual([{ id, serial: null, on: day(-2), counted: true }])
    expect(await visits(admin)).toEqual([])
  })

  it("leaves out visits that did not happen, meetings elsewhere, and days outside the period or still to come", async () => {
    await visit({ done: false })
    await visit({ mode: "ONLINE" })
    await visit({ mode: "OUR_OFFICE" })
    await visit({ on: -30 })
    await visit({ on: 3 })
    const cancelled = await visit({ done: false })
    await sales("patch", `/meetings/${cancelled}/status`, { status: "CANCELLED", reason: "Not free" })
    expect(await visits(seller)).toEqual([])
  })

  it("counts two meetings with one customer on one day once, and two customers twice", async () => {
    await visit()
    await visit()
    await visit({ salesAccountId: await account("Second Ltd") })
    expect(await visits(seller)).toHaveLength(2)
  })

  it("does not move the credit when somebody edits the meeting afterwards", async () => {
    const id = await visit()
    expect((await sales("patch", `/meetings/${id}`, { mode: "ONLINE", attendees: [{ side: "OURS", employeeId: seller.employeeId }] })).status).toBe(200)
    expect(await visits(helper)).toHaveLength(1)
    const online = await visit({ mode: "ONLINE" })
    await sales("patch", `/meetings/${online}`, { mode: "CUSTOMER_SITE" })
    expect(await visits(seller)).toHaveLength(1)
  })
})

describe("customers visited", () => {
  const visited = (who: Person) => evidence("ACCOUNTS_VISITED", who)
  const log = async (on: number, over: object = {}, who = seller) => {
    const made = await sales("post", "/tasks/done", { title: "Visited", type: "VISIT_FOLLOW_UP", doneOn: day(on), salesAccountId: accountId, ...over }, who)
    expect(made.status).toBe(201)
    return made.body.id as string
  }
  const meeting = async (on: number, over: object = {}) => {
    const made = await sales("post", "/meetings", { salesAccountId: accountId, title: "Visit", mode: "CUSTOMER_SITE", scheduledAt: at(on), attendees: [], ...over })
    expect(made.status).toBe(201)
    expect((await sales("patch", `/meetings/${made.body.id}/status`, { status: "COMPLETED" })).status).toBe(200)
    return made.body.id as string
  }

  it("counts a visit written with I did this, only for the person who wrote it", async () => {
    const id = await log(-3)
    expect(await visited(seller)).toEqual([{ id, serial: null, on: day(-3), counted: true }])
    expect(await visited(helper)).toEqual([])
  })

  it("counts each customer once in the period, on the day of the first visit", async () => {
    await meeting(-2)
    const first = await log(-6)
    await log(-4)
    const second = await meeting(-5, { salesAccountId: await account("Second Ltd") })
    expect((await visited(seller)).map(({ id, on }) => [id, on])).toEqual([[first, day(-6)], [second, day(-5)]])
  })

  it("leaves out calls, work with no customer, days outside the period, online meetings and planned tasks", async () => {
    await log(-3, { type: "CALL_OR_EMAIL" })
    await log(-3, { salesAccountId: undefined })
    await log(-30)
    await meeting(-3, { mode: "ONLINE" })
    const task = await sales("post", "/tasks", { salesAccountId: accountId, title: "Go there", dueOn: day(0), type: "VISIT_FOLLOW_UP" })
    expect((await sales("patch", `/tasks/${task.body.id}/status`, { status: "DONE" })).status).toBe(200)
    expect(await visited(seller)).toEqual([])
  })
})

describe("customer meetings", () => {
  it("counts every completed meeting, at any place, for everybody of ours who was there", async () => {
    for (const mode of ["ONLINE", "OUR_OFFICE", "CUSTOMER_SITE"]) {
      const made = await sales("post", "/meetings", { salesAccountId: accountId, title: mode, mode, scheduledAt: at(-2), attendees: [{ side: "OURS", employeeId: helper.employeeId }] })
      if (mode !== "OUR_OFFICE") await sales("patch", `/meetings/${made.body.id}/status`, { status: "COMPLETED" })
    }
    for (const who of [seller, helper]) expect(await evidence("CUSTOMER_MEETINGS", who)).toHaveLength(2)
    expect(await evidence("CUSTOMER_MEETINGS", admin)).toEqual([])
  })
})

describe("new opportunities", () => {
  const opened = (who: Person) => evidence("OPPORTUNITIES_OPENED", who)
  const deal = async (who = seller, over: object = {}) => {
    const made = await sales("post", "/opportunities", { salesAccountId: accountId, name: "Deal", track: "NETWORKING", need: { text: "Mail goes down" }, nextStep: "Visit them", nextStepDueOn: "2027-12-30", ...over }, who)
    expect(made.status).toBe(201)
    return made.body.id as string
  }

  it("gives the credit to the first owner, whoever adds it and whoever owns it later", async () => {
    const id = await deal(admin, { ownerEmployeeId: seller.employeeId })
    await prisma.opportunity.update({ where: { id }, data: { ownerEmployeeId: helper.employeeId } })
    expect(await opened(seller)).toEqual([{ id, serial: expect.stringMatching(/OPP/), on: day(0), counted: true }])
    expect(await opened(helper)).toEqual([])
  })

  it("still counts a deal that was lost, but not one handed over from another deal", async () => {
    const first = await deal()
    await prisma.opportunity.update({ where: { id: first }, data: { status: "LOST" } })
    const second = await deal()
    await prisma.opportunity.update({ where: { id: second }, data: { handedOverFromId: first } })
    expect((await opened(seller)).map((item) => item.id)).toEqual([first])
  })
})
