import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    user: { findUnique: vi.fn() },
    opportunity: { findFirst: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
    opportunityQuote: { create: vi.fn(), findFirst: vi.fn() },
    opportunityStageEntry: { findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    auditLog: { create: vi.fn() },
  },
}))
vi.mock("../sales.permissions", async () => ({
  ...(await vi.importActual<object>("../sales.permissions")),
  canDo: vi.fn(),
}))

import prisma from "../../../config/prisma"
import { dec } from "../../payroll/payroll.money"
import { canDo } from "../sales.permissions"
import { WRONG_TRACK_STAGE } from "../sales.stages"
import { QUOTE_REQUIRED } from "./opportunity.service"
import { FUTURE_STAGE_DATE } from "./stage.entries"
import { addMissedStage, AFTER_CURRENT, changeStageDate, CLOSED_DATES, listStageDates, OUT_OF_ORDER, STILL_FIRST_STAGE, WON_DATE_ELSEWHERE } from "./stage.entries.service"

const db = prisma as any
const actor = (sub: string, salesRole = "SALES_USER") => ({ sub, role: "EMPLOYEE", salesRole }) as any
const OWNER = actor("emp-1")
const COLLABORATOR = actor("emp-3")
const ADMIN = actor("emp-0", "SALES_ADMIN")
const NOW = new Date("2026-12-20T09:00:00.000Z")
const day = (v: string) => new Date(`${v}T00:00:00.000Z`)

const opportunity = (over: object = {}) => ({
  id: "opp-1", serial: "BS-OPP-00001", track: "NETWORKING", status: "ONGOING", stage: "DEMO_POC", salesStage: null,
  stageChangedAt: NOW, offeredOn: null, amount: null, ownerEmployeeId: "emp-1",
  salesAccount: { id: "acc-1", name: "Rising", ownerEmployeeId: "emp-1", assignments: [{ employeeId: "emp-3" }] }, ...over,
})
const ON_DECK = { id: "e1", kind: "TECHNICAL", technicalStage: "ON_DECK", salesStage: null, reachedOn: day("2026-12-01"), isCurrent: false }
const DEMO = { id: "e2", kind: "TECHNICAL", technicalStage: "DEMO_POC", salesStage: null, reachedOn: day("2026-12-16"), isCurrent: true }

let rows: any[]
const found = (over: object = {}) => db.opportunity.findFirst.mockResolvedValue(opportunity(over))
const created = () => db.opportunityStageEntry.create.mock.calls.map((c: any) => c[0].data)
const add = (body: object, who = OWNER) => addMissedStage("opp-1", { kind: "TECHNICAL", ...body } as any, who)

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
  rows = [ON_DECK, DEMO]
  db.$transaction.mockImplementation(async (fn: any) => fn(prisma))
  db.user.findUnique.mockImplementation(async ({ where }: any) => ({ employee: where.id === "emp-0" ? null : { id: where.id } }))
  db.opportunityStageEntry.findMany.mockImplementation(async ({ where }: any) => rows.filter((r) => !where.kind || r.kind === where.kind))
  db.opportunityQuote.create.mockResolvedValue({ id: "q-1", amount: dec("500"), quotedOn: day("2026-12-10"), reference: null })
  vi.mocked(canDo).mockResolvedValue(true)
  found()
})

describe("the list of stage dates", () => {
  it("shows both paths, oldest first, with the current one marked", async () => {
    expect((await listStageDates("opp-1", OWNER)).technical).toEqual([
      { id: "e1", stage: "ON_DECK", reachedOn: "2026-12-01", isCurrent: false },
      { id: "e2", stage: "DEMO_POC", reachedOn: "2026-12-16", isCurrent: true },
    ])
  })

  it("shows a current sales stage whose date nobody knows", async () => {
    found({ salesStage: "AWARENESS" })
    expect((await listStageDates("opp-1", OWNER)).sales).toEqual([{ id: null, stage: "AWARENESS", reachedOn: null, isCurrent: true }])
  })

  it("can be edited by the Owner and a collaborator alike, while the switch is on", async () => {
    expect((await listStageDates("opp-1", OWNER)).canEdit).toBe(true)
    expect((await listStageDates("opp-1", COLLABORATOR)).canEdit).toBe(true)
    vi.mocked(canDo).mockResolvedValue(false)
    expect((await listStageDates("opp-1", OWNER)).canEdit).toBe(false)
  })

  it("can be edited by a Sales Admin only, once the Opportunity is closed", async () => {
    found({ status: "WON" })
    expect((await listStageDates("opp-1", OWNER)).canEdit).toBe(false)
    expect((await listStageDates("opp-1", ADMIN)).canEdit).toBe(true)
  })
})

