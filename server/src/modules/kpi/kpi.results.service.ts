/**
 * Scorecards with their live results. Everything is counted when the page asks,
 * so a correction in Sales shows at once. A final score is the exception: it is
 * read from its saved copy.
 */

import prisma from "../../config/prisma"
import type { KpiReview } from "../../generated/prisma/client"
import type { AccessTokenPayload } from "../auth/auth.types"
import { employeeIdFor } from "../sales/sales.access"
import { isKpiAdmin, visibleScorecard } from "./kpi.access"
import { everybody, ownTeam, scorecardRows, teamOf } from "./kpi.list.service"
import { presentScore } from "./kpi.measure"
import { presentPeriod, rangeOf } from "./kpi.period.service"
import { full, presentScorecard, type FullScorecard } from "./kpi.present"
import {
  finalReviews,
  loadSources,
  measureCard,
  presentReview,
  resultLines,
  snapshotFrom,
  type CardSources,
  type KpiSnapshot,
} from "./kpi.snapshot"
import { countMissing, evidenceKeysOf } from "./kpi.sources"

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
      uncounted: [],
    }))
  )
}

export async function scorecardResult(id: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(id, actor)
  const [sources, finals, ownEmployeeId, uncounted] = await Promise.all([
    loadSources(card, now),
    finalReviews(card.finalizedAt ? [card.id] : []),
    employeeIdFor(actor),
    isKpiAdmin(actor) ? countMissing(evidenceKeysOf(card.lines), card.employeeId, rangeOf(card.period)) : [],
  ])
  const reader = { ownEmployeeId, isAdmin: isKpiAdmin(actor) }
  /** `uncounted`: records in Sales that nobody gets credit for. Only HR is told. */
  return { ...withResults(card, sources, finals.get(card.id), reader, now), uncounted }
}

export async function listScorecards(periodId: string, actor: AccessTokenPayload, now = new Date()) {
  return scorecardRows(await everybody(actor), periodId, now)
}

export async function teamScorecards(periodId: string, actor: AccessTokenPayload, now = new Date()) {
  return scorecardRows(await ownTeam(actor), periodId, now)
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
