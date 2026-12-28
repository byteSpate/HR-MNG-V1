/** On-time follow-ups, made with the real task requests. */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { addDays, formatDateOnly } from "../../utils/dates"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"
import { officeDateOf } from "../attendance/attendance.time"
import { kpiPeriod } from "./kpi.period"
import { readEvidence } from "./kpi.sources"

let seller: Person
let accountId: string

let hr: Person

const today = officeDateOf(new Date())
const day = (n: number) => formatDateOnly(addDays(today, n))

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  accountId = (await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId } })).id
})
afterAll(() => prisma.$disconnect())

const task = async (dueOn: string, over: object = {}) => {
  const made = await call("post", "/api/sales/tasks", seller, { salesAccountId: accountId, title: "Call them", dueOn, ...over })
  expect(made.status).toBe(201)
  return made.body.id as string
}
const setStatus = async (id: string, body: object) =>
  expect((await call("patch", `/api/sales/tasks/${id}/status`, seller, body)).status).toBe(200)
const move = async (id: string, dueOn: string) => expect((await call("patch", `/api/sales/tasks/${id}`, seller, { dueOn })).status).toBe(200)
const items = async (from = -20, to = 20) =>
  (await readEvidence({ employeeIds: [seller.employeeId], metricKeys: ["FOLLOW_UPS_ON_TIME"], period: kpiPeriod(day(from), day(to)), today }))
    .get(seller.employeeId)!.get("FOLLOW_UPS_ON_TIME")!

describe("on-time follow-ups", () => {
  it("is on time when Done is pressed on or before the first due day, and late after it", async () => {
    const good = await task(day(0))
    const late = await task(day(-3))
    await setStatus(good, { status: "DONE" })
    await setStatus(late, { status: "DONE" })
    expect(await items()).toEqual([
      { id: late, serial: null, on: day(-3), counted: false, doneOn: day(0) },
      { id: good, serial: null, on: day(0), counted: true, doneOn: day(0) },
    ])
  })

  it("uses the day Done was pressed, not an earlier day that the person picked", async () => {
    const id = await task(day(-3))
    await setStatus(id, { status: "DONE", doneOn: day(-4) })
    expect((await items())[0]).toMatchObject({ counted: false, doneOn: day(0) })
  })

  it("keeps the first due day when the date is moved, before or after it is done", async () => {
    const id = await task(day(-3))
    await move(id, day(4))
    await setStatus(id, { status: "DONE" })
    await move(id, day(-1))
    expect(await items()).toMatchObject([{ on: day(-3), counted: false }])
  })

  it("counts a missed one as not done after its day, and leaves out one that is not due yet", async () => {
    await task(day(-1))
    await task(day(0))
    await task(day(6))
    expect(await items()).toMatchObject([{ on: day(-1), counted: false, doneOn: null }])
  })

  it("starts again when a done task is opened again", async () => {
    const id = await task(day(-1))
    await setStatus(id, { status: "DONE" })
    await setStatus(id, { status: "PENDING" })
    expect(await items()).toMatchObject([{ counted: false, doneOn: null }])
  })

  it("leaves out cancelled tasks, 'I did this', and work with no customer", async () => {
    await setStatus(await task(day(-1)), { status: "CANCELLED", reason: "Not needed" })
    const logged = await call("post", "/api/sales/tasks/done", seller, { salesAccountId: accountId, title: "Called", doneOn: day(-1), type: "CALL_OR_EMAIL" })
    expect(logged.status).toBe(201)
    await task(day(-1), { salesAccountId: undefined, type: "LEARNING" })
    expect(await items()).toEqual([])
  })

  it("counts by the first due day, so the last day of the period is in and the next is out", async () => {
    await task(day(-5))
    await task(day(-4))
    expect((await items(-20, -5)).map((item) => item.on)).toEqual([day(-5)])
  })
})

describe("on a scorecard", () => {
  const target = { title: "On time", kind: "RATE", target: "100", marks: "40", metricKey: "FOLLOW_UPS_ON_TIME" }
  const byHand = { title: "Reports", kind: "COUNT", unit: "reports", target: "4", marks: "60" }
  async function startedCard(): Promise<string> {
    const periodId = (await call("post", "/api/kpi/periods", hr, { name: "Now", from: day(-20), to: day(20) })).body.id
    const id = (await call("post", "/api/kpi/scorecards", hr, { periodId, employeeId: seller.employeeId })).body.id
    expect((await call("put", `/api/kpi/scorecards/${id}/lines`, hr, { revision: 1, lines: [target, byHand] })).status).toBe(200)
    expect((await call("post", `/api/kpi/scorecards/${id}/start`, hr, { revision: 2 })).status).toBe(200)
    return id
  }
  const result = async (id: string, who = hr) => (await call("get", `/api/kpi/scorecards/${id}/result`, who)).body

  it("shows the percentage with both numbers, and the tasks behind it", async () => {
    const id = await startedCard()
    await setStatus(await task(day(0)), { status: "DONE" })
    await task(day(-1))
    const card = await result(id)
    expect(card.lines[0].result).toMatchObject({ actual: "50.00", earned: "20.00", share: { part: 1, whole: 2 }, evidenceCount: 2 })
    const list = (who: Person) => call("get", `/api/kpi/scorecards/${id}/lines/${card.lines[0].id}/evidence`, who)
    expect((await list(seller)).body).toMatchObject({ total: 2, counted: 1, items: [{ names: { title: "Call them", customer: "Example Ltd" } }, {}] })
    expect((await list(hr)).body.items.map((item: any) => item.names)).toEqual([null, null])
  })

  it("has no result, and not 0%, when nothing was due", async () => {
    expect((await result(await startedCard())).lines[0].result).toMatchObject({ state: "NO_RESULT_YET", actual: null, earned: null })
  })

  it("tells HR about an old task it cannot judge", async () => {
    const id = await startedCard()
    await prisma.salesTask.update({ where: { id: await task(day(-2)) }, data: { firstDueOn: null } })
    expect((await result(id)).uncounted).toEqual([{ metricKey: "FOLLOW_UPS_ON_TIME", count: 1 }])
    expect((await result(id, seller)).uncounted).toEqual([])
  })
})
