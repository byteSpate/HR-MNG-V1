import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import type { Role } from "../../generated/prisma/client"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"

let hr: Person
let manager: Person
let seller: Person
let accountId: string
let periodId: string
let serial = 0

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  manager = await person("REPORTING_MANAGER")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  await reportsTo(seller, manager)
  accountId = (await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId } })).id
  // Always already started, whatever day the tests run on.
  periodId = await period("Past month", "2026-10-01", "2026-10-31")
})
afterAll(() => prisma.$disconnect())

const reportsTo = (who: Person, boss: Person) =>
  prisma.employee.update({ where: { id: who.employeeId }, data: { reportingManagerId: boss.employeeId } })
const period = async (name: string, from: string, to: string) =>
  (await call("post", "/api/kpi/periods", hr, { name, from, to })).body.id as string
const get = (path: string, who: Person) => call("get", `/api/kpi${path}`, who)

const wins = { title: "Opportunities won", kind: "COUNT", unit: "wins", target: "10", marks: "60", metricKey: "OPPORTUNITIES_WON" }
const visits = { title: "Visits", kind: "COUNT", unit: "visits", target: "6", marks: "40" }

async function card(who: Person, { started = true, lines = [wins, visits] as object[], inPeriod = periodId } = {}): Promise<string> {
  const id = (await call("post", "/api/kpi/scorecards", hr, { periodId: inPeriod, employeeId: who.employeeId })).body.id
  await call("put", `/api/kpi/scorecards/${id}/lines`, hr, { revision: 1, lines })
  if (started) expect((await call("post", `/api/kpi/scorecards/${id}/start`, hr, { revision: 2 })).status).toBe(200)
  return id
}

async function win(who: Person, times: number, over: object = {}) {
  for (let i = 0; i < times; i++) {
    await prisma.opportunity.create({
      data: {
        serial: `BS-OPP-R${++serial}`, salesAccountId: accountId, name: "Deal", track: "NETWORKING", stage: "ON_DECK",
        ownerEmployeeId: who.employeeId, wonByEmployeeId: who.employeeId, status: "WON", closedAt: new Date("2026-10-15T06:00:00Z"), ...over,
      },
    })
  }
}

