/**
 * Scorecards with their live results. Everything is counted when the page asks,
 * so a correction in Sales shows at once. A final score is the exception: it is
 * read from its saved copy.
 */

import prisma from "../../config/prisma"
import type { KpiReview, Prisma } from "../../generated/prisma/client"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { employeeIdFor } from "../sales/sales.access"
import { isKpiAdmin, visibleScorecard } from "./kpi.access"
import { openEntriesByLine } from "./kpi.entry.read"
import { presentScore } from "./kpi.measure"
import { OPPORTUNITIES_WON } from "./kpi.metrics"
import { presentPeriod, rangeOf } from "./kpi.period.service"
import { employeeSelect, full, presentScorecard, totalMarks, type FullScorecard } from "./kpi.present"
import {
  finalReviews,
  loadSources,
  measureCard,
  presentReview,
  resultLines,
  snapshotFrom,
  waitingIn,
  type CardSources,
  type KpiSnapshot,
} from "./kpi.snapshot"
import { countWinsWithMissingData, winsByEmployee } from "./kpi.source.won"

interface Reader {
  ownEmployeeId: string | null
  isAdmin: boolean
}

/** What Sales says now against what was saved. Results by hand are locked, so only the app's own counts can move. */
const hasMoved = (saved: KpiSnapshot, live: KpiSnapshot["lines"]) =>
  saved.lines.some((line) => line.metricKey !== null && line.result.actual !== live.find((l) => l.id === line.id)?.result.actual)

/** Shows the saved lines and score when the score is final, and live ones until then. */
function withResults(card: FullScorecard, sources: CardSources, final: KpiReview | undefined, reader: Reader, now: Date) {
  const measured = measureCard(card, sources)
  const live = resultLines(card, measured)
  const saved = final && snapshotFrom(final)
  const isOwn = reader.ownEmployeeId === card.employeeId
  return {
    ...presentScorecard(card),
    lines: saved?.lines ?? live,
    score: saved?.score ?? presentScore(measured),
    final: final ? presentReview(final) : null,
    /** Sales changed after the score became final. The final score stays. */
    sourceChanged: !!saved && hasMoved(saved, live),
    /** For showing the right buttons. The server checks again on every action. */
    canAdd: isOwn && card.status === "ACTIVE" && !final,
    canDecide: reader.isAdmin && !isOwn && !final,
    readAt: now,
  }
}

/** The caller's own started scorecards, newest period first. */
export async function myScorecards(actor: AccessTokenPayload, now = new Date()) {
  const own = await employeeIdFor(actor)
  if (!own) return []
  const cards = await prisma.kpiScorecard.findMany({
    where: { employeeId: own, status: "ACTIVE" },
    include: full,
    orderBy: { period: { startsOn: "desc" } },
  })
  const finals = await finalReviews(cards.map((card) => card.id))
  const reader = { ownEmployeeId: own, isAdmin: isKpiAdmin(actor) }
  // Two small queries for each period of one person: a few a year, each on an index.
  return Promise.all(
    cards.map(async (card) => ({
      ...withResults(card, await loadSources(card, now), finals.get(card.id), reader, now),
      uncountedWins: null,
    }))
  )
}

export async function scorecardResult(id: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(id, actor)
  const countsWins = card.lines.some((line) => line.metricKey === OPPORTUNITIES_WON)
  const [sources, finals, ownEmployeeId, uncountedWins] = await Promise.all([
    loadSources(card, now),
    finalReviews(card.finalizedAt ? [card.id] : []),
    employeeIdFor(actor),
    countsWins && isKpiAdmin(actor) ? countWinsWithMissingData() : null,
  ])
  const reader = { ownEmployeeId, isAdmin: isKpiAdmin(actor) }
  /** `uncountedWins`: won deals in the whole company with no winner or no date. Only HR is told. */
  return { ...withResults(card, sources, finals.get(card.id), reader, now), uncountedWins }
}

/** Four queries at most, however many people there are. */
async function rowsWithScores(where: Prisma.KpiScorecardWhereInput, periodId: string, now: Date) {
  const cards = await prisma.kpiScorecard.findMany({
    where: { ...where, periodId },
    include: { period: true, employee: employeeSelect, lines: { include: { checkpoints: true } } },
    orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
  })
  if (cards.length === 0) return []
  const period = rangeOf(cards[0].period)
  const active = cards.filter((card) => card.status === "ACTIVE")
  const [wins, entries, finals] = await Promise.all([
    winsByEmployee({ employeeIds: active.map((card) => card.employeeId), period }),
    openEntriesByLine(active.map((card) => card.id)),
    finalReviews(active.filter((card) => card.finalizedAt).map((card) => card.id)),
  ])
  const clock = { started: period.start <= now, today: officeDateOf(now) }
  return cards.map((card) => {
    const measured = measureCard(card, { wins: wins.get(card.employeeId), entries, ...clock })
    const final = finals.get(card.id)
    return {
      id: card.id,
      status: card.status,
      employee: card.employee,
      lineCount: card.lines.length,
      totalMarks: totalMarks(card.lines),
      score: card.status === "DRAFT" ? null : final ? snapshotFrom(final).score : presentScore(measured),
      /** Null until the score is final. */
      rating: final?.rating ?? null,
      /** Results that HR has not checked yet. */
      waitingCount: waitingIn(measured),
    }
  })
}

/** For HR: everybody, drafts included, but never the reader's own draft. */
export async function listScorecards(periodId: string, actor: AccessTokenPayload, now = new Date()) {
  const own = await employeeIdFor(actor)
  return rowsWithScores(own ? { NOT: { employeeId: own, status: "DRAFT" } } : {}, periodId, now)
}

const teamOf = (managerId: string) =>
  ({ status: "ACTIVE", employee: { reportingManagerId: managerId } }) satisfies Prisma.KpiScorecardWhereInput

/** For a manager: the people who report to them now. */
export async function teamScorecards(periodId: string, actor: AccessTokenPayload, now = new Date()) {
  const own = await employeeIdFor(actor)
  return own ? rowsWithScores(teamOf(own), periodId, now) : []
}

export async function teamPeriods(actor: AccessTokenPayload) {
  const own = await employeeIdFor(actor)
  if (!own) return []
  const rows = await prisma.kpiPeriod.findMany({
    where: { scorecards: { some: teamOf(own) } },
    orderBy: [{ startsOn: "desc" }, { name: "asc" }],
  })
  return rows.map(presentPeriod)
}
