import { beforeEach, describe, expect, it, vi } from "vitest"

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock("../../config/prisma", () => ({ default: { opportunity: { findMany } } }))

import { kpiPeriod } from "./kpi.period"
import { winsByEmployee } from "./kpi.source.won"

const december = kpiPeriod("2026-12-01", "2026-12-31")

describe("winsByEmployee", () => {
  beforeEach(() => findMany.mockReset().mockResolvedValue([]))

  it("reads the wins of many employees with one query", async () => {
    const ids = Array.from({ length: 50 }, (_, i) => `e${i}`)
    const result = await winsByEmployee({ employeeIds: ids, period: december })
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(result.size).toBe(50)
  })

  it("does not read the database when there are no employees", async () => {
    expect((await winsByEmployee({ employeeIds: [], period: december })).size).toBe(0)
    expect(findMany).not.toHaveBeenCalled()
  })
})
