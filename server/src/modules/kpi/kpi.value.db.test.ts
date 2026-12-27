/** The "Value of deals won" KPI, and its link to the target on the Sales overview. */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"

let hr: Person
let superAdmin: Person
let salesAdmin: Person
let manager: Person
let seller: Person
let accountId: string
let serial = 0

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  superAdmin = await person("SUPER_ADMIN")
  salesAdmin = await person("EMPLOYEE", { salesRole: "SALES_ADMIN" })
  manager = await person("REPORTING_MANAGER")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  await prisma.employee.update({ where: { id: seller.employeeId }, data: { reportingManagerId: manager.employeeId } })
  accountId = (await prisma.salesAccount.create({
    data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId, assignments: { create: { employeeId: seller.employeeId } } },
  })).id
})
afterAll(() => prisma.$disconnect())

const line = { title: "Value of deals won", kind: "COUNT", unit: "taka", target: "1000000", marks: "100", metricKey: "VALUE_OF_DEALS_WON", checkpoints: [] }

const won = (amount: string | null, closedAt = "2026-10-15T06:00:00.000Z") =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-V${++serial}`, salesAccountId: accountId, name: `Deal ${serial}`, track: "SOFTWARE_DEVELOPMENT", stage: "ON_DECK",
      ownerEmployeeId: seller.employeeId, wonByEmployeeId: seller.employeeId, status: "WON", amount, closedAt: new Date(closedAt),
    },
  })

const setTarget = async (amount: string, calendarYear = 2026) => {
  const saved = await call("put", "/api/sales/targets", salesAdmin, {
    employeeId: seller.employeeId, calendarYear, amount, startDate: `${calendarYear}-01-01`, endDate: `${calendarYear}-12-31`,
  })
  expect(saved.status).toBe(200)
}

async function card(from = "2026-10-01", to = "2026-11-30", target = line.target) {
  const period = await call("post", "/api/kpi/periods", hr, { name: `${from} on`, from, to })
  const made = await call("post", "/api/kpi/scorecards", hr, { periodId: period.body.id, employeeId: seller.employeeId })
  const saved = await call("put", `/api/kpi/scorecards/${made.body.id}/lines`, hr, { revision: 1, lines: [{ ...line, target }] })
  expect(saved.status).toBe(200)
  const started = await call("post", `/api/kpi/scorecards/${made.body.id}/start`, hr, { revision: saved.body.revision })
  expect(started.status).toBe(200)
  return started.body as { id: string; revision: number; period: { id: string }; lines: Array<{ id: string }> }
}
const result = async (id: string, who = hr) => (await call("get", `/api/kpi/scorecards/${id}/result`, who)).body
const link = async (id: string, who = hr) => call("get", `/api/kpi/scorecards/${id}/sales-target`, who)

describe("the value of the deals a person won", () => {
  it("adds up the prices, and gives the marks", async () => {
    await won("500000.50")
    await won("299999.50")
    await won("900000", "2026-12-01T06:00:00.000Z")
    const { id } = await card()
    const { lines, score } = await result(id)
    expect(lines[0].result).toMatchObject({ state: "COUNTED", actual: "800000.00", attainmentPercent: "80.00", earned: "80.00", evidenceCount: 2 })
    expect(score.earned).toBe("80.00")
  })

  it("adds 0 for a deal with no price, and tells HR but nobody else", async () => {
    await won("400000")
    await won(null)
    const { id } = await card()
    const forHr = await result(id)
    expect(forHr.lines[0].result).toMatchObject({ actual: "400000.00", evidenceCount: 2 })
    expect(forHr.uncounted).toEqual([{ metricKey: "VALUE_OF_DEALS_WON", count: 1 }])
    expect((await result(id, seller)).uncounted).toEqual([])
  })

  it("tells HR about a won deal with no winner, even without the other KPI", async () => {
    const deal = await won("1")
    await prisma.opportunity.update({ where: { id: deal.id }, data: { wonByEmployeeId: null } })
    const { id } = await card()
    expect((await result(id)).uncounted).toEqual([{ metricKey: "OPPORTUNITIES_WON", count: 1 }])
  })

  it("shows the price of each deal only to somebody who can open it in the Sales Hub", async () => {
    await won("400000")
    await won(null)
    const { id, lines } = await card()
    const list = (who: Person) => call("get", `/api/kpi/scorecards/${id}/lines/${lines[0].id}/evidence`, who)
    const own = (await list(seller)).body
    expect(own.amount).toBe("400000.00")
    expect(own.items.map((item: { amount: string | null }) => item.amount)).toEqual(["400000.00", null])
    for (const who of [hr, manager]) {
      const { amount, items } = (await list(who)).body
      expect(amount).toBe("400000.00")
      expect(items).toHaveLength(2)
      for (const item of items) expect(item).not.toHaveProperty("amount")
    }
  })

  it("keeps the prices out of a saved check that a manager can open", async () => {
    await won("400000")
    const { id } = await card()
    const checked = await call("post", `/api/kpi/scorecards/${id}/reviews`, hr, { month: "2026-10", seenScore: "40" })
    expect(checked.status).toBe(201)
    const read = await call("get", `/api/kpi/reviews/${checked.body.id}`, manager)
    expect(read.status).toBe(200)
    expect(read.body.snapshot.lines[0].result.actual).toBe("400000.00")
    expect(read.body.snapshot).not.toHaveProperty("evidence")
  })

  it("adds up the money, not the deals, in the team's progress", async () => {
    await won("400000")
    await won("100000", "2026-11-02T06:00:00.000Z")
    const { period } = await card()
    const { metrics } = (await call("get", `/api/kpi/trend?periodId=${period.id}`, hr)).body
    expect(metrics[0].months.map((month: { amount: string }) => month.amount)).toEqual(["400000.00", "100000.00"])
    expect(metrics[0].all).toEqual({ counted: 2, total: 2, amount: "500000.00" })
  })
})

describe("the link to the Sales target", () => {
  it("suggests the part of the yearly target that belongs to the KPI dates", async () => {
    await setTarget("9200000")
    const { id } = await card("2026-10-01", "2026-12-31")
    expect((await link(id)).body).toEqual({
      suggested: "2300000.00",
      years: [{ year: 2026, from: "2026-10-01", to: "2026-12-31", yearlyTarget: "9200000.00", amount: "2300000.00" }],
      changed: null,
    })
  })

  it("adds two years together, and says which year has no target", async () => {
    await setTarget("9200000")
    const { id } = await card("2026-12-01", "2027-03-31")
    const { suggested, years } = (await link(id)).body
    expect(suggested).toBe("775000.00")
    expect(years[1]).toEqual({ year: 2027, from: "2027-01-01", to: "2027-03-31", yearlyTarget: null, amount: null })
    await setTarget("4000000", 2027)
    expect((await link(id)).body.suggested).toBe("1775000.00")
  })

  it("suggests nothing when Sales has no target", async () => {
    const { id } = await card()
    expect((await link(id)).body).toMatchObject({ suggested: null, changed: null })
  })

  it("never moves the KPI target, but tells HR that Sales changed", async () => {
    await setTarget("9200000")
    const { id } = await card("2026-10-01", "2026-12-31", "2300000")
    await setTarget("4600000")
    expect((await link(id)).body.changed).toEqual({ before: "2300000.00", now: "1150000.00" })
    expect((await result(id)).lines[0].target).toBe("2300000.00")
  })

  it("says nothing when Sales saves the same target again, or when the KPI already has the new one", async () => {
    await setTarget("9200000")
    const { id } = await card("2026-10-01", "2026-12-31", "1150000")
    await setTarget("9200000")
    expect((await link(id)).body.changed).toBeNull()
    await setTarget("4600000")
    expect((await link(id)).body.changed).toBeNull()
  })

  it("stops telling HR after they keep the target, until Sales changes again", async () => {
    await setTarget("9200000")
    const { id } = await card("2026-10-01", "2026-12-31", "2300000")
    await setTarget("4600000")
    const keep = (now: string | null, who = hr) => call("post", `/api/kpi/scorecards/${id}/sales-target/keep`, who, { now })
    expect((await keep("999.00")).status).toBe(409)
    expect((await keep("1150000.00", manager)).status).toBe(403)
    expect((await keep("1150000.00")).status).toBe(204)
    expect((await link(id)).body.changed).toBeNull()
    await setTarget("8000000")
    expect((await link(id)).body.changed).toEqual({ before: "1150000.00", now: "2000000.00" })
  })

  it("is for HR and Super Admin only", async () => {
    const { id } = await card()
    expect((await link(id, superAdmin)).status).toBe(200)
    for (const who of [seller, manager, salesAdmin]) expect((await link(id, who)).status).toBe(403)
  })
})
