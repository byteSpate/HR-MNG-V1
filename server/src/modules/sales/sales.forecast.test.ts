import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../config/prisma", () => ({ default: { opportunity: { groupBy: vi.fn() } } }))

import prisma from "../../config/prisma"
import { dec } from "../payroll/payroll.money"
import { forecastOf, forecastTotals, forecastWhere } from "./sales.forecast"
import { salesStagesFor } from "./sales.stages"

const groupBy = (rows: unknown[]) => vi.mocked(prisma.opportunity.groupBy).mockResolvedValue(rows as never)

beforeEach(() => vi.clearAllMocks())

describe("which forecast group a sales stage is in (owner, 2026-12-20)", () => {
  it.each(["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const)("%s: 4 Pipeline, 3 Best Case, 3 Commit, in order", (track) => {
    expect(salesStagesFor(track).map((s) => forecastOf(s, "ONGOING"))).toEqual([
      ...Array(4).fill("PIPELINE"), ...Array(3).fill("BEST_CASE"), ...Array(3).fill("COMMIT"),
    ])
  })

  it("says Not set with no sales stage, and nothing once closed", () => {
    expect(forecastOf(null, "ONGOING")).toBe("NOT_SET")
    for (const status of ["WON", "LOST", "CANCELLED"] as const) expect(forecastOf("DECISION_TO_FUND", status)).toBeNull()
  })
})

describe("the forecast filter", () => {
  it("is ongoing Opportunities at that group's stages, on both tracks", () => {
    expect(forecastWhere("COMMIT")).toEqual({
      status: "ONGOING",
      salesStage: { in: ["RECOMMENDATION_TO_FUND", "DECISION_TO_FUND", "PURCHASE_ORDER_RECEIVED", "RECOMMENDATION_TO_BUY", "DECISION_TO_BUY", "WORK_ORDER_RECEIVED"] },
    })
    expect(forecastWhere("NOT_SET")).toEqual({ status: "ONGOING", salesStage: null })
  })
})

describe("the totals of each group", () => {
  it("has a null value when nothing is priced, never 0.00", async () => {
    groupBy([{ salesStage: "AWARENESS", _count: { _all: 2, amount: 0 }, _sum: { amount: null } }])
    expect((await forecastTotals({})).PIPELINE).toEqual({ count: 2, value: null, unpricedCount: 2 })
  })

  it("adds both tracks' stages into one group", async () => {
    groupBy([
      { salesStage: "DECISION_TO_FUND", _count: { _all: 1, amount: 1 }, _sum: { amount: dec("100") } },
      { salesStage: "DECISION_TO_BUY", _count: { _all: 2, amount: 1 }, _sum: { amount: dec("50") } },
    ])
    expect((await forecastTotals({})).COMMIT).toEqual({ count: 3, value: "150.00", unpricedCount: 1 })
  })

  it("keeps the ones with no sales stage apart, and shows empty groups as zero Opportunities", async () => {
    groupBy([{ salesStage: null, _count: { _all: 1, amount: 1 }, _sum: { amount: dec("70") } }])
    const totals = await forecastTotals({})
    expect(totals.NOT_SET).toEqual({ count: 1, value: "70.00", unpricedCount: 0 })
    expect(totals.BEST_CASE).toEqual({ count: 0, value: null, unpricedCount: 0 })
  })

  it("counts ongoing Opportunities in the view only, and lets the database add them up", async () => {
    groupBy([])
    const view = { ownerEmployeeId: "emp-1", status: "WON" as const }
    await forecastTotals(view)
    expect(prisma.opportunity.groupBy).toHaveBeenCalledWith(expect.objectContaining({
      by: ["salesStage"], where: { AND: [view, { status: "ONGOING" }] },
    }))
  })
})
