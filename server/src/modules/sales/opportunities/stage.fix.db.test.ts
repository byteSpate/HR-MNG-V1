/** Putting a wrongly saved stage right: another stage, another day, or gone (owner, 2026-12-31). */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let admin: Person
let outsider: Person
let id: string

const day = (v: string) => new Date(`${v}T00:00:00.000Z`)
type Kind = "TECHNICAL" | "SALES"

beforeEach(async () => {
  await emptyDatabase()
  admin = await person("SUPER_ADMIN")
  outsider = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  const account = await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: admin.employeeId } })
  id = (
    await prisma.opportunity.create({
      data: { serial: "BS-OPP-T1", salesAccountId: account.id, name: "Core refresh", track: "NETWORKING", stage: "BID_SUBMISSION", offeredOn: day("2026-01-10"), ownerEmployeeId: admin.employeeId },
    })
  ).id
})
afterAll(() => prisma.$disconnect())

const saved = async (kind: Kind, stage: string, on: string, isCurrent = false) =>
  (
    await prisma.opportunityStageEntry.create({
      data: { opportunityId: id, kind, [kind === "TECHNICAL" ? "technicalStage" : "salesStage"]: stage, reachedOn: day(on), isCurrent },
    })
  ).id
const edit = (entry: string, body: object, who = admin) => call("patch", `/api/sales/opportunities/${id}/stage-dates/${entry}`, who, body)
const remove = (entry: string, who = admin) => call("delete", `/api/sales/opportunities/${id}/stage-dates/${entry}`, who)
const deal = () => prisma.opportunity.findUniqueOrThrow({ where: { id } })
const path = async (kind: Kind = "TECHNICAL") =>
  (await prisma.opportunityStageEntry.findMany({ where: { opportunityId: id, kind }, orderBy: [{ reachedOn: "asc" }, { isCurrent: "asc" }] })).map(
    (e) => `${e.technicalStage ?? e.salesStage} ${e.reachedOn.toISOString().slice(0, 10)}${e.isCurrent ? " now" : ""}`
  )

describe("Bid and Submission was chosen before the demo", () => {
  let bid: string
  let demo: string
  beforeEach(async () => {
    await saved("TECHNICAL", "ON_DECK", "2026-01-05")
    demo = await saved("TECHNICAL", "DEMO_POC", "2026-01-12")
    bid = await saved("TECHNICAL", "BID_SUBMISSION", "2026-01-10", true)
  })

  it("lets a date jump over another stage, and the newest date is the stage it is at now", async () => {
    expect((await edit(demo, { reachedOn: "2026-01-20" })).status).toBe(200)
    expect(await path()).toEqual(["ON_DECK 2026-01-05", "BID_SUBMISSION 2026-01-10", "DEMO_POC 2026-01-20 now"])
    expect((await deal()).stage).toBe("DEMO_POC")
  })

  it("changes the stage and the day together, and History keeps both", async () => {
    await prisma.opportunityStageEntry.delete({ where: { id: demo } })
    expect((await edit(bid, { stage: "DEMO_POC", reachedOn: "2026-01-08" })).status).toBe(200)
    expect(await path()).toEqual(["ON_DECK 2026-01-05", "DEMO_POC 2026-01-08 now"])
    const log = await prisma.auditLog.findFirstOrThrow({ where: { entityId: id } })
    expect(log).toMatchObject({ before: { stage: "BID_SUBMISSION", stageOn: "2026-01-10" }, after: { stage: "DEMO_POC", stageOn: "2026-01-08" } })
  })

  it("goes back to the stage before when the current one is deleted, and leaves the Funnel with no quote", async () => {
    expect((await remove(bid)).status).toBe(200)
    const now = await deal()
    expect(now.stage).toBe("DEMO_POC")
    expect(now.offeredOn).toBeNull()
    expect(now.stageChangedAt.toISOString().slice(0, 10)).toBe("2026-01-12")
  })

  it("keeps it in the Funnel when it has a quote", async () => {
    await prisma.opportunityQuote.create({ data: { opportunityId: id, amount: "500", quotedOn: day("2026-01-10"), stage: "BID_SUBMISSION", createdBy: admin.userId, updatedBy: admin.userId } })
    expect((await remove(bid)).status).toBe(200)
    expect((await deal()).offeredOn).not.toBeNull()
  })

  it("does not take an old deal out of the Funnel for an unrelated correction", async () => {
    await prisma.opportunityStageEntry.delete({ where: { id: bid } })
    await prisma.opportunityStageEntry.update({ where: { id: demo }, data: { isCurrent: true } })
    expect((await edit(demo, { reachedOn: "2026-01-13" })).status).toBe(200)
    expect((await deal()).offeredOn).not.toBeNull()
  })

  it("asks for the quote when a stage is changed into the first quote stage", async () => {
    await prisma.opportunity.update({ where: { id }, data: { offeredOn: null } })
    const reply = await edit(demo, { stage: "BID_SUBMISSION" })
    expect(reply.status).toBe(400)
    expect(await path()).toContain("DEMO_POC 2026-01-12")
    const ok = await edit(demo, { stage: "BID_SUBMISSION", quote: { amount: "750", quotedOn: "2026-01-12" } })
    expect(ok.status).toBe(200)
    expect((await deal()).offeredOn).not.toBeNull()
  })

  it("refuses a day still to come, the other list's stage, and somebody who cannot open the deal", async () => {
    expect((await edit(demo, { reachedOn: "2099-01-01" })).status).toBe(400)
    expect((await edit(demo, { stage: "PURCHASE_ORDER_RECEIVED" })).status).toBe(400)
    expect((await edit(demo, {})).status).toBe(400)
    expect((await edit(demo, { reachedOn: "2026-01-09" }, outsider)).status).toBe(404)
    expect((await remove(demo, outsider)).status).toBe(404)
  })
})

it("keeps the only Technical Stage", async () => {
  const only = await saved("TECHNICAL", "ON_DECK", "2026-01-05", true)
  const reply = await remove(only)
  expect(reply.status).toBe(409)
  expect(reply.body.error).toContain("Change it to the right stage")
})

it("sets the sales stage back to Not set when its last one is deleted", async () => {
  await prisma.opportunity.update({ where: { id }, data: { salesStage: "AWARENESS" } })
  const only = await saved("SALES", "AWARENESS", "2026-01-05", true)
  expect((await remove(only)).status).toBe(200)
  expect((await deal()).salesStage).toBeNull()
})

it("keeps a Won deal at its last sales stage", async () => {
  await prisma.opportunity.update({ where: { id }, data: { status: "WON", salesStage: "PURCHASE_ORDER_RECEIVED", closedAt: day("2026-01-20"), wonByEmployeeId: admin.employeeId } })
  const first = await saved("SALES", "AWARENESS", "2026-01-05")
  const last = await saved("SALES", "PURCHASE_ORDER_RECEIVED", "2026-01-20", true)
  expect((await remove(last)).status).toBe(409)
  expect((await edit(first, { reachedOn: "2026-01-25" })).status).toBe(409)
  expect((await edit(first, { reachedOn: "2026-01-06" })).status).toBe(200)
  expect(await path("SALES")).toEqual(["AWARENESS 2026-01-06", "PURCHASE_ORDER_RECEIVED 2026-01-20 now"])
})
