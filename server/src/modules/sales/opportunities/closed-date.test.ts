import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    user: { findUnique: vi.fn() },
    opportunity: { findFirst: vi.fn(), update: vi.fn() },
    opportunityStageEntry: { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn(), updateMany: vi.fn() },
    auditLog: { create: vi.fn(), findMany: vi.fn() },
    event: { create: vi.fn() },
    customerPo: { count: vi.fn() },
    supplierBill: { count: vi.fn() },
    project: { count: vi.fn() },
  },
}))
vi.mock("../../customer/customer.link", () => ({ ensureCustomerForAccount: vi.fn() }))
vi.mock("../../../config/env", async () => {
  const actual = await vi.importActual<{ env: object }>("../../../config/env")
  return { env: { ...actual.env, SALES_GO_LIVE: "2026-09-01", APP_TIMEZONE: "Asia/Dhaka" } }
})

import prisma from "../../../config/prisma"
import { quarterOf } from "../targets/sales.quarters"
import { changeClosedDate, closedAtFor, FUTURE_CLOSE, MAY_NOT_BACKDATE_CLOSE, MONEY_BEFORE_START, WON_BEFORE_STAGE } from "./closed-date"
import { changeOpportunityStatus } from "./opportunity.service"
import { correctOpportunityStatus } from "./opportunity.status"

const db = prisma as any
const OWNER = { sub: "emp-1", role: "EMPLOYEE", salesRole: "SALES_USER" } as any
const ADMIN = { sub: "emp-0", role: "EMPLOYEE", salesRole: "SALES_ADMIN" } as any
const NOW = new Date("2026-12-20T09:00:00.000Z")
const day = (v: string) => new Date(`${v}T00:00:00.000Z`)

const opportunity = (over: object = {}) => ({
  id: "opp-1", serial: "BS-OPP-00001", salesAccountId: "acc-1", track: "NETWORKING", name: "Core refresh", amount: null, currency: "BDT",
  status: "ONGOING", statusReason: null, closedAt: null, stage: "DEMO_POC", salesStage: "DECISION_TO_FUND", stageChangedAt: NOW,
  ownerEmployeeId: "emp-1", wonByEmployeeId: null, lastActivityAt: NOW, createdAt: NOW, updatedAt: NOW, lines: [],
  owner: { id: "emp-1", fullName: "Rahim" }, salesAccount: { id: "acc-1", name: "Rising", ownerEmployeeId: "emp-1", assignments: [] }, ...over,
})
const WON = { status: "WON", closedAt: new Date("2026-12-18T06:00:00.000Z"), salesStage: "PURCHASE_ORDER_RECEIVED", wonByEmployeeId: "emp-1" }
const entry = (id: string, salesStage: string, on: string, isCurrent = false) => ({ id, kind: "SALES", salesStage, technicalStage: null, reachedOn: day(on), isCurrent })
const EARLY = entry("s0", "AWARENESS", "2026-09-05")
const DECISION = entry("s1", "DECISION_TO_FUND", "2026-09-16", true)

let rows: any[]
const found = (over: object = {}) => db.opportunity.findFirst.mockResolvedValue(opportunity(over))
const updateData = () => db.opportunity.update.mock.calls[0][0].data
const entryUpdates = () => db.opportunityStageEntry.update.mock.calls.map((c: any) => c[0])

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  rows = [EARLY, DECISION]
  db.$transaction.mockImplementation(async (fn: any) => fn(prisma))
  db.user.findUnique.mockImplementation(async ({ where }: any) => ({ employee: where.id === "emp-0" ? null : { id: where.id } }))
  db.opportunityStageEntry.findMany.mockImplementation(async () => rows)
  db.opportunity.update.mockImplementation(async ({ data }: any) => opportunity(data))
  for (const model of ["customerPo", "supplierBill", "project"]) db[model].count.mockResolvedValue(0)
  db.auditLog.findMany.mockResolvedValue([])
  found()
})

