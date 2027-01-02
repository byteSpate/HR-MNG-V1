import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    idCounter: { upsert: vi.fn() },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    employee: { findUnique: vi.fn(), findMany: vi.fn() },
    salesAccount: { findFirst: vi.fn(), findUnique: vi.fn() },
    salesAccountAssignment: { findUnique: vi.fn(), create: vi.fn() },
    opportunity: { create: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    opportunityQuote: { create: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
    opportunityStageEntry: { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    opportunityBrief: { deleteMany: vi.fn() },
    auditLog: { create: vi.fn(), findMany: vi.fn() },
    event: { create: vi.fn() },
  },
}))
vi.mock("../sales.permissions", async () => ({
  ...(await vi.importActual<object>("../sales.permissions")),
  canDo: vi.fn().mockResolvedValue(true),
}))
vi.mock("./opportunity.opening", () => ({ saveOpening: vi.fn() }))
vi.mock("../../customer/customer.link", () => ({ ensureCustomerForAccount: vi.fn() }))

import prisma from "../../../config/prisma"
import { changeOpportunityStage, createOpportunity, updateOpportunity } from "./opportunity.service"
import { BEFORE_CURRENT, FUTURE_STAGE_DATE, NOT_A_DAY } from "./stage.entries"

const db = prisma as any
const actor = (sub: string) => ({ sub, role: "EMPLOYEE", email: "s@example.com", mustChangePassword: false, salesRole: "SALES_USER" }) as any
const OWNER = actor("emp-1")
const COLLABORATOR = actor("emp-3")
const NOW = new Date("2026-12-20T09:00:00.000Z")
const day = (v: string) => new Date(`${v}T00:00:00.000Z`)
const ACCOUNT = { id: "account-1", name: "Rising Group", ownerEmployeeId: "emp-1", assignments: [{ employeeId: "emp-3" }] }
const PERSON = {
  id: "emp-1", fullName: "Rahim", employmentStatus: "ACTIVE", lastWorkingDay: null,
  user: { salesRole: "SALES_USER", isActive: true },
}

const opportunity = (over: Record<string, unknown> = {}) => ({
  id: "opp-1", serial: "BS-OPP-00001", salesAccountId: ACCOUNT.id, meetingId: null, track: "NETWORKING", name: "Core refresh",
  oemAccountManager: null, amount: null, currency: "BDT", expectedCloseDate: null, status: "ONGOING", statusReason: null,
  closedAt: null, stage: "SOLUTIONING", salesStage: null, stageChangedAt: NOW, offeredOn: null, nextStep: null,
  nextStepDueOn: null, ownerEmployeeId: "emp-1", wonByEmployeeId: null, lastActivityAt: NOW, createdBy: "emp-1",
  createdAt: NOW, updatedAt: NOW, owner: PERSON, salesAccount: ACCOUNT, lines: [], ...over,
})

type Entry = { id: string; kind: string; technicalStage?: string; salesStage?: string; reachedOn: Date; isCurrent: boolean }
let rows: Entry[]
const entries = (next: Entry[]) => { rows = next }
const found = (over: Record<string, unknown> = {}) => db.opportunity.findFirst.mockResolvedValue(opportunity(over))
const updateData = () => db.opportunity.update.mock.calls[0][0].data
const newEntries = () => db.opportunityStageEntry.create.mock.calls.map((c: any) => c[0].data)
const entryUpdates = () => db.opportunityStageEntry.update.mock.calls.map((c: any) => c[0])

const ON_DECK = { id: "e0", kind: "TECHNICAL", technicalStage: "ON_DECK", reachedOn: day("2026-12-01"), isCurrent: false }
const SOLUTIONING = { id: "e1", kind: "TECHNICAL", technicalStage: "SOLUTIONING", reachedOn: day("2026-12-13"), isCurrent: true }

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  entries([ON_DECK, SOLUTIONING])
  db.$transaction.mockImplementation(async (fn: any) => fn(prisma))
  db.user.findUnique.mockImplementation(async ({ where }: any) => ({ employee: { id: where.id } }))
  db.user.findMany.mockResolvedValue([])
  db.employee.findUnique.mockResolvedValue(PERSON)
  db.employee.findMany.mockResolvedValue([])
  db.idCounter.upsert.mockResolvedValue({ id: "OPP", value: 7 })
  db.salesAccount.findFirst.mockResolvedValue(ACCOUNT)
  db.opportunityQuote.count.mockResolvedValue(0)
  db.opportunityStageEntry.findMany.mockImplementation(async ({ where }: any) => rows.filter((r) => r.kind === where.kind))
  db.opportunity.create.mockImplementation(async ({ data }: any) => opportunity({ ...data, id: "opp-new" }))
  db.opportunity.update.mockImplementation(async ({ data }: any) => opportunity(data))
  found()
})

