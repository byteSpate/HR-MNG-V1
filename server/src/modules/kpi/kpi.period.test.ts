import { describe, expect, it } from "vitest"

import { kpiMonths, kpiPeriod } from "./kpi.period"

describe("kpiPeriod", () => {
  it("runs from Dhaka midnight on the first day to Dhaka midnight after the last day", () => {
    expect(kpiPeriod("2026-12-01", "2026-12-31")).toEqual({
      start: new Date("2026-11-30T18:00:00.000Z"),
      end: new Date("2026-12-31T18:00:00.000Z"),
    })
  })

  it("leaves no gap or overlap between two months", () => {
    expect(kpiPeriod("2026-12-01", "2026-12-31").end).toEqual(kpiPeriod("2027-01-01", "2027-01-31").start)
  })

  it("accepts a period of one day", () => {
    const { start, end } = kpiPeriod("2026-12-05", "2026-12-05")
    expect(end.getTime() - start.getTime()).toBe(86_400_000)
  })

  it("refuses an end date before the start date", () => {
    expect(() => kpiPeriod("2026-12-31", "2026-12-01")).toThrow("The end date is before the start date")
  })

  it.each(["2026-02-30", "01-12-2026", ""])("refuses the bad date %j", (bad) => {
    expect(() => kpiPeriod(bad, "2026-12-31")).toThrow("not a real date")
    expect(() => kpiPeriod("2026-12-01", bad)).toThrow("not a real date")
  })
})

describe("kpiMonths", () => {
  it("gives every month of the period, with its last day", () => {
    expect(kpiMonths("2026-12-01", "2027-03-31")).toEqual([
      { month: "2026-12", from: "2026-12-01", to: "2026-12-31" },
      { month: "2027-01", from: "2027-01-01", to: "2027-01-31" },
      { month: "2027-02", from: "2027-02-01", to: "2027-02-28" },
      { month: "2027-03", from: "2027-03-01", to: "2027-03-31" },
    ])
  })

  it("cuts the first and the last month at the edges of the period", () => {
    expect(kpiMonths("2026-12-10", "2027-01-15")).toEqual([
      { month: "2026-12", from: "2026-12-10", to: "2026-12-31" },
      { month: "2027-01", from: "2027-01-01", to: "2027-01-15" },
    ])
  })
})
