import { describe, expect, it } from "vitest"

import { attainmentPercent, countAttainment, dueDateResult, NO_ELIGIBLE_RECORDS, rateAttainment, ratingOf, scoreLines } from "./kpi.calc"

describe("countAttainment", () => {
  it("is the actual divided by the target", () => {
    expect(countAttainment({ actual: 8, target: 10 }).toString()).toBe("0.8")
  })

  it("never goes above 100%", () => {
    expect(countAttainment({ actual: 13, target: 10 }).toString()).toBe("1")
  })

  it("keeps a confirmed zero as zero", () => {
    expect(countAttainment({ actual: 0, target: 10 }).toString()).toBe("0")
  })

  it.each([0, -1])("refuses a target of %d", (target) => {
    expect(() => countAttainment({ actual: 1, target })).toThrow("The target must be more than 0")
  })

  it("refuses an actual below zero", () => {
    expect(() => countAttainment({ actual: -1, target: 10 })).toThrow("cannot be less than 0")
  })
})

describe("rateAttainment", () => {
  it("gives 90% for 18 of 20 when the target rate is 100%", () => {
    expect(rateAttainment({ numerator: 18, denominator: 20, targetPercent: 100 }).toString()).toBe("0.9")
  })

  it("gives 100% for 18 of 20 when the target rate is 90%", () => {
    expect(rateAttainment({ numerator: 18, denominator: 20, targetPercent: 90 }).toString()).toBe("1")
  })

  it("never goes above 100%", () => {
    expect(rateAttainment({ numerator: 20, denominator: 20, targetPercent: 90 }).toString()).toBe("1")
  })

  it("says there is nothing to measure when no record was eligible", () => {
    expect(rateAttainment({ numerator: 0, denominator: 0, targetPercent: 90 })).toBe(NO_ELIGIBLE_RECORDS)
  })

  it.each([0, -5, 101])("refuses a target rate of %d%%", (targetPercent) => {
    expect(() => rateAttainment({ numerator: 1, denominator: 2, targetPercent })).toThrow("The target rate must be")
  })

  it.each([
    [3, 2],
    [-1, 2],
    [0, -2],
  ])("refuses %d out of %d", (numerator, denominator) => {
    expect(() => rateAttainment({ numerator, denominator, targetPercent: 90 })).toThrow("counts do not match")
  })
})

describe("scoreLines", () => {
  const wins = countAttainment({ actual: 8, target: 10 })

  it("gives 80 marks for 8 of 10 on one 100-mark line", () => {
    const score = scoreLines([{ marks: 100, attainment: wins }])
    expect(score.earned.toFixed(2)).toBe("80.00")
    expect(score.complete).toBe(true)
  })

  it("gives 84 for 80% of 60 marks plus 90% of 40 marks", () => {
    const onTime = rateAttainment({ numerator: 18, denominator: 20, targetPercent: 100 })
    const score = scoreLines([
      { marks: 60, attainment: wins },
      { marks: 40, attainment: onTime },
    ])
    expect(score.earned.toFixed(2)).toBe("84.00")
  })

  it.each([["no eligible records", NO_ELIGIBLE_RECORDS], ["no data yet", null]] as const)(
    "does not move the marks of a line with %s to the other lines",
    (_label, attainment) => {
      const score = scoreLines([
        { marks: 60, attainment: wins },
        { marks: 40, attainment },
      ])
      expect(score.earned.toFixed(2)).toBe("48.00")
      expect(score.measuredMarks.toFixed(2)).toBe("60.00")
      expect(score.totalMarks.toFixed(2)).toBe("100.00")
      expect(score.complete).toBe(false)
    }
  )

  it("rounds once at the end, not once per line", () => {
    const third = countAttainment({ actual: 1, target: 3 })
    const score = scoreLines([1, 2, 3].map(() => ({ marks: 1, attainment: third })))
    expect(score.earned.toFixed(2)).toBe("1.00")
  })

  it("rounds an exact half up even when the division repeats", () => {
    // 10/48 of 3 marks is exactly 0.625.
    const score = scoreLines([{ marks: 3, attainment: countAttainment({ actual: 10, target: 48 }) }])
    expect(score.earned.toFixed(2)).toBe("0.63")
  })

  it("is not complete when there are no lines", () => {
    expect(scoreLines([]).complete).toBe(false)
  })

  it("refuses a line with no marks", () => {
    expect(() => scoreLines([{ marks: 0, attainment: wins }])).toThrow("Marks must be more than 0")
  })
})

it("writes attainment as a percentage with 2 places", () => {
  expect(attainmentPercent(countAttainment({ actual: 8, target: 10 })).toFixed(2)).toBe("80.00")
  expect(attainmentPercent(countAttainment({ actual: 1, target: 3 })).toFixed(2)).toBe("33.33")
})

describe("dueDateResult", () => {
  const day = (value: string) => new Date(`${value}T00:00:00Z`)
  const due = { dueOn: day("2026-12-31"), today: day("2027-02-28") }
  const done = (value: string) => dueDateResult({ ...due, doneOn: day(value), waiting: false })

  it.each([
    ["2026-12-20", "ON_TIME", 0, "1"],
    ["2026-12-31", "ON_TIME", 0, "1"],
    ["2027-01-01", "LATE", 1, "0.7"],
    ["2027-01-15", "LATE", 15, "0.7"],
    ["2027-01-16", "LATE", 16, "0.4"],
  ])("done on %s is %s by %d days and gives %s of the marks", (doneOn, state, daysLate, share) => {
    const result = done(doneOn)
    expect(result).toMatchObject({ state, daysLate })
    expect(String(result.attainment)).toBe(share)
  })

  it("is not measured before or on the due day", () => {
    for (const today of ["2026-12-01", "2026-12-31"]) {
      expect(dueDateResult({ ...due, today: day(today), doneOn: null, waiting: false })).toMatchObject({ state: "NOT_DUE", attainment: null })
    }
  })

  it("gives nothing when the day has passed and nothing was added", () => {
    const result = dueDateResult({ ...due, doneOn: null, waiting: false })
    expect(result.state).toBe("MISSING")
    expect(String(result.attainment)).toBe("0")
  })

  it("does not punish somebody whose result is waiting for HR", () => {
    expect(dueDateResult({ ...due, doneOn: null, waiting: true })).toMatchObject({ state: "WAITING", attainment: null })
  })
})

describe("ratingOf", () => {
  it.each([
    ["100", "Outstanding"],
    ["90", "Outstanding"],
    ["89.99", "Exceeds"],
    ["89.6", "Exceeds"],
    ["75", "Exceeds"],
    ["74.99", "Meets"],
    ["60", "Meets"],
    ["59.99", "Needs improvement"],
    ["40", "Needs improvement"],
    ["39.99", "Unsatisfactory"],
    ["0", "Unsatisfactory"],
  ])("rates %s as %s", (score, rating) => {
    expect(ratingOf(score)).toBe(rating)
  })
})
