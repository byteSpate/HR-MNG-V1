/**
 * One scorecard with its results: live, as it was at the end of a month, or
 * saved in a review. The three use the same rules and give the same shape.
 */

import prisma from "../../config/prisma"
import type { KpiReview } from "../../generated/prisma/client"
import { addDays, formatDateOnly, parseDateOnly } from "../../utils/dates"
import { officeDateOf } from "../attendance/attendance.time"
import { toMoneyString } from "../payroll/payroll.money"
import { openEntriesByLine } from "./kpi.entry.read"
import { measure, presentDate, presentResult, presentScore, type CountableEntry, type Measured } from "./kpi.measure"
import type { KpiMonth } from "./kpi.period"
import { rangeOf } from "./kpi.period.service"
import { presentLine, presentScorecard, type FullScorecard } from "./kpi.present"
import { OPPORTUNITIES_WON } from "./kpi.metrics"
import { metricKeysOf, readEvidence, type Db, type EvidenceByMetric, type EvidenceItem } from "./kpi.sources"

export interface CardSources {
  evidence: EvidenceByMetric
  entries: Map<string, CountableEntry[]>
  /** False before the period starts. */
  started: boolean
  /** The office day to measure due dates from. */
  today: Date
}

export async function loadSources(card: FullScorecard, now: Date, db: Db = prisma): Promise<CardSources> {
  const period = rangeOf(card.period)
  // One after the other: inside a transaction there is only one connection.
  const today = officeDateOf(now)
  const evidence = await readEvidence({ employeeIds: [card.employeeId], metricKeys: metricKeysOf(card.lines), period, today }, db)
  const entries = await openEntriesByLine([card.id], db)
  return { evidence: evidence.get(card.employeeId)!, entries, started: period.start <= now, today }
}

/** The same sources as they were when a month ended: later deals and results are left out. */
export function atMonthEnd(sources: CardSources, month: KpiMonth): CardSources {
  const lastDay = parseDateOnly(month.to)
  return {
    evidence: new Map([...sources.evidence].map(([key, items]) => [key, items.filter((item) => item.on <= month.to)])),
    entries: new Map([...sources.entries].map(([id, rows]) => [id, rows.filter((row) => row.doneOn <= lastDay)])),
    started: true,
    today: addDays(lastDay, 1),
  }
}

export const measureCard = (card: Pick<FullScorecard, "lines">, sources: CardSources): Measured[] =>
  card.lines.map((line) => measure(line, {
      ...sources,
      evidence: line.metricKey ? sources.evidence.get(line.metricKey) : undefined,
      entries: sources.entries.get(line.id) ?? [],
    })
  )

export const waitingIn = (measured: readonly Measured[]) => measured.reduce((total, line) => total + line.waitingCount, 0)

export const resultLines = (card: FullScorecard, measured: readonly Measured[]) =>
  card.lines.map((line, i) => {
    const { checkpoints, ...rest } = presentLine(line)
    return {
      ...rest,
      checkpoints: checkpoints.map((point) => ({ ...point, result: presentDate(measured[i], point.id) })),
      result: presentResult(measured[i]),
    }
  })

/** Everything a page needs to show a saved score again, whatever changes later. */
export function snapshotOf(card: FullScorecard, measured: readonly Measured[], sources: CardSources, managerName: string | null) {
  const { period, employee } = presentScorecard(card)
  return {
    period,
    employee,
    managerName,
    lines: resultLines(card, measured),
    score: presentScore(measured),
    evidence: Object.fromEntries(sources.evidence) as Record<string, EvidenceItem[]>,
  }
}
export type KpiSnapshot = ReturnType<typeof snapshotOf>

/** Scores saved before 23 December 2026 kept only the won deals, as `wins`. */
interface OldSnapshot {
  wins?: Array<{ opportunityId: string; serial: string; wonOn: string }>
}

export function snapshotFrom(review: Pick<KpiReview, "snapshot">): KpiSnapshot {
  const { wins, ...saved } = review.snapshot as unknown as KpiSnapshot & OldSnapshot
  if (!wins) return saved
  return {
    ...saved,
    evidence: { [OPPORTUNITIES_WON]: wins.map((win) => ({ id: win.opportunityId, serial: win.serial, on: win.wonOn, counted: true })) },
  }
}

export const evidenceFrom = (review: Pick<KpiReview, "snapshot">): EvidenceByMetric => new Map(Object.entries(snapshotFrom(review).evidence))

export const presentReview = (review: Omit<KpiReview, "snapshot">) => ({
  id: review.id,
  kind: review.kind,
  month: formatDateOnly(review.month).slice(0, 7),
  version: review.version,
  score: toMoneyString(review.score),
  measuredMarks: toMoneyString(review.measuredMarks),
  rating: review.rating,
  comment: review.comment,
  reason: review.reason,
  reviewerName: review.reviewerName,
  createdAt: review.createdAt,
  agreed: review.agreed,
  reply: review.reply,
  repliedAt: review.repliedAt,
  reopenedAt: review.reopenedAt,
  reopenReason: review.reopenReason,
})

/** The final score that counts now, for each scorecard that has one. */
export async function finalReviews(scorecardIds: string[], db: Db = prisma): Promise<Map<string, KpiReview>> {
  if (scorecardIds.length === 0) return new Map()
  const rows = await db.kpiReview.findMany({ where: { scorecardId: { in: scorecardIds }, kind: "FINAL", reopenedAt: null } })
  return new Map(rows.map((row) => [row.scorecardId, row]))
}