describe("moving a stage with its real date (owner, 2026-12-20)", () => {
  it.each([["Owner", OWNER], ["collaborator", COLLABORATOR]])("the %s moves with a past date, and it dates the stage clock", async (_n, who) => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC", stageOn: "2026-12-16" }, who)
    // Noon in Dhaka.
    expect(updateData().stageChangedAt).toEqual(new Date("2026-12-16T06:00:00.000Z"))
    expect(newEntries()).toEqual([expect.objectContaining({
      opportunityId: "opp-1", kind: "TECHNICAL", technicalStage: "DEMO_POC", reachedOn: day("2026-12-16"), isCurrent: true,
    })])
    expect(entryUpdates()).toEqual([{ where: { id: "e1" }, data: { isCurrent: false } }])
  })

  it("uses today and this moment when no date is given", async () => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC" }, COLLABORATOR)
    expect(updateData().stageChangedAt).toEqual(NOW)
    expect(newEntries()[0].reachedOn).toEqual(day("2026-12-20"))
  })

  it("locks the Opportunity before reading it", async () => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC" }, OWNER)
    expect(db.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(db.opportunity.findFirst.mock.invocationCallOrder[0])
  })

  it.each([
    ["a future date", { stage: "DEMO_POC", stageOn: "2026-12-21" }, FUTURE_STAGE_DATE],
    ["a future sales date", { salesStage: "AWARENESS", salesStageOn: "2026-12-21" }, FUTURE_STAGE_DATE],
    ["a date before the current stage", { stage: "DEMO_POC", stageOn: "2026-12-12" }, BEFORE_CURRENT],
    ["a day that does not exist", { stage: "DEMO_POC", stageOn: "2026-02-30" }, NOT_A_DAY],
  ])("refuses %s", async (_n, body, message) => {
    await expect(changeOpportunityStage("opp-1", body as any, OWNER)).rejects.toMatchObject({ statusCode: 400, message })
    expect(db.opportunity.update).not.toHaveBeenCalled()
  })

  it("allows the same day as the current stage", async () => {
    await expect(changeOpportunityStage("opp-1", { stage: "DEMO_POC", stageOn: "2026-12-13" }, OWNER)).resolves.toBeDefined()
  })

  it("moves the opening entry back when it is the only one, so a late entry can have its real dates", async () => {
    entries([{ ...ON_DECK, reachedOn: day("2026-12-20"), isCurrent: true }])
    found({ stage: "ON_DECK" })
    await changeOpportunityStage("opp-1", { stage: "SOLUTIONING", stageOn: "2026-12-13" }, OWNER)
    expect(entryUpdates()).toEqual([{ where: { id: "e0" }, data: { isCurrent: false, reachedOn: day("2026-12-13") } }])
    expect(newEntries()[0].reachedOn).toEqual(day("2026-12-13"))
  })

  it("writes the chosen past day into History", async () => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC", stageOn: "2026-12-16" }, OWNER)
    expect(db.auditLog.create.mock.calls[0][0].data.after).toEqual({ stage: "DEMO_POC", stageOn: "2026-12-16" })
  })

  it("puts the Funnel date on the stage's day when it moves without a quote", async () => {
    await changeOpportunityStage("opp-1", { stage: "BID_SUBMISSION", stageOn: "2026-12-16", skipQuoteReason: "Sent on paper" }, OWNER)
    expect(db.opportunity.update).toHaveBeenCalledWith({ where: { id: "opp-1" }, data: { offeredOn: day("2026-12-16") } })
  })
})

