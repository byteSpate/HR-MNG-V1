/**
 * How a KPI result becomes marks. Pure: no database and no clock.
 *
 * Attainment is a fraction from 0 to 1, so 80% is 0.8. "Nothing to measure"
 * is never a number, because 0% and 100% would both be false.
 */

import { AppError } from "../../middleware/errorHandler"
import { MS_PER_DAY } from "../../utils/dates"
import { dec, ONE, round2, sum, type Money as Decimal, type MoneyInput as DecimalInput } from "../payroll/payroll.money"

export const NO_ELIGIBLE_RECORDS = "NO_ELIGIBLE_RECORDS" as const

/** `null` means that no data has been given yet. */
export type Attainment = Decimal | typeof NO_ELIGIBLE_RECORDS | null

const capAtFull = (value: Decimal): Decimal => (value.greaterThan(ONE) ? ONE : value)

export function countAttainment(input: { actual: DecimalInput; target: DecimalInput }): Decimal {
  const actual = dec(input.actual)
  const target = dec(input.target)
  if (target.lessThanOrEqualTo(0)) throw new AppError(400, "The target must be more than 0.")
  if (actual.lessThan(0)) throw new AppError(400, "The result cannot be less than 0.")
  return capAtFull(actual.dividedBy(target))
}

/** `targetPercent` is 90 for a target of 90%. */
export function rateAttainment(input: {
  numerator: number
  denominator: number
  targetPercent: DecimalInput
}): Decimal | typeof NO_ELIGIBLE_RECORDS {
  const { numerator, denominator } = input
  const target = dec(input.targetPercent)
  if (target.lessThanOrEqualTo(0) || target.greaterThan(100)) {
    throw new AppError(400, "The target rate must be more than 0% and not more than 100%.")
  }
  if (numerator < 0 || denominator < 0 || numerator > denominator) {
    throw new AppError(400, "The counts do not match. The part cannot be more than the whole.")
  }
  if (denominator === 0) return NO_ELIGIBLE_RECORDS
  return capAtFull(dec(numerator).times(100).dividedBy(target.times(denominator)))
}

/**
 * A repeating division leaves 0.62499999999999999999 where the answer is
 * 0.625. Ten places removes that before the one real rounding.
 */
const roundOnce = (value: Decimal): Decimal => round2(value.toDecimalPlaces(10))

/** 0.8 becomes 80. For showing only; scores are worked out from the fraction. */
export const attainmentPercent = (attainment: Decimal): Decimal => roundOnce(attainment.times(100))

export interface KpiScore {
  earned: Decimal
  /** Marks of the lines that have a result. The rest are never moved to other lines. */
  measuredMarks: Decimal
  totalMarks: Decimal
  complete: boolean
}

export function scoreLines(lines: ReadonlyArray<{ marks: DecimalInput; attainment: Attainment }>): KpiScore {
  const rows = lines.map((line) => ({ marks: dec(line.marks), attainment: line.attainment }))
  if (rows.some((row) => row.marks.lessThanOrEqualTo(0))) throw new AppError(400, "Marks must be more than 0.")

  const measured = rows.flatMap(({ marks, attainment }) =>
    attainment === null || attainment === NO_ELIGIBLE_RECORDS ? [] : [{ marks, attainment }]
  )
  const earned = sum(measured.map(({ marks, attainment }) => marks.times(attainment)))
  return {
    earned: roundOnce(earned),
    measuredMarks: round2(sum(measured.map((row) => row.marks))),
    totalMarks: round2(sum(rows.map((row) => row.marks))),
    complete: rows.length > 0 && measured.length === rows.length,
  }
}

/** From the company's KPI files: on time 100%, 1 to 15 days late 70%, later than that 40%. */
const LATE_SHARES = { short: dec("0.7"), long: dec("0.4"), shortUpToDays: 15 }

export interface DueDateResult {
  state: "NOT_DUE" | "WAITING" | "MISSING" | "ON_TIME" | "LATE"
  daysLate: number
  attainment: Attainment
}

/** All dates are UTC midnights of office days. `doneOn` is the day of the accepted result. */
export function dueDateResult(input: { dueOn: Date; doneOn: Date | null; waiting: boolean; today: Date }): DueDateResult {
  const { dueOn, doneOn, waiting, today } = input
  if (doneOn) {
    const daysLate = Math.round((doneOn.getTime() - dueOn.getTime()) / MS_PER_DAY)
    if (daysLate <= 0) return { state: "ON_TIME", daysLate: 0, attainment: ONE }
    return { state: "LATE", daysLate, attainment: daysLate <= LATE_SHARES.shortUpToDays ? LATE_SHARES.short : LATE_SHARES.long }
  }
  // HR has not looked yet, so it is neither done nor missed.
  if (waiting) return { state: "WAITING", daysLate: 0, attainment: null }
  if (today > dueOn) return { state: "MISSING", daysLate: 0, attainment: dec(0) }
  return { state: "NOT_DUE", daysLate: 0, attainment: null }
}

/** From the company's KPI files. A band starts at exactly its number, so 89.6 is still "Exceeds" (owner, 2026-12-22). */
const RATINGS = [
  { from: 90, name: "Outstanding" },
  { from: 75, name: "Exceeds" },
  { from: 60, name: "Meets" },
  { from: 40, name: "Needs improvement" },
] as const

export const ratingOf = (score: DecimalInput): string =>
  RATINGS.find((band) => dec(score).greaterThanOrEqualTo(band.from))?.name ?? "Unsatisfactory"