describe("marking Won with its real date (owner, 2026-12-20)", () => {
  it("lets a Sales Admin pick a past day, kept as noon in the office", async () => {
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", closedOn: "2026-09-30" }, ADMIN)
    expect(updateData().closedAt).toEqual(new Date("2026-09-30T06:00:00.000Z"))
    expect(db.opportunityStageEntry.create.mock.calls[0][0].data).toMatchObject({
      kind: "SALES", salesStage: "PURCHASE_ORDER_RECEIVED", reachedOn: day("2026-09-30"), isCurrent: true,
    })
  })

  it("keeps the last day of a quarter in it, and the next day in the next", () => {
    expect(quarterOf(closedAtFor("2026-09-30", ADMIN, NOW).at)).toBe(3)
    expect(quarterOf(closedAtFor("2026-10-01", ADMIN, NOW).at)).toBe(4)
  })

  it.each(["WON", "LOST", "CANCELLED"] as const)("does not let the Owner backdate %s", async (status) => {
    await expect(changeOpportunityStatus("opp-1", { status, saleType: status === "WON" ? "PRODUCT" : undefined, statusReason: "Price", closedOn: "2026-12-16" }, OWNER))
      .rejects.toMatchObject({ statusCode: 403, message: MAY_NOT_BACKDATE_CLOSE })
    expect(db.opportunity.update).not.toHaveBeenCalled()
  })

  it("lets the Owner mark Won today, at this moment, with or without the date", async () => {
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, OWNER)
    expect(updateData().closedAt).toEqual(NOW)
    db.opportunity.update.mockClear()
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", closedOn: "2026-12-20" }, OWNER)
    expect(updateData().closedAt).toEqual(NOW)
  })

  it("refuses a future date", async () => {
    await expect(changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", closedOn: "2026-12-21" }, ADMIN)).rejects.toMatchObject({ statusCode: 400, message: FUTURE_CLOSE })
  })

  it("refuses a Won date before the current sales stage", async () => {
    await expect(changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", closedOn: "2026-09-10" }, ADMIN)).rejects.toMatchObject({ statusCode: 400, message: WON_BEFORE_STAGE })
    expect(db.opportunity.update).not.toHaveBeenCalled()
  })

  it("refuses a Won date before the only sales stage, and leaves that stage's date alone (review, 2026-12-21)", async () => {
    rows = [entry("s3", "RESEARCH_AND_INTERNAL_EDUCATION", "2026-12-15", true)]
    found({ salesStage: "RESEARCH_AND_INTERNAL_EDUCATION" })
    await expect(changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", closedOn: "2026-12-10" }, ADMIN)).rejects.toMatchObject({ statusCode: 400, message: WON_BEFORE_STAGE })
    expect(db.opportunityStageEntry.update).not.toHaveBeenCalled()
  })

  it("adds no second entry when the sales stage was already the last one", async () => {
    rows = [EARLY, entry("s9", "PURCHASE_ORDER_RECEIVED", "2026-12-15", true)]
    found({ salesStage: "PURCHASE_ORDER_RECEIVED" })
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, OWNER)
    expect(db.opportunityStageEntry.create).not.toHaveBeenCalled()
  })

  it("leaves the sales path alone for Lost", async () => {
    await changeOpportunityStatus("opp-1", { status: "LOST", statusReason: "Price" }, OWNER)
    expect(db.opportunityStageEntry.create).not.toHaveBeenCalled()
  })

  it("locks the Opportunity before reading it", async () => {
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, OWNER)
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(db.opportunity.findFirst.mock.invocationCallOrder[0])
  })
})