describe("the two stages are separate (owner, 2026-12-20)", () => {
  it("moves one and leaves the other alone, whatever the pair", async () => {
    found({ stage: "TECHNICAL_WIN", salesStage: "AWARENESS", offeredOn: NOW })
    entries([])
    await changeOpportunityStage("opp-1", { salesStage: "RESEARCH_AND_INTERNAL_EDUCATION" }, OWNER)
    expect(updateData()).not.toHaveProperty("stage")
    expect(newEntries()).toEqual([expect.objectContaining({ kind: "SALES", salesStage: "RESEARCH_AND_INTERNAL_EDUCATION" })])
  })

  it("gives each stage its own date", async () => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC", stageOn: "2026-12-16", salesStage: "AWARENESS", salesStageOn: "2026-12-02" }, OWNER)
    expect(newEntries().map((e: any) => [e.kind, e.reachedOn])).toEqual([["TECHNICAL", day("2026-12-16")], ["SALES", day("2026-12-02")]])
  })

  it("moves a sales stage whose own date is not known", async () => {
    found({ salesStage: "AWARENESS" })
    await changeOpportunityStage("opp-1", { salesStage: "RESEARCH_AND_INTERNAL_EDUCATION", salesStageOn: "2026-12-10" }, OWNER)
    expect(newEntries()[0].reachedOn).toEqual(day("2026-12-10"))
  })

  it("clearing the sales stage adds no entry, and none is current", async () => {
    found({ salesStage: "AWARENESS" })
    await changeOpportunityStage("opp-1", { salesStage: null }, OWNER)
    expect(db.opportunityStageEntry.create).not.toHaveBeenCalled()
    expect(db.opportunityStageEntry.updateMany).toHaveBeenCalledWith({
      where: { opportunityId: "opp-1", kind: "SALES", isCurrent: true }, data: { isCurrent: false },
    })
  })
})

describe("where a stage starts", () => {
  it("a new Opportunity gets its first entry today", async () => {
    entries([])
    await createOpportunity({ salesAccountId: "account-1", name: "Firewall", track: "NETWORKING" } as any, OWNER)
    expect(newEntries()).toEqual([expect.objectContaining({
      opportunityId: "opp-new", kind: "TECHNICAL", technicalStage: "ON_DECK", reachedOn: day("2026-12-20"), isCurrent: true,
    })])
  })

  it("a new track starts again at its first stage, and a sales stage that no longer fits is not current", async () => {
    found({ salesStage: "AWARENESS" })
    await updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, OWNER)
    expect(newEntries()).toEqual([expect.objectContaining({ technicalStage: "ON_DECK", reachedOn: day("2026-12-20") })])
    expect(db.opportunityStageEntry.updateMany).toHaveBeenCalledWith({
      where: { opportunityId: "opp-1", kind: "SALES", isCurrent: true }, data: { isCurrent: false },
    })
  })
})

describe("the opening entry is the only one that moves back (review, 2026-12-21)", () => {
  it("never moves a real sales stage date: a single sales entry is not an opening one", async () => {
    entries([{ id: "s3", kind: "SALES", salesStage: "RESEARCH_AND_INTERNAL_EDUCATION", reachedOn: day("2026-12-15"), isCurrent: true }])
    found({ salesStage: "RESEARCH_AND_INTERNAL_EDUCATION" })
    await expect(changeOpportunityStage("opp-1", { salesStage: "BUDGET_AND_TIMING_DETERMINATION", salesStageOn: "2026-12-12" }, OWNER))
      .rejects.toMatchObject({ statusCode: 400, message: BEFORE_CURRENT })
    expect(db.opportunityStageEntry.update).not.toHaveBeenCalled()
  })

  it("does not move an old Opportunity's only stage back past the day it was entered", async () => {
    entries([{ ...ON_DECK, reachedOn: day("2026-11-20"), isCurrent: true }])
    found({ stage: "ON_DECK", createdAt: new Date("2026-10-01T05:00:00.000Z") })
    await expect(changeOpportunityStage("opp-1", { stage: "SOLUTIONING", stageOn: "2026-11-10" }, OWNER))
      .rejects.toMatchObject({ statusCode: 400, message: BEFORE_CURRENT })
  })
})
