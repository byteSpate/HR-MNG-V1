/**
 * One shared account with an app person and network people on it (owner,
 * 2026-12-31): who sees which deal in the Funnel, Won Projects and KPIs, and
 * the weekly report.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"
import { runWeeklyFunnelEmail } from "../../jobs/weekly-funnel-email.job"
import { kpiPeriod } from "../kpi/kpi.period"
import { readEvidence } from "../kpi/kpi.sources"
import { getWeeklyFunnelReport } from "./funnel/funnel.report"

let admin: Person
let app1: Person
let app2: Person
let net: Person
let both: Person
let accountId: string
let serial = 0

const NOON = new Date("2026-03-10T06:00:00.000Z") // a Tuesday; its week starts on Sunday 8 March

beforeEach(async () => {
  await emptyDatabase()
  const seller = (salesTeam?: "NETWORKING" | "SOFTWARE_DEVELOPMENT") => person("EMPLOYEE", { salesRole: "SALES_USER", salesTeam })
  admin = await person("SUPER_ADMIN")
  app1 = await seller("SOFTWARE_DEVELOPMENT")
  app2 = await seller("SOFTWARE_DEVELOPMENT")
  net = await seller("NETWORKING")
  both = await seller()
  accountId = (
    await prisma.salesAccount.create({
      data: { name: "Example Ltd", ownerEmployeeId: app1.employeeId, assignments: { create: [app1, app2, net, both].map((p) => ({ employeeId: p.employeeId })) } },
    })
  ).id
})
afterAll(() => prisma.$disconnect())

const deal = async (name: string, owner: Person, track: "NETWORKING" | "SOFTWARE_DEVELOPMENT", over: object = {}) =>
  (
    await prisma.opportunity.create({
      data: {
        serial: `BS-OPP-S${++serial}`, salesAccountId: accountId, name, track, stage: "ON_DECK", offeredOn: NOON, amount: "100",
        ownerEmployeeId: owner.employeeId, firstOwnerEmployeeId: owner.employeeId, createdBy: owner.userId, createdAt: NOON, ...over,
      },
    })
  ).id
const won = (who: Person) => ({ status: "WON", closedAt: NOON, wonByEmployeeId: who.employeeId })
const names = (rows: { name?: string; projectName?: string }[]) => rows.map((r) => r.projectName ?? r.name).sort()
const funnel = async (who: Person) => names((await call("get", "/api/sales/funnel", who)).body.rows)

describe("the Funnel", () => {
  beforeEach(async () => {
    await deal("App", app1, "SOFTWARE_DEVELOPMENT")
    await deal("Network", net, "NETWORKING")
    await deal("Won app", app1, "SOFTWARE_DEVELOPMENT", won(app1))
    await deal("Lost app", app1, "SOFTWARE_DEVELOPMENT", { status: "LOST", closedAt: NOON })
  })

  it("shows ongoing deals of the person's own team, and both teams' to somebody with no team", async () => {
    expect(await funnel(app1)).toEqual(["App"])
    expect(await funnel(app2)).toEqual(["App"])
    expect(await funnel(net)).toEqual(["Network"])
    expect(await funnel(both)).toEqual(["App", "Network"])
  })

  it("always shows a deal to its owner, whatever team it is", async () => {
    await deal("Odd one", net, "SOFTWARE_DEVELOPMENT")
    expect(await funnel(net)).toEqual(["Network", "Odd one"])
  })

  it("counts the same deals in the team list as in each person's own Funnel", async () => {
    const { rows } = (await call("get", "/api/sales/funnel/team", admin)).body
    const count = (who: Person) => rows.find((r: { employeeId: string }) => r.employeeId === who.employeeId).dealCount
    expect([app1, app2, net, both].map(count)).toEqual([1, 1, 1, 2])
  })
})

describe("Won Projects", () => {
  const list = async (who: Person, query = "") => (await call("get", `/api/sales/won-sales${query}`, who)).body

  it("shows a person their team's wins, and both teams' to an admin", async () => {
    await deal("App", app1, "SOFTWARE_DEVELOPMENT", won(app1))
    await deal("Network", net, "NETWORKING", won(net))
    expect(names((await list(app2)).rows)).toEqual(["App"])
    expect(names((await list(net)).rows)).toEqual(["Network"])
    expect(names((await list(admin)).rows)).toEqual(["App", "Network"])
    expect((await list(app2)).team).toBe("SOFTWARE_DEVELOPMENT")
    expect((await list(admin)).team).toBeNull()
    expect((await list(app2, "?track=NETWORKING")).rows).toEqual([])
  })
})

describe("the KPI counts", () => {
  const items = async (key: string, who: Person) => {
    const people = [app1, app2, net, both].map((p) => p.employeeId)
    return (await readEvidence({ employeeIds: people, keys: [key], period: kpiPeriod("2026-03-01", "2026-03-31"), today: NOON })).get(who.employeeId)!.get(key)!.length
  }

  it("counts a new deal for everybody of its team on the account, and for nobody else", async () => {
    await deal("App", app1, "SOFTWARE_DEVELOPMENT")
    expect(await Promise.all([app1, app2, net, both].map((p) => items("OPPORTUNITIES_OPENED", p)))).toEqual([1, 1, 0, 0])
  })

  it("counts a win made by one app person for the other, and its money only once", async () => {
    await deal("App", app1, "SOFTWARE_DEVELOPMENT", won(app2))
    expect(await Promise.all([app1, app2, net].map((p) => items("OPPORTUNITIES_WON", p)))).toEqual([1, 1, 0])
    expect(await Promise.all([app1, app2].map((p) => items("VALUE_OF_DEALS_WON", p)))).toEqual([0, 1])
  })

  it("counts a win with no winner for nobody", async () => {
    await deal("App", app1, "SOFTWARE_DEVELOPMENT", { ...won(app1), wonByEmployeeId: null })
    expect(await items("OPPORTUNITIES_WON", app1)).toBe(0)
  })
})

describe("the weekly report", () => {
  it("says what each person did, from the Friday before to Thursday night", async () => {
    await deal("New", app1, "SOFTWARE_DEVELOPMENT")
    await deal("Friday before", app1, "SOFTWARE_DEVELOPMENT", { createdAt: new Date("2026-03-05T18:00:00.000Z") })
    await deal("Thursday before", app1, "SOFTWARE_DEVELOPMENT", { createdAt: new Date("2026-03-05T17:59:00.000Z") })
    await deal("Friday after", app1, "SOFTWARE_DEVELOPMENT", { createdAt: new Date("2026-03-12T18:00:00.000Z") })
    await deal("Won", app1, "SOFTWARE_DEVELOPMENT", { ...won(app2), createdAt: new Date("2026-01-01T06:00:00.000Z") })
    await prisma.salesMeeting.create({
      data: { salesAccountId: accountId, title: "Demo", scheduledAt: NOON, status: "COMPLETED", completedAt: NOON, completedEmployeeIds: [net.employeeId], createdBy: net.userId } as never,
    })
    const report = await getWeeklyFunnelReport(undefined, NOON)
    expect([report.weekStart, report.weekEnd]).toEqual(["2026-03-08", "2026-03-12"])
    const of = (who: Person) => report.people.find((p) => p.employeeId === who.employeeId)!
    expect(names(of(app1).added)).toEqual(["Friday before", "New"])
    expect(of(app1).won).toEqual([])
    expect(of(app2).won).toMatchObject([{ name: "Won", amount: "100.00" }])
    expect(of(net).meetings).toMatchObject([{ title: "Demo" }])
    // Four ongoing app deals, for both app people; none for the network team.
    expect([of(app1).funnelCount, of(app2).funnelCount, of(net).funnelCount]).toEqual([4, 4, 0])
  })

  it("is for admins only", async () => {
    expect((await call("get", "/api/sales/funnel/weekly-report", app1)).status).toBe(403)
    expect((await call("get", "/api/sales/funnel/weekly-report?week=2026-03-08", admin)).status).toBe(200)
    expect((await call("get", "/api/sales/funnel/weekly-report?week=2026-03-09", admin)).status).toBe(400)
  })

  it("emails each admin once a week, even when the job runs twice", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {})
    await deal("New", app1, "SOFTWARE_DEVELOPMENT")
    expect(await runWeeklyFunnelEmail(NOON)).toBe(1)
    expect(await runWeeklyFunnelEmail(NOON)).toBe(0)
    expect(await prisma.emailDispatch.findMany({ select: { to: true, kind: true, entityId: true } })).toEqual([
      { to: admin.email, kind: "SALES_WEEKLY_FUNNEL", entityId: "2026-03-08" },
    ])
  })
})

describe("the team of a person", () => {
  const set = (who: Person, body: object) => call("patch", `/api/employees/${who.employeeId}/sales-role`, admin, body)
  const team = async (who: Person) => (await prisma.employee.findUniqueOrThrow({ where: { id: who.employeeId } })).salesTeam

  it("is changed alone, kept when left out, and cleared for both teams", async () => {
    expect((await set(app1, { salesRole: "SALES_USER", salesTeam: "NETWORKING" })).status).toBe(200)
    expect(await team(app1)).toBe("NETWORKING")
    await set(app1, { salesRole: "SALES_MANAGER" })
    expect(await team(app1)).toBe("NETWORKING")
    await set(app1, { salesRole: "SALES_MANAGER", salesTeam: null })
    expect(await team(app1)).toBeNull()
  })

  it("comes from the department on first access, and from the migration for people already here", async () => {
    const department = await prisma.department.upsert({ where: { name: "Network & Security" }, update: {}, create: { name: "Network & Security" } })
    const newcomer = await person("EMPLOYEE")
    await prisma.employee.updateMany({ where: { id: { in: [newcomer.employeeId, both.employeeId] } }, data: { departmentId: department.id } })
    expect((await set(newcomer, { salesRole: "SALES_USER" })).body.salesTeam).toBe("NETWORKING")

    const sql = readFileSync(join(__dirname, "../../../prisma/migrations/20261231120000_sales_teams/migration.sql"), "utf8")
    await prisma.$executeRawUnsafe(sql.slice(sql.indexOf('UPDATE "Employee"'), sql.indexOf("-- These two KPIs")))
    expect(await team(both)).toBe("NETWORKING")
    expect(await team(app2)).toBe("SOFTWARE_DEVELOPMENT")
  })
})