describe("a person's own scorecard", () => {
  it("counts wins by itself and does not invent a result for the KPI kept by hand", async () => {
    await card(seller)
    await win(seller, 8)
    const res = await get("/me", seller)
    expect(res.status).toBe(200)
    expect(res.body).toHaveLength(1)
    const [mine] = res.body
    expect(mine.lines[0].result).toEqual({ state: "COUNTED", actual: "8.00", attainmentPercent: "80.00", earned: "48.00", evidenceCount: 8, waitingCount: 0 })
    expect(mine.lines[1].result).toEqual({ state: "NO_RESULT_YET", actual: null, attainmentPercent: null, earned: null, evidenceCount: null, waitingCount: 0 })
    expect(mine.score).toEqual({ earned: "48.00", measuredMarks: "60.00", totalMarks: "100.00", complete: false })
    expect(mine.readAt).toBeTruthy()
  })

  it("shows a real zero when Sales has no wins", async () => {
    await card(seller)
    const [mine] = (await get("/me", seller)).body
    expect(mine.lines[0].result).toMatchObject({ state: "COUNTED", actual: "0.00", earned: "0.00" })
  })

  it("counts older work from the first day that HR chose, only for that KPI", async () => {
    const early = { ...wins, title: "Wins from September", marks: "30", countFrom: "2026-09-01" }
    const id = await card(seller, { lines: [early, { ...wins, marks: "70" }] })
    await win(seller, 1)
    await win(seller, 2, { closedAt: new Date("2026-08-31T18:00:00Z") }) // 00:00 on 1 September in Dhaka
    await win(seller, 4, { closedAt: new Date("2026-08-31T17:59:59Z") })
    const [mine] = (await get("/me", seller)).body
    expect(mine.lines.map((l: any) => [l.countFrom, l.result.actual])).toEqual([["2026-09-01", "3.00"], [null, "1.00"]])
    const listed = await Promise.all(mine.lines.map(async (l: any) => (await get(`/scorecards/${id}/lines/${l.id}/evidence`, seller)).body.total))
    expect(listed).toEqual([3, 1])
    // The team page goes month by month, so it stays inside the period and counts nothing twice.
    const { metrics } = (await get(`/trend?periodId=${periodId}`, hr)).body
    expect(metrics[0].all).toMatchObject({ counted: 1 })
  })

  it("counts deals won before anybody had a team for the whole team, on a scorecard already running", async () => {
    const mate = await person("EMPLOYEE", { salesRole: "SALES_USER" })
    const network = await person("EMPLOYEE", { salesRole: "SALES_USER" })
    const account = await prisma.salesAccount.create({
      data: { name: "Shared Ltd", ownerEmployeeId: seller.employeeId, assignments: { create: [mate, network].map((p) => ({ employeeId: p.employeeId })) } },
    })
    const id = await card(seller, { lines: [{ ...wins, countFrom: "2026-09-01" }, visits] })
    const old = { salesAccountId: account.id, track: "SOFTWARE_DEVELOPMENT" as const }
    await win(mate, 2, { ...old, closedAt: new Date("2026-09-10T06:00:00Z") })
    await win(mate, 1, { ...old, closedAt: new Date("2026-08-10T06:00:00Z") }) // before the first day
    await win(network, 1, { ...old, track: "NETWORKING", closedAt: new Date("2026-09-10T06:00:00Z") })
    const actual = async () => (await get("/me", seller)).body[0].lines[0].result.actual
    expect(await actual()).toBe("0.00")

    // What the release does: people get their team, and nothing else is touched.
    const team = (who: Person[], salesTeam: "SOFTWARE_DEVELOPMENT" | "NETWORKING") =>
      prisma.employee.updateMany({ where: { id: { in: who.map((p) => p.employeeId) } }, data: { salesTeam } })
    await team([seller, mate], "SOFTWARE_DEVELOPMENT")
    await team([network], "NETWORKING")
    expect(await actual()).toBe("2.00")
    const [{ id: lineId }] = (await get("/me", seller)).body[0].lines
    expect((await get(`/scorecards/${id}/lines/${lineId}/evidence`, seller)).body.total).toBe(2)
  })

  it("keeps the first day when an older page saves without it, and drops it when the KPI is entered by hand", async () => {
    const id = await card(seller, { started: false, lines: [{ ...wins, countFrom: "2026-09-01" }] })
    const save = async (over: object) => {
      const { revision, lines } = (await get(`/scorecards/${id}`, hr)).body
      return (await call("put", `/api/kpi/scorecards/${id}/lines`, hr, { revision, lines: [{ ...wins, id: lines[0].id, ...over }] })).body.lines[0].countFrom
    }
    expect(await save({})).toBe("2026-09-01")
    expect(await save({ metricKey: null })).toBe(null)
    expect(await save({ countFrom: "2026-09-10" })).toBe("2026-09-10")
    expect(await save({ countFrom: null })).toBe(null)
  })

  it("shows no result before the period starts", async () => {
    const next = await period("Far away", "2099-01-01", "2099-01-31")
    await card(seller, { inPeriod: next })
    const [mine] = (await get("/me", seller)).body
    expect(mine.lines[0].result).toMatchObject({ state: "NOT_STARTED", actual: null })
    expect(mine.score.measuredMarks).toBe("0.00")
  })

  it("does not show a draft", async () => {
    const id = await card(seller, { started: false })
    expect((await get("/me", seller)).body).toEqual([])
    expect((await get(`/scorecards/${id}/result`, seller)).status).toBe(403)
  })

  it("is an empty list for an account with no employee record", async () => {
    const admin = await person("SUPER_ADMIN")
    await prisma.employee.delete({ where: { id: admin.employeeId } })
    expect((await get("/me", admin)).body).toEqual([])
  })
})

describe("who can see somebody else's scorecard", () => {
  it.each([
    ["EMPLOYEE", 403],
    ["FINANCE_OFFICER", 403],
    ["REPORTING_MANAGER", 403],
    ["SUPER_ADMIN", 200],
    ["HR_ADMIN", 200],
  ] as Array<[Role, number]>)("answers %s, who is not the direct manager, with %d", async (role, status) => {
    const id = await card(seller)
    expect((await get(`/scorecards/${id}/result`, await person(role))).status).toBe(status)
  })

  it("lets the direct manager see it, and stops when the person moves to another manager", async () => {
    const id = await card(seller)
    expect((await get(`/scorecards/${id}/result`, manager)).status).toBe(200)
    await reportsTo(seller, await person("REPORTING_MANAGER"))
    expect((await get(`/scorecards/${id}/result`, manager)).status).toBe(403)
    expect((await get(`/team?periodId=${periodId}`, manager)).body).toEqual([])
  })

  it("does not show the direct manager a draft", async () => {
    const id = await card(seller, { started: false })
    expect((await get(`/scorecards/${id}/result`, manager)).status).toBe(403)
    expect((await get(`/team?periodId=${periodId}`, manager)).body).toEqual([])
    expect((await get("/team/periods", manager)).body).toEqual([])
  })

  it("does not give an employee team rights from the manager link alone", async () => {
    const id = await card(seller)
    const lead = await person("EMPLOYEE")
    await reportsTo(seller, lead)
    expect((await get(`/scorecards/${id}/result`, lead)).status).toBe(403)
    expect((await get(`/team?periodId=${periodId}`, lead)).status).toBe(403)
  })
})