describe("adding a stage somebody forgot", () => {
  it.each([["Owner", OWNER], ["collaborator", COLLABORATOR]])("the %s adds it between the others, and the current stage stays", async (_n, who) => {
    await add({ stage: "SOLUTIONING", reachedOn: "2026-12-13" }, who)
    expect(created()).toEqual([expect.objectContaining({ technicalStage: "SOLUTIONING", reachedOn: day("2026-12-13"), isCurrent: false })])
    for (const [args] of db.opportunity.update.mock.calls) {
      expect(args.data).not.toHaveProperty("stage")
      expect(args.data).not.toHaveProperty("stageChangedAt")
    }
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({ after: { stage: "SOLUTIONING", stageOn: "2026-12-13" }, note: "Added a missed stage" })
  })

  it.each([
    ["after the current stage", { stage: "SOLUTIONING", reachedOn: "2026-12-17" }, 400, AFTER_CURRENT],
    ["in the future", { stage: "SOLUTIONING", reachedOn: "2026-12-21" }, 400, FUTURE_STAGE_DATE],
    ["of the other track", { stage: "BRD_SRS", reachedOn: "2026-12-13" }, 400, WRONG_TRACK_STAGE.NETWORKING],
    ["that is a quote stage, with no quote", { stage: "BID_SUBMISSION", reachedOn: "2026-12-13" }, 400, QUOTE_REQUIRED],
  ])("refuses one %s", async (_n, body, statusCode, message) => {
    await expect(add(body)).rejects.toMatchObject({ statusCode, message })
    expect(db.opportunityStageEntry.create).not.toHaveBeenCalled()
  })

  it("saves the quote with a missed quote stage", async () => {
    await add({ stage: "BID_SUBMISSION", reachedOn: "2026-12-10", quote: { amount: "500", quotedOn: "2026-12-10", reference: null, note: null } })
    expect(db.opportunityQuote.create).toHaveBeenCalledTimes(1)
    expect(db.opportunity.update).toHaveBeenCalledWith({ where: { id: "opp-1" }, data: { offeredOn: day("2026-12-10") } })
  })

  it("gives a sales stage its date when nobody knew it, and that one is the current one", async () => {
    found({ salesStage: "AWARENESS" })
    await addMissedStage("opp-1", { kind: "SALES", stage: "AWARENESS", reachedOn: "2026-12-05" }, OWNER)
    expect(created()).toEqual([expect.objectContaining({ kind: "SALES", salesStage: "AWARENESS", isCurrent: true })])
  })

  it("is for a Sales Admin once the Opportunity is closed, and asks for no quote", async () => {
    found({ status: "WON" })
    await expect(add({ stage: "SOLUTIONING", reachedOn: "2026-12-13" })).rejects.toMatchObject({ statusCode: 409, message: CLOSED_DATES })
    await expect(add({ stage: "BID_SUBMISSION", reachedOn: "2026-12-13" }, ADMIN)).resolves.toBeDefined()
    expect(db.opportunityQuote.create).not.toHaveBeenCalled()
  })

  it("is refused to a person who does not work the account", async () => {
    db.opportunity.findFirst.mockResolvedValue(null)
    await expect(add({ stage: "SOLUTIONING", reachedOn: "2026-12-13" }, actor("emp-8"))).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe("correcting a stage's date", () => {
  it("moves it, and History keeps both days", async () => {
    await changeStageDate("opp-1", "e1", { reachedOn: "2026-12-03" }, COLLABORATOR)
    expect(db.opportunityStageEntry.update).toHaveBeenCalledWith({ where: { id: "e1" }, data: { reachedOn: day("2026-12-03") } })
    expect(db.auditLog.create.mock.calls[0][0].data).toMatchObject({
      before: { stageOn: "2026-12-01" }, after: { stageOn: "2026-12-03" }, note: "Date changed for On Deck",
    })
  })

  it("stays between the stage before it and the stage after it, same day allowed", async () => {
    await expect(changeStageDate("opp-1", "e1", { reachedOn: "2026-12-17" }, OWNER)).rejects.toMatchObject({ statusCode: 400, message: OUT_OF_ORDER })
    await expect(changeStageDate("opp-1", "e2", { reachedOn: "2026-11-30" }, OWNER)).rejects.toMatchObject({ statusCode: 400, message: OUT_OF_ORDER })
    await expect(changeStageDate("opp-1", "e1", { reachedOn: "2026-12-16" }, OWNER)).resolves.toBeDefined()
  })

  it("moves the stage clock with the current Technical Stage", async () => {
    await changeStageDate("opp-1", "e2", { reachedOn: "2026-12-10" }, OWNER)
    expect(db.opportunity.update.mock.calls[0][0].data.stageChangedAt).toEqual(new Date("2026-12-10T06:00:00.000Z"))
    db.opportunity.update.mockClear()
    await changeStageDate("opp-1", "e1", { reachedOn: "2026-12-02" }, OWNER)
    expect(db.opportunity.update.mock.calls[0][0].data).not.toHaveProperty("stageChangedAt")
  })

  it("writes nothing when the day is the same", async () => {
    await changeStageDate("opp-1", "e1", { reachedOn: "2026-12-01" }, OWNER)
    expect(db.opportunityStageEntry.update).not.toHaveBeenCalled()
    expect(db.auditLog.create).not.toHaveBeenCalled()
  })

  it("says so when the entry is not on this Opportunity", async () => {
    await expect(changeStageDate("opp-1", "e9", { reachedOn: "2026-12-01" }, OWNER)).rejects.toMatchObject({ statusCode: 404 })
  })
})

describe("dates that belong somewhere else (review, 2026-12-21)", () => {
  it("sends the Won stage's date to the Won date, so the two cannot disagree", async () => {
    found({ status: "WON", salesStage: "PURCHASE_ORDER_RECEIVED" })
    rows = [ON_DECK, { id: "w1", kind: "SALES", technicalStage: null, salesStage: "PURCHASE_ORDER_RECEIVED", reachedOn: day("2026-12-10"), isCurrent: true }]
    await expect(changeStageDate("opp-1", "w1", { reachedOn: "2026-12-05" }, ADMIN)).rejects.toMatchObject({ statusCode: 409, message: WON_DATE_ELSEWHERE })
    expect(db.opportunityStageEntry.update).not.toHaveBeenCalled()
  })

  it("sends a later stage on an Opportunity still at its first stage to Update stage", async () => {
    found({ stage: "ON_DECK" })
    rows = [{ ...ON_DECK, reachedOn: day("2026-12-20"), isCurrent: true }]
    await expect(add({ stage: "SOLUTIONING", reachedOn: "2026-12-13" })).rejects.toMatchObject({ statusCode: 400, message: STILL_FIRST_STAGE })
    expect(db.opportunityStageEntry.create).not.toHaveBeenCalled()
  })
})
