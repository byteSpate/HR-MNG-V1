/**
 * Many scorecards of one period, measured together: for the lists, the file
 * and the team's progress. The number of queries does not grow with the people.
 */

import prisma from "../../config/prisma"
import type { KpiReview, Prisma } from "../../generated/prisma/client"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { employeeIdFor } from "../sales/sales.access"
import { openEntriesByLine } from "./kpi.entry.read"
import { presentScore, type Measured } from "./kpi.measure"
import { rangeOf } from "./kpi.period.service"
import { full, totalMarks, type FullScorecard } from "./kpi.present"
import { evidenceFrom, finalReviews, measureCard, resultLines, snapshotFrom, waitingIn, type CardSources } from "./kpi.snapshot"
import { metricKeysOf, readEvidence } from "./kpi.sources"

type Where = Prisma.KpiScorecardWhereInput

/** Everybody, drafts included, but never the reader's own draft. For HR. */
export async function everybody(actor: AccessTokenPayload): Promise<Where> {
  const own = await employeeIdFor(actor)
  return own ? { NOT: { employeeId: own, status: "DRAFT" } } : {}
}

export const teamOf = (managerId: string) =>
  ({ status: "ACTIVE", employee: { reportingManagerId: managerId } }) satisfies Where

/** The people who report to the caller now. An account with no employee record has no team. */
export async function ownTeam(actor: AccessTokenPayload): Promise<Where> {
  return teamOf((await employeeIdFor(actor)) ?? "__none__")
}

export interface MeasuredCard {
  card: FullScorecard
  /** For a final score, the saved deals and not the ones in Sales now. */
  sources: CardSources
  measured: Measured[]
  final: KpiReview | undefined
}

export async function measuredCards(where: Where, periodId: string, now: Date): Promise<MeasuredCard[]> {
  const cards = await prisma.kpiScorecard.findMany({
    where: { ...where, periodId },
    include: full,
    orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
  })
  if (cards.length === 0) return []
  const period = rangeOf(cards[0].period)
  const today = officeDateOf(now)
  const active = cards.filter((card) => card.status === "ACTIVE")
  const [evidence, entries, finals] = await Promise.all([
    readEvidence({
      employeeIds: active.map((card) => card.employeeId), metricKeys: metricKeysOf(active.flatMap((card) => card.lines)), period, today,
    }),
    openEntriesByLine(active.map((card) => card.id)),
    finalReviews(active.filter((card) => card.finalizedAt).map((card) => card.id)),
  ])
  return cards.map((card) => {
    const final = finals.get(card.id)
    const sources = {
      evidence: final ? evidenceFrom(final) : (evidence.get(card.employeeId) ?? new Map()),
      entries,
      started: period.start <= now,
      today,
    }
    return { card, sources, measured: measureCard(card, sources), final }
  })
}

/** The lines and score to show: the saved ones when the score is final, and none for a draft. */
export function shownResult({ card, measured, final }: MeasuredCard) {
  const saved = final && snapshotFrom(final)
  return {
    lines: saved?.lines ?? resultLines(card, measured),
    score: card.status === "DRAFT" ? null : (saved?.score ?? presentScore(measured)),
  }
}

export async function scorecardRows(where: Where, periodId: string, now: Date) {
  return (await measuredCards(where, periodId, now)).map((row) => ({
    id: row.card.id,
    status: row.card.status,
    employee: row.card.employee,
    lineCount: row.card.lines.length,
    totalMarks: totalMarks(row.card.lines),
    score: shownResult(row).score,
    /** Null until the score is final. */
    rating: row.final?.rating ?? null,
    /** Results that HR has not checked yet. */
    waitingCount: waitingIn(row.measured),
  }))
}
