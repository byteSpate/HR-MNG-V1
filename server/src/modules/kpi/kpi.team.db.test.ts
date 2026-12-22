import request from "supertest"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import app from "../../app"
import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"

let hr: Person
let manager: Person
let seller: Person
let outsider: Person
let accountId: string
let periodId: string
let serial = 0

const LINES = [
  { title: "Wins", kind: "COUNT", unit: "wins", target: "4", marks: "60", metricKey: "OPPORTUNITIES_WON" },
  { title: "Visits", kind: "COUNT", unit: "visits", target: "10", marks: "40" },
]

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  manager = await person("REPORTING_MANAGER")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  outsider = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  await reportsTo(seller)
  accountId = (await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId } })).id
  periodId = (await call("post", "/api/kpi/periods", hr, { name: "Two months", from: "2026-09-01", to: "2026-10-31" })).body.id
})
afterAll(() => prisma.$disconnect())

const reportsTo = (who: Person) =>
  prisma.employee.update({ where: { id: who.employeeId }, data: { reportingManagerId: manager.employeeId } })
const get = (path: string, who: Person) => call("get", `/api/kpi${path}`, who)

async function card(who: Person, started = true): Promise<string> {
  const id = (await call("post", "/api/kpi/scorecards", hr, { periodId, employeeId: who.employeeId })).body.id
  await call("put", `/api/kpi/scorecards/${id}/lines`, hr, { revision: 1, lines: LINES })
  if (started) expect((await call("post", `/api/kpi/scorecards/${id}/start`, hr, { revision: 2 })).status).toBe(200)
  return id
}
const win = (who: Person, day: string) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-T${++serial}`, salesAccountId: accountId, name: "Deal", track: "NETWORKING", stage: "ON_DECK",
      ownerEmployeeId: who.employeeId, wonByEmployeeId: who.employeeId, status: "WON", closedAt: new Date(`${day}T06:00:00Z`),
    },
  })

describe("the team's progress", () => {
  const trend = async (who: Person, path = "/team/trend") => (await get(`${path}?periodId=${periodId}`, who)).body

  it("shows each person's marks at the end of each month, and the team's wins in each month", async () => {
    const second = await person("EMPLOYEE")
    await reportsTo(second)
    await card(seller)
    await card(second)
    await win(seller, "2026-09-10")
    await win(seller, "2026-10-10")
    await win(second, "2026-10-11")
    const body = await trend(manager)
    expect(body.months).toEqual(["2026-09", "2026-10"])
    const marksOf = (who: Person) =>
      body.people.find((p: any) => p.employee.id === who.employeeId).marks.map((m: any) => m.earned)
    // One win of 4 is 15 of the 60 marks. Marks add up over the period.
    expect(marksOf(seller)).toEqual(["15.00", "30.00"])
    expect(marksOf(second)).toEqual(["0.00", "15.00"])
    expect(body.metrics).toEqual([
      { key: "OPPORTUNITIES_WON", title: "Opportunities won", kind: "COUNT", unit: "wins", months: [{ counted: 1, total: 1 }, { counted: 2, total: 2 }], all: { counted: 3, total: 3 } },
    ])
  })

  it("says who has no started scorecard, and how many KPIs have no result", async () => {
    const waiting = await person("EMPLOYEE")
    await reportsTo(waiting)
    const left = await person("EMPLOYEE")
    await reportsTo(left)
    await prisma.employee.update({ where: { id: left.employeeId }, data: { employmentStatus: "RESIGNED" } })
    await card(seller)
    await card(waiting, false)
    const { coverage } = await trend(manager)
    expect(coverage.people).toBe(2)
    expect(coverage.without.map((p: any) => p.id)).toEqual([waiting.employeeId])
    expect(coverage).toMatchObject({ kpis: 2, kpisWithoutResult: 1, waitingCount: 0 })
  })

  it("does not call a KPI empty when only its later due dates are missing", async () => {
    const next = (await call("post", "/api/kpi/periods", hr, { name: "Long", from: "2026-08-01", to: "2099-12-31" })).body.id
    const id = (await call("post", "/api/kpi/scorecards", hr, { periodId: next, employeeId: seller.employeeId })).body.id
    const site = {
      title: "Website", kind: "DELIVERABLE", marks: "100",
      checkpoints: [{ label: "Design", dueOn: "2026-08-10", marks: "50" }, { label: "Live", dueOn: "2099-12-01", marks: "50" }],
    }
    await call("put", `/api/kpi/scorecards/${id}/lines`, hr, { revision: 1, lines: [site] })
    await call("post", `/api/kpi/scorecards/${id}/start`, hr, { revision: 2 })
    expect((await get(`/team/trend?periodId=${next}`, manager)).body.coverage).toMatchObject({ kpis: 1, kpisWithoutResult: 0 })
  })

  it("shows a manager only their own people, and refuses an employee", async () => {
    await card(seller)
    await card(outsider)
    await win(outsider, "2026-09-10")
    const mine = await trend(manager)
    expect(mine.people.map((p: any) => p.employee.id)).toEqual([seller.employeeId])
    expect(mine.metrics[0].all).toEqual({ counted: 0, total: 0 })
    expect((await get(`/team/trend?periodId=${periodId}`, outsider)).status).toBe(403)
    expect((await get(`/trend?periodId=${periodId}`, manager)).status).toBe(403)
    expect((await trend(hr, "/trend")).people).toHaveLength(2)
  })

  it("keeps a final score's numbers when Sales changes later", async () => {
    const id = await card(seller)
    const deal = await win(seller, "2026-09-10")
    for (const month of ["2026-09", "2026-10"]) {
      expect((await call("post", `/api/kpi/scorecards/${id}/reviews`, hr, { month, seenScore: "15" })).status).toBe(201)
    }
    const visits = await prisma.kpiLine.findFirstOrThrow({ where: { scorecardId: id, title: "Visits" } })
    expect((await call("post", `/api/kpi/scorecards/${id}/final`, hr, { seenScore: "15", noResultLineIds: [visits.id] })).status).toBe(201)
    await prisma.opportunity.update({ where: { id: deal.id }, data: { status: "LOST" } })
    const body = await trend(manager)
    expect(body.people[0].marks.map((m: any) => m.earned)).toEqual(["15.00", "15.00"])
    expect(body.metrics[0].all.counted).toBe(1)
  })
})

describe("the file", () => {
  const file = async (path: string, who: Person) => {
    const res = await request(app).get(`/api/kpi${path}`).set("Authorization", `Bearer ${who.token}`)
    return { status: res.status, text: res.text ?? "" }
  }

  it("has one row for each KPI of a manager's direct reports, and nobody else", async () => {
    await card(seller)
    await card(outsider)
    await win(seller, "2026-09-10")
    const { status, text } = await file(`/team/export?periodId=${periodId}&format=csv`, manager)
    expect(status).toBe(200)
    const rows = text.trim().split(/\r?\n/)
    expect(rows).toHaveLength(3)
    const name = async (who: Person) => (await prisma.employee.findUniqueOrThrow({ where: { id: who.employeeId } })).employeeCode
    expect(text).toContain(await name(seller))
    expect(text).not.toContain(await name(outsider))
    expect(rows[1]).toMatch(/Wins,.*wins/)
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "DATA_EXPORT" } })
    expect(audit.entityId).toBe("KPI_TEAM")
  })

  it("gives HR everybody, but never their own draft", async () => {
    await card(seller)
    await card(outsider)
    const other = await person("SUPER_ADMIN")
    const own = (await call("post", "/api/kpi/scorecards", other, { periodId, employeeId: hr.employeeId })).body.id
    await call("put", `/api/kpi/scorecards/${own}/lines`, other, { revision: 1, lines: LINES })
    const { text } = await file(`/scorecards/export?periodId=${periodId}&format=csv`, hr)
    expect(text.trim().split(/\r?\n/)).toHaveLength(5)
  })

  it("gives one scorecard only to the people who can open it", async () => {
    const mine = await card(seller)
    const other = await card(outsider)
    expect((await file(`/scorecards/${mine}/export?format=csv`, seller)).status).toBe(200)
    expect((await file(`/scorecards/${mine}/export?format=csv`, manager)).status).toBe(200)
    expect((await file(`/scorecards/${other}/export?format=csv`, manager)).status).toBe(403)
    expect((await file(`/scorecards/${other}/export?format=csv`, seller)).status).toBe(403)
    expect((await file(`/scorecards/export?periodId=${periodId}&format=csv`, manager)).status).toBe(403)
    expect((await file(`/team/export?periodId=${periodId}&format=csv`, seller)).status).toBe(403)
  })
})
