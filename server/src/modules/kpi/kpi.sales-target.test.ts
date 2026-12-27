import { describe, expect, it } from "vitest"

import { dec } from "../payroll/payroll.money"
import { shareForDays } from "./kpi.sales-target"

const year = { amount: dec("4000000"), range: { from: "2026-01-01", to: "2026-12-31" } }
const share = (from: string, to: string, target = year) => shareForDays(target, from, to)?.toFixed(2) ?? null

describe("the part of a yearly Sales target that belongs to the KPI dates", () => {
  it("gives a whole quarter the same amount as the Sales page", () => {
    expect(share("2026-01-01", "2026-03-31")).toBe("1000000.00")
    expect(share("2026-01-01", "2026-12-31")).toBe("4000000.00")
  })

  it("gives part of a quarter its part of the days", () => {
    // December is 31 of the 92 days of the last quarter.
    expect(share("2026-12-01", "2026-12-31")).toBe("336956.52")
  })

  it("uses only the days that the target covers", () => {
    const fromJuly = { amount: dec("900000"), range: { from: "2026-07-01", to: "2026-12-31" } }
    expect(share("2026-01-01", "2026-09-30", fromJuly)).toBe("450000.00")
    expect(share("2026-01-01", "2026-06-30", fromJuly)).toBeNull()
  })

  it("leaves out the days of another year", () => {
    expect(share("2026-10-01", "2027-03-31")).toBe("1000000.00")
    expect(share("2027-01-01", "2027-03-31")).toBeNull()
  })
})
