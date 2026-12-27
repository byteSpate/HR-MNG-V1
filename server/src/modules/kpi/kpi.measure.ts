/** Turns one line and its results into numbers for a page. Pure: no database and no clock. */

import type { KpiEntry, Prisma } from "../../generated/prisma/client"
import { dec, sum, toMoneyString } from "../payroll/payroll.money"
import {
  attainmentPercent,
  countAttainment,
  dueDateResult,
  NO_ELIGIBLE_RECORDS,
  rateAttainment,
  scoreLines,
  type Attainment,
  type DueDateResult,
} from "./kpi.calc"
import { addsMoney } from "./kpi.metrics"
import { moneyOf, type EvidenceItem } from "./kpi.sources"

type Money = Prisma.Decimal

/**
 * COUNTED includes a real zero. NONE_CONFIRMED is HR saying, at the final score,
 * that there was nothing. The other two mean that there is no number to show.
 */
type ResultState = "COUNTED" | "NO_RESULT_YET" | "NOT_STARTED" | "NONE_CONFIRMED"

export type CountableEntry = Pick<KpiEntry, "lineId" | "checkpointId" | "status" | "doneOn" | "quantity" | "part" | "whole">

export interface MeasurableLine {
  kind: "COUNT" | "RATE" | "DELIVERABLE"
  marks: Money
  target: Money | null
  metricKey: string | null
  checkpoints: ReadonlyArray<{ id: string; dueOn: Date; marks: Money | null }>
}

/** Marks that are scored together. A line with due dates has one part for each date. */
interface Part {
  marks: Money
  attainment: Attainment
}

export interface Measured {
  state: ResultState
  actual: Money | null
  parts: Part[]
  /** By due-date id. Empty for the other types. */
  dates: Map<string, DueDateResult & { earned: Money | null }>
  evidenceCount: number | null
  /** For a percentage: 18 of 20. */
  share: { part: number; whole: number } | null
  waitingCount: number
}

export interface Sources {
  /** False before the period starts. */
  started: boolean
  /** The office day today. */
  today: Date
  /** The records the app found for this line. Undefined when the app does not count it. */
  evidence: readonly EvidenceItem[] | undefined
  /** This line's results, without the refused ones. */
  entries: readonly CountableEntry[]
}

const earnedOf = (parts: readonly Part[]): Money | null => {
  const score = scoreLines(parts)
  return score.measuredMarks.isZero() ? null : score.earned
}

function measureDates(line: MeasurableLine, source: Sources) {
  const dates: Measured["dates"] = new Map()
  const parts = line.checkpoints.map((point) => {
    const own = source.entries.filter((entry) => entry.checkpointId === point.id)
    const result = dueDateResult({
      dueOn: point.dueOn,
      doneOn: own.find((entry) => entry.status === "ACCEPTED")?.doneOn ?? null,
      waiting: own.some((entry) => entry.status === "WAITING"),
      today: source.today,
    })
    const part = { marks: point.marks!, attainment: result.attainment }
    dates.set(point.id, { ...result, earned: earnedOf([part]) })
    return part
  })
  return { parts, dates }
}

export function measure(line: MeasurableLine, source: Sources): Measured {
  const accepted = source.entries.filter((entry) => entry.status === "ACCEPTED")
  const none: Measured = {
    state: source.started ? "NO_RESULT_YET" : "NOT_STARTED",
    actual: null,
    parts: [{ marks: line.marks, attainment: null }],
    dates: new Map(),
    evidenceCount: null,
    share: null,
    waitingCount: source.entries.length - accepted.length,
  }
  if (!source.started) return none
  const counted = (actual: Money, attainment: Attainment, evidenceCount: number): Measured => ({
    ...none, state: "COUNTED", actual, parts: [{ marks: line.marks, attainment }], evidenceCount,
  })

  const rate = (part: number, whole: number, target: Money, evidenceCount: number): Measured => {
    const attainment = rateAttainment({ numerator: part, denominator: whole, targetPercent: target })
    if (attainment === NO_ELIGIBLE_RECORDS) return none
    return { ...counted(attainmentPercent(dec(part).dividedBy(whole)), attainment, evidenceCount), share: { part, whole } }
  }

  if (line.metricKey) {
    if (!source.evidence || !line.target) return none
    const good = source.evidence.filter((item) => item.counted).length
    if (line.kind === "RATE") return rate(good, source.evidence.length, line.target, source.evidence.length)
    const actual = addsMoney(line.metricKey) ? moneyOf(source.evidence) : dec(good)
    return counted(actual, countAttainment({ actual, target: line.target }), good)
  }
  if (line.kind === "DELIVERABLE") {
    const { parts, dates } = measureDates(line, source)
    const isMeasured = parts.some((part) => part.attainment !== null)
    return { ...none, state: isMeasured ? "COUNTED" : "NO_RESULT_YET", parts, dates, evidenceCount: accepted.length }
  }
  if (accepted.length === 0 || !line.target) return none
  if (line.kind === "COUNT") {
    const actual = sum(accepted.map((entry) => entry.quantity ?? dec(0)))
    return counted(actual, countAttainment({ actual, target: line.target }), accepted.length)
  }
  const numerator = accepted.reduce((total, entry) => total + (entry.part ?? 0), 0)
  const denominator = accepted.reduce((total, entry) => total + (entry.whole ?? 0), 0)
  return rate(numerator, denominator, line.target, accepted.length)
}

const hasNoShare = (attainment: Attainment) => attainment === null || attainment === NO_ELIGIBLE_RECORDS

/** True when some of its marks have no result. */
export const isUnmeasured = (measured: Measured): boolean => measured.parts.some((part) => hasNoShare(part.attainment))

/** Gives 0 to the marks without a result. Only for a line that HR confirmed. */
export const confirmNone = (measured: Measured): Measured => ({
  ...measured,
  state: "NONE_CONFIRMED",
  parts: measured.parts.map((part) => (hasNoShare(part.attainment) ? { ...part, attainment: dec(0) } : part)),
  evidenceCount: 0,
})

export function presentResult(measured: Measured) {
  const score = scoreLines(measured.parts)
  const earned = earnedOf(measured.parts)
  return {
    state: measured.state,
    actual: measured.actual && toMoneyString(measured.actual),
    /** Of the marks that have a result, so a date still to come does not pull it down. */
    attainmentPercent: earned && toMoneyString(attainmentPercent(percentShare(measured.parts, score.measuredMarks))),
    earned: earned && toMoneyString(earned),
    evidenceCount: measured.evidenceCount,
    ...(measured.share ? { share: measured.share } : {}),
    waitingCount: measured.waitingCount,
  }
}

const percentShare = (parts: readonly Part[], measuredMarks: Money): Money =>
  sum(
    parts.flatMap(({ marks, attainment }) =>
      attainment === null || attainment === NO_ELIGIBLE_RECORDS ? [] : [marks.times(attainment)]
    )
  ).dividedBy(measuredMarks)

export function presentDate(measured: Measured, checkpointId: string) {
  const date = measured.dates.get(checkpointId)
  return date ? { state: date.state, daysLate: date.daysLate, earned: date.earned && toMoneyString(date.earned) } : null
}

export function presentScore(lines: readonly Measured[]) {
  const score = scoreLines(lines.flatMap((line) => line.parts))
  return {
    earned: toMoneyString(score.earned),
    measuredMarks: toMoneyString(score.measuredMarks),
    totalMarks: toMoneyString(score.totalMarks),
    complete: score.complete,
  }
}
