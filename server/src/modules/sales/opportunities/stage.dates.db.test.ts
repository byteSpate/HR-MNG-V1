/**
 * Stage dates on a real PostgreSQL: two people moving a stage at the same
 * moment, and the migration that fills in the old dates from History.
 */

import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { auditCount, call, emptyDatabase, eventCount, person, race, type Person } from "../../../test/db.testkit"

let admin: Person
let other: Person
let accountId: string

const day = (v: string) => new Date(`${v}T00:00:00.000Z`)

beforeEach(async () => {
  await emptyDatabase()
  admin = await person("SUPER_ADMIN")
  other = await person("SUPER_ADMIN")
  accountId = (await prisma.salesAccount.create({ data: { name: "Rising Group", ownerEmployeeId: admin.employeeId } })).id
})
afterAll(() => prisma.$disconnect())

let serial = 0
const opportunity = (over: object = {}) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-T${++serial}`, salesAccountId: accountId, name: "Core refresh", track: "NETWORKING",
      stage: "ON_DECK", ownerEmployeeId: admin.employeeId, ...over,
    },
  })

const path = (opportunityId: string, kind: "TECHNICAL" | "SALES") =>
  prisma.opportunityStageEntry.findMany({
    where: { opportunityId, kind }, orderBy: [{ reachedOn: "asc" }, { isCurrent: "asc" }, { createdAt: "asc" }],
  })

describe("two stage moves at the same moment", () => {
  it("take turns, and one current entry matches the Opportunity", async () => {
    const opp = await opportunity()
    await prisma.opportunityStageEntry.create({
      data: { opportunityId: opp.id, kind: "TECHNICAL", technicalStage: "ON_DECK", reachedOn: day("2026-01-05"), isCurrent: true },
    })
    const move = (who: Person, stage: string) => () => call("patch", `/api/sales/opportunities/${opp.id}/stage`, who, { stage })
    const result = await race("Opportunity", [opp.id], move(admin, "SOLUTIONING"), move(other, "DEMO_POC"))

    expect(result.overlapped).toBe(2)
    expect([result.first.status, result.second.status]).toEqual([200, 200])
    const entries = await path(opp.id, "TECHNICAL")
    expect(entries.map((e) => e.technicalStage)).toEqual(["ON_DECK", "SOLUTIONING", "DEMO_POC"])
    expect(entries.filter((e) => e.isCurrent).map((e) => e.technicalStage)).toEqual(["DEMO_POC"])
    expect((await prisma.opportunity.findUniqueOrThrow({ where: { id: opp.id } })).stage).toBe("DEMO_POC")
  })
})

describe("two people marking Won at the same moment", () => {
  it("gives one Won: one event, one History row, one last sales stage", async () => {
    const opp = await opportunity({ track: "SOFTWARE_DEVELOPMENT" })
    const won = (who: Person) => () => call("patch", `/api/sales/opportunities/${opp.id}/status`, who, { status: "WON" })
    const result = await race("Opportunity", [opp.id], won(admin), won(other))

    expect(result.overlapped).toBe(2)
    expect([result.first.status, result.second.status]).toEqual([200, 200])
    expect(await eventCount(opp.id, "sales.opportunity.won")).toBe(1)
    expect(await auditCount(opp.id, "UPDATE")).toBe(1)
    expect((await path(opp.id, "SALES")).map((e) => [e.salesStage, e.isCurrent])).toEqual([["WORK_ORDER_RECEIVED", true]])
  })
})

describe("the dates filled in from old History", () => {
  const backfill = async () => {
    const file = join(__dirname, "../../../../prisma/migrations/20261220120000_stage_dates/migration.sql")
    await prisma.opportunityStageEntry.deleteMany()
    const sql = readFileSync(file, "utf8").split("-- BACKFILL")[1].replace(/^\s*--.*$/gm, "").replace(/^[^\n]*\n/, "")
    for (const statement of sql.split(";").map((x) => x.trim()).filter(Boolean)) await prisma.$executeRawUnsafe(statement)
  }
  const history = (entityId: string, changedAt: string, before: object, after: object) =>
    prisma.auditLog.create({
      data: { entity: "OPPORTUNITY", entityId, action: "UPDATE", changedBy: admin.userId, changedAt: new Date(changedAt), before, after },
    })

  it("follows the recorded moves, on the office's day", async () => {
    const opp = await opportunity({ stage: "DEMO_POC", salesStage: "AWARENESS", createdAt: new Date("2026-12-01T05:00:00Z") })
    // 01:00 on 13 December in Dhaka, still the 12th in UTC.
    await history(opp.id, "2026-12-12T19:00:00Z", { stage: "ON_DECK" }, { stage: "SOLUTIONING" })
    await history(opp.id, "2026-12-16T05:00:00Z", { stage: "SOLUTIONING", salesStage: null }, { stage: "DEMO_POC", salesStage: "AWARENESS" })
    await backfill()

    const technical = await path(opp.id, "TECHNICAL")
    expect(technical.map((e) => [e.technicalStage, e.reachedOn.toISOString().slice(0, 10), e.isCurrent])).toEqual([
      ["ON_DECK", "2026-12-01", false], ["SOLUTIONING", "2026-12-13", false], ["DEMO_POC", "2026-12-16", true],
    ])
    expect((await path(opp.id, "SALES")).map((e) => [e.salesStage, e.isCurrent])).toEqual([["AWARENESS", true]])
  })

  it("skips a stage name that no longer exists, and still knows the current stage's day", async () => {
    const opp = await opportunity({ stage: "SOLUTIONING", stageChangedAt: new Date("2026-11-20T05:00:00Z") })
    await history(opp.id, "2026-10-01T05:00:00Z", { stage: "REQUIREMENT_RECEIVED" }, { stage: "COMMERCIAL_NEGOTIATION" })
    await backfill()
    expect((await path(opp.id, "TECHNICAL")).map((e) => [e.technicalStage, e.reachedOn.toISOString().slice(0, 10), e.isCurrent])).toEqual([
      ["SOLUTIONING", "2026-11-20", true],
    ])
  })

  it("does not guess a sales stage's day when History does not know it", async () => {
    const opp = await opportunity({ salesStage: "AWARENESS" })
    await backfill()
    expect(await path(opp.id, "SALES")).toEqual([])
    expect(await path(opp.id, "TECHNICAL")).toHaveLength(1)
  })
})
