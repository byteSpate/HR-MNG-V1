import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"
import { countAttainment, scoreLines } from "./kpi.calc"
import { kpiPeriod } from "./kpi.period"
import { countWinsWithMissingData, winsByEmployee } from "./kpi.source.won"

const december = kpiPeriod("2026-12-01", "2026-12-31")
const midDecember = new Date("2026-12-15T06:00:00.000Z")

let admin: Person
let seller: Person
let other: Person
let accountId: string
let serial = 0

beforeEach(async () => {
  await emptyDatabase()
  admin = await person("SUPER_ADMIN")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  other = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  accountId = (await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId } })).id
})
afterAll(() => prisma.$disconnect())

const opportunity = (over: object = {}) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-K${++serial}`,
      salesAccountId: accountId,
      name: "Example deal",
      track: "SOFTWARE_DEVELOPMENT",
      stage: "ON_DECK",
      ownerEmployeeId: seller.employeeId,
      ...over,
    },
  })

const won = (over: object = {}) =>
  opportunity({ status: "WON", wonByEmployeeId: seller.employeeId, closedAt: midDecember, ...over })

const winsOf = async (who: Person, over: object = {}) =>
  (await winsByEmployee({ employeeIds: [who.employeeId], period: december, ...over })).get(who.employeeId)!

describe("opportunities won, on a real database", () => {
  it("counts 8 for eight wins, one repeated request and one win at midnight on 1 January", async () => {
    for (let i = 0; i < 7; i++) await won()
    const eighth = await opportunity()
    const win = () => call("patch", `/api/sales/opportunities/${eighth.id}/status`, admin, { status: "WON" })
    expect((await win()).status).toBe(200)
    // The request stamps today, so move it into the test month before repeating it.
    await prisma.opportunity.update({ where: { id: eighth.id }, data: { closedAt: midDecember } })
    expect((await win()).status).toBe(200)
    await won({ closedAt: new Date("2026-12-31T18:00:00.000Z") })

    const result = await winsOf(seller)
    expect(result.count).toBe(8)
    expect(result.evidence).toHaveLength(8)
    expect(result.evidence.map((e) => e.opportunityId)).toContain(eighth.id)
    const score = scoreLines([{ marks: 100, attainment: countAttainment({ actual: result.count, target: 10 }) }])
    expect(score.earned.toFixed(2)).toBe("80.00")
  })

  it("includes the first instant of the period and the last one before it ends", async () => {
    await won({ closedAt: december.start })
    await won({ closedAt: new Date(december.end.getTime() - 1) })
    await won({ closedAt: new Date(december.start.getTime() - 1) })
    expect((await winsOf(seller)).count).toBe(2)
  })

  it("keeps the credit with the winner when the owner changes later", async () => {
    const deal = await won()
    await prisma.opportunity.update({ where: { id: deal.id }, data: { ownerEmployeeId: other.employeeId } })
    expect((await winsOf(seller)).count).toBe(1)
    expect((await winsOf(other)).count).toBe(0)
  })

  it("stops counting a win that a Sales Admin corrects to Lost", async () => {
    const deal = await won()
    const res = await call("post", `/api/sales/opportunities/${deal.id}/correct-status`, admin, {
      status: "LOST",
      statusReason: "Price",
      reason: "Marked won by mistake",
    })
    expect(res.status).toBe(200)
    expect(await winsOf(seller)).toEqual({ count: 0, evidence: [] })
  })

  it("gives each employee only their own wins, with the proof for each", async () => {
    const mine = await won()
    await won({ wonByEmployeeId: other.employeeId })
    await won({ wonByEmployeeId: other.employeeId })
    const result = await winsByEmployee({ employeeIds: [seller.employeeId, other.employeeId], period: december })
    expect(result.get(seller.employeeId)).toEqual({
      count: 1,
      evidence: [{ opportunityId: mine.id, serial: mine.serial, wonAt: midDecember, amount: null }],
    })
    expect(result.get(other.employeeId)!.count).toBe(2)
  })

  it("can count one track only", async () => {
    await won()
    await won({ track: "NETWORKING" })
    expect((await winsOf(seller, { track: "NETWORKING" })).count).toBe(1)
  })

  it("reports wins with no winner or no win date and does not guess for them", async () => {
    await won({ wonByEmployeeId: null })
    await won({ closedAt: null })
    await won({ wonByEmployeeId: null, closedAt: null })
    await opportunity()
    await won()
    expect(await countWinsWithMissingData()).toBe(3)
    expect((await winsOf(seller)).count).toBe(1)
  })
})