describe("lists with scores", () => {
  it("gives a manager only their own people, and only the periods they have", async () => {
    const outsider = await person("EMPLOYEE")
    await card(seller)
    await card(outsider)
    await win(seller, 5)
    await win(outsider, 9)
    await period("Unused", "2026-11-01", "2026-11-30")
    expect((await get("/team/periods", manager)).body).toMatchObject([{ id: periodId, name: "Past month" }])
    const rows = (await get(`/team?periodId=${periodId}`, manager)).body
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ employee: { id: seller.employeeId }, status: "ACTIVE", score: { earned: "30.00", measuredMarks: "60.00" } })
  })

  it("gives HR everybody, with no score for a draft", async () => {
    const other = await person("EMPLOYEE")
    await card(seller)
    await card(other, { started: false })
    await win(seller, 10)
    const rows = (await get(`/scorecards?periodId=${periodId}`, hr)).body
    const scoreOf = (who: Person) => rows.find((r: any) => r.employee.id === who.employeeId).score
    expect(scoreOf(seller)).toMatchObject({ earned: "60.00" })
    expect(scoreOf(other)).toBeNull()
  })
})

it("tells HR, and nobody else, about won deals that cannot be counted", async () => {
  const id = await card(seller)
  await win(seller, 2, { wonByEmployeeId: null })
  expect((await get(`/scorecards/${id}/result`, hr)).body.uncounted).toEqual([{ metricKey: "OPPORTUNITIES_WON", count: 2 }])
  expect((await get(`/scorecards/${id}/result`, manager)).body.uncounted).toEqual([])
  expect((await get("/me", seller)).body[0].uncounted).toEqual([])
})

describe("the deals behind a number", () => {
  const evidence = async (cardId: string, who: Person, line = 0) => {
    const lineId = (await prisma.kpiLine.findMany({ where: { scorecardId: cardId }, orderBy: { position: "asc" } }))[line].id
    return get(`/scorecards/${cardId}/lines/${lineId}/evidence`, who)
  }

  it("lists exactly the deals that were counted, and leaves out the rest", async () => {
    const id = await card(seller)
    await win(seller, 3)
    await win(seller, 1, { closedAt: new Date("2026-10-31T18:00:00Z") }) // 1 November, 00:00 in Dhaka
    await win(manager, 1)
    await win(seller, 1, { status: "LOST" })
    const res = await evidence(id, seller)
    expect(res.status).toBe(200)
    expect(res.body.total).toBe(3)
    expect(res.body.items).toHaveLength(3)
    expect((await get("/me", seller)).body[0].lines[0].result.evidenceCount).toBe(3)
  })

  it("writes the win day in Dhaka time", async () => {
    const id = await card(seller)
    await win(seller, 1, { closedAt: new Date("2026-10-09T18:30:00Z") })
    expect((await evidence(id, seller)).body.items[0].on).toBe("2026-10-10")
  })

  it("shows names to somebody who can open the deal in Sales, and never an amount", async () => {
    const id = await card(seller)
    await win(seller, 1, { amount: "500000" })
    const [deal] = (await evidence(id, seller)).body.items
    expect(deal).toEqual({
      id: expect.any(String), serial: expect.stringMatching(/^BS-OPP-/), on: "2026-10-15", counted: true,
      names: { title: "Deal", customer: "Example Ltd" },
    })
  })

  it("hides the names from HR and from a manager with no Sales access, but keeps the count", async () => {
    const id = await card(seller)
    await win(seller, 2)
    for (const reader of [hr, manager]) {
      const { body } = await evidence(id, reader)
      expect(body.total).toBe(2)
      expect(body.items.map((d: any) => d.names)).toEqual([null, null])
      expect(JSON.stringify(body)).not.toContain("Example Ltd")
    }
  })

  it("hides the names from the winner when the customer has moved to somebody else", async () => {
    const id = await card(seller)
    await win(seller, 1)
    await prisma.salesAccount.update({ where: { id: accountId }, data: { ownerEmployeeId: manager.employeeId } })
    const { body } = await evidence(id, seller)
    expect(body).toMatchObject({ total: 1, items: [{ names: null }] })
  })

  it("shows names to a Super Admin", async () => {
    const id = await card(seller)
    await win(seller, 1)
    expect((await evidence(id, await person("SUPER_ADMIN"))).body.items[0].names).toMatchObject({ customer: "Example Ltd" })
  })

  it("uses the same door as the scorecard", async () => {
    const id = await card(seller)
    expect((await evidence(id, await person("EMPLOYEE", { salesRole: "SALES_ADMIN" }))).status).toBe(403)
    const draft = await card(await person("EMPLOYEE"), { started: false })
    expect((await evidence(draft, manager)).status).toBe(403)
  })

  it("says so for a KPI kept by hand, and for a line of another scorecard", async () => {
    const id = await card(seller)
    const other = await card(await person("EMPLOYEE"))
    expect((await evidence(id, seller, 1)).status).toBe(400)
    const line = await prisma.kpiLine.findFirstOrThrow({ where: { scorecardId: other } })
    expect((await get(`/scorecards/${id}/lines/${line.id}/evidence`, seller)).status).toBe(404)
  })

  it("lists nothing before the period starts", async () => {
    const next = await period("Far away", "2099-01-01", "2099-01-31")
    const id = await card(seller, { inPeriod: next })
    expect((await evidence(id, seller)).body).toMatchObject({ total: 0, items: [] })
  })
})