describe("changing the date later", () => {
  const change = (closedOn: string, who = ADMIN) => changeClosedDate("opp-1", { closedOn, reason: "Wrong day" }, who)
  beforeEach(() => {
    found(WON)
    rows = [EARLY, { ...DECISION, isCurrent: false }, entry("won", "PURCHASE_ORDER_RECEIVED", "2026-12-18", true)]
  })

  it("moves the Won date and its stage entry, keeps the credit, and writes the reason", async () => {
    await change("2026-12-01")
    expect(updateData().closedAt).toEqual(new Date("2026-12-01T06:00:00.000Z"))
    expect(updateData()).not.toHaveProperty("wonBy")
    expect(entryUpdates()).toEqual([{ where: { id: "won" }, data: { reachedOn: day("2026-12-01") } }])
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ before: { closedOn: "2026-12-18" }, after: { closedOn: "2026-12-01" }, note: "Wrong day" })
  })

  it("is for a Sales Admin only, and only once closed", async () => {
    await expect(change("2026-12-01", OWNER)).rejects.toMatchObject({ statusCode: 403 })
    found()
    await expect(change("2026-12-01")).rejects.toMatchObject({ statusCode: 409 })
  })

  it("refuses a day before the app started once there is a bill or a customer PO", async () => {
    rows = [entry("won", "PURCHASE_ORDER_RECEIVED", "2026-12-18", true)]
    db.supplierBill.count.mockResolvedValue(1)
    await expect(change("2026-08-31")).rejects.toMatchObject({ statusCode: 409, message: MONEY_BEFORE_START })
    await expect(change("2026-09-01")).resolves.toBeDefined()
    db.supplierBill.count.mockResolvedValue(0)
    await expect(change("2026-08-31")).resolves.toBeDefined()
  })

  it("refuses a Won date before the stage before it", async () => {
    await expect(change("2026-09-10")).rejects.toMatchObject({ statusCode: 400, message: WON_BEFORE_STAGE })
  })
})

describe("taking a Won back", () => {
  it("removes the entry Won made, and the earlier sales stage is current again with its own date", async () => {
    found(WON)
    rows = [EARLY, { ...DECISION, isCurrent: false }, entry("won", "PURCHASE_ORDER_RECEIVED", "2026-12-18", true)]
    db.auditLog.findMany.mockResolvedValue([{ before: { status: "ONGOING", salesStage: "DECISION_TO_FUND" }, after: { status: "WON", salesStage: "PURCHASE_ORDER_RECEIVED" } }])
    await correctOpportunityStatus("opp-1", { status: "ONGOING", reason: "Mistake" }, ADMIN)
    expect(db.opportunityStageEntry.delete).toHaveBeenCalledWith({ where: { id: "won" } })
    expect(entryUpdates()).toEqual([{ where: { id: "s1" }, data: { isCurrent: true } }])
  })

  it("keeps a last stage that somebody set before it was Won", async () => {
    found(WON)
    rows = [EARLY, entry("s9", "PURCHASE_ORDER_RECEIVED", "2026-12-18", true)]
    db.auditLog.findMany.mockResolvedValue([{ before: { status: "ONGOING", salesStage: "PURCHASE_ORDER_RECEIVED" }, after: { status: "WON", salesStage: "PURCHASE_ORDER_RECEIVED" } }])
    await correctOpportunityStatus("opp-1", { status: "ONGOING", reason: "Mistake" }, ADMIN)
    expect(db.opportunityStageEntry.delete).not.toHaveBeenCalled()
  })

  it("corrects Lost to Won on the day it closed, or on the day given", async () => {
    found({ status: "LOST", closedAt: new Date("2026-12-10T06:00:00.000Z") })
    await correctOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", reason: "Customer came back" }, ADMIN)
    expect(updateData()).not.toHaveProperty("closedAt")
    expect(db.opportunityStageEntry.create.mock.calls[0][0].data.reachedOn).toEqual(day("2026-12-10"))
    db.opportunity.update.mockClear()
    await correctOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT", reason: "Customer came back", closedOn: "2026-12-15" }, ADMIN)
    expect(updateData().closedAt).toEqual(new Date("2026-12-15T06:00:00.000Z"))
  })
})
