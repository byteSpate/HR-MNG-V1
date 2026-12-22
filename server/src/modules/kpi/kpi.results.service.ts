/**
 * Scorecards with their live results. Everything is counted when the page asks,
 * so a correction in Sales shows at once and nothing here can go stale.
 */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { employeeIdFor } from "../sales/sales.access"
import { isKpiAdmin, visibleScorecard } from "./kpi.access"
import { openEntriesByLine } from "./kpi.entry.service"
import { measure, presentDate, presentResult, presentScore, type CountableEntry, type MeasurableLine } from "./kpi.measure"
import { OPPORTUNITIES_WON } from "./kpi.metrics"
import type { KpiPeriodRange } from "./kpi.period"
import { presentPeriod, rangeOf } from "./kpi.period.service"
import { employeeSelect, full, presentLine, presentScorecard, totalMarks, type FullScorecard } from "./kpi.present"
import { countWinsWithMissingData, winsByEmployee, type WinResult } from "./kpi.source.won"

interface CardSources {
  wins: WinResult | undefined
  entries: Map<string, CountableEntry[]>
  now: Date
}

function measureLine(line: MeasurableLine & { id: string }, period: KpiPeriodRange, { wins, entries, now }: CardSources) {
  return measure(line, { started: period.start <= now, today: officeDateOf(now), wins, entries: entries.get(line.id) ?? [] })
}

interface Reader {
  ownEmployeeId: string | null
  isAdmin: boolean
}

function withResults(card: FullScorecard, sources: CardSources, uncountedWins: number | null, reader: Reader) {
  const measured = card.lines.map((line) => measureLine(line, rangeOf(card.period), sources))
  const isOwn = reader.ownEmployeeId === card.employeeId
  return {
    ...presentScorecard(card),
    lines: card.lines.map((line, i) => {
      const { checkpoints, ...rest } = presentLine(line)
      return {
        ...rest,
        checkpoints: checkpoints.map((point) => ({ ...point, result: presentDate(measured[i], point.id) })),
        result: presentResult(measured[i]),
      }
    }),
    score: presentScore(measured),
    /** For showing the right buttons. The server checks again on every action. */
    canAdd: isOwn && card.status === "ACTIVE",
    canDecide: reader.isAdmin && !isOwn,
    /** Won deals in the whole company with no winner or no date. Only HR is told. */
    uncountedWins,
    readAt: sources.now,
  }
}

const winsFor = async (employeeId: string, period: KpiPeriodRange) =>
  (await winsByEmployee({ employeeIds: [employeeId], period })).get(employeeId)

/** The caller's own started scorecards, newest period first. */
export async function myScorecards(actor: AccessTokenPayload, now = new Date()) {
  const own = await employeeIdFor(actor)
  if (!own) return []
  const cards = await prisma.kpiScorecard.findMany({
    where: { employeeId: own, status: "ACTIVE" },
    include: full,
    orderBy: { period: { startsOn: "desc" } },
  })
  const entries = await openEntriesByLine(cards.map((card) => card.id))
  const reader = { ownEmployeeId: own, isAdmin: isKpiAdmin(actor) }
  // One query per period of one person: a few a year, each on an index.
  return Promise.all(
    cards.map(async (card) => withResults(card, { wins: await winsFor(own, rangeOf(card.period)), entries, now }, null, reader))
  )
}

export async function scorecardResult(id: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(id, actor)
  const countsWins = card.lines.some((line) => line.metricKey === OPPORTUNITIES_WON)
  const [wins, entries, ownEmployeeId, uncounted] = await Promise.all([
    winsFor(card.employeeId, rangeOf(card.period)),
    openEntriesByLine([card.id]),
    employeeIdFor(actor),
    countsWins && isKpiAdmin(actor) ? countWinsWithMissingData() : null,
  ])
  return withResults(card, { wins, entries, now }, uncounted, { ownEmployeeId, isAdmin: isKpiAdmin(actor) })
}

/** Three queries: the scorecards, everybody's wins and everybody's results, however many people there are. */
async function rowsWithScores(where: Prisma.KpiScorecardWhereInput, periodId: string, now: Date) {
  const cards = await prisma.kpiScorecard.findMany({
    where: { ...where, periodId },
    include: { period: true, employee: employeeSelect, lines: { include: { checkpoints: true } } },
    orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
  })
  if (cards.length === 0) return []
  const period = rangeOf(cards[0].period)
  const active = cards.filter((card) => card.status === "ACTIVE")
  const [wins, entries] = await Promise.all([
    winsByEmployee({ employeeIds: active.map((card) => card.employeeId), period }),
    openEntriesByLine(active.map((card) => card.id)),
  ])
  return cards.map((card) => {
    const measured = card.lines.map((line) => measureLine(line, period, { wins: wins.get(card.employeeId), entries, now }))
    return {
      id: card.id,
      status: card.status,
      employee: card.employee,
      lineCount: card.lines.length,
      totalMarks: totalMarks(card.lines),
      score: card.status === "DRAFT" ? null : presentScore(measured),
      /** Results that HR has not checked yet. */
      waitingCount: measured.reduce((total, line) => total + line.waitingCount, 0),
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
