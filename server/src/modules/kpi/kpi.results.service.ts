/**
 * Scorecards with their live results. Everything is counted when the page asks,
 * so a correction in Sales shows at once and nothing here can go stale.
 */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { formatDateOnly } from "../../utils/dates"
import type { AccessTokenPayload } from "../auth/auth.types"
import { toMoneyString } from "../payroll/payroll.money"
import { employeeIdFor } from "../sales/sales.access"
import { assertCanSee, isKpiAdmin } from "./kpi.access"
import { attainmentPercent, countAttainment, scoreLines, type Attainment } from "./kpi.calc"
import { kpiPeriod, type KpiPeriodRange } from "./kpi.period"
import { presentPeriod } from "./kpi.period.service"
import { employeeSelect, full, NOT_FOUND, presentLine, presentScorecard, totalMarks, type FullLine, type FullScorecard } from "./kpi.present"
import { countWinsWithMissingData, winsByEmployee, type WinResult } from "./kpi.source.won"

const WON = "OPPORTUNITIES_WON"

/** COUNTED includes a real zero. The other two mean that there is no number to show. */
type ResultState = "COUNTED" | "NO_RESULT_YET" | "NOT_STARTED"

interface Measured {
  state: ResultState
  actual: number | null
  attainment: Attainment
}

type ScorableLine = Pick<FullLine, "marks" | "target" | "metricKey">

const rangeOf = (period: { startsOn: Date; endsOn: Date }): KpiPeriodRange =>
  kpiPeriod(formatDateOnly(period.startsOn), formatDateOnly(period.endsOn))

function measure(line: ScorableLine, wins: WinResult | undefined, started: boolean): Measured {
  if (!started) return { state: "NOT_STARTED", actual: null, attainment: null }
  if (line.metricKey === WON && wins && line.target) {
    return { state: "COUNTED", actual: wins.count, attainment: countAttainment({ actual: wins.count, target: line.target }) }
  }
  return { state: "NO_RESULT_YET", actual: null, attainment: null }
}

function presentScore(lines: ReadonlyArray<{ marks: Prisma.Decimal; attainment: Attainment }>) {
  const score = scoreLines(lines)
  return {
    earned: toMoneyString(score.earned),
    measuredMarks: toMoneyString(score.measuredMarks),
    totalMarks: toMoneyString(score.totalMarks),
    complete: score.complete,
  }
}

function presentResult(line: ScorableLine, measured: Measured) {
  const { state, actual, attainment } = measured
  const isNumber = attainment !== null && typeof attainment !== "string"
  return {
    state,
    actual: actual === null ? null : actual.toFixed(2),
    attainmentPercent: isNumber ? toMoneyString(attainmentPercent(attainment)) : null,
    earned: isNumber ? toMoneyString(scoreLines([{ marks: line.marks, attainment }]).earned) : null,
    evidenceCount: actual,
  }
}

function withResults(card: FullScorecard, wins: WinResult | undefined, uncountedWins: number | null, now: Date) {
  const started = rangeOf(card.period).start <= now
  const measured = card.lines.map((line) => measure(line, wins, started))
  return {
    ...presentScorecard(card),
    lines: card.lines.map((line, i) => ({ ...presentLine(line), result: presentResult(line, measured[i]) })),
    score: presentScore(card.lines.map((line, i) => ({ marks: line.marks, attainment: measured[i].attainment }))),
    /** Won deals in the whole company with no winner or no date. Only HR is told. */
    uncountedWins,
    readAt: now,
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
  // One query per period of one person: a few a year, each on an index.
  return Promise.all(cards.map(async (card) => withResults(card, await winsFor(own, rangeOf(card.period)), null, now)))
}

export async function scorecardResult(id: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await prisma.kpiScorecard.findUnique({
    where: { id },
    include: { ...full, employee: { select: { ...employeeSelect.select, reportingManagerId: true } } },
  })
  if (!card) throw new AppError(404, NOT_FOUND)
  assertCanSee(actor, await employeeIdFor(actor), card)
  const { reportingManagerId: _hidden, ...employee } = card.employee
  const countsWins = card.lines.some((line) => line.metricKey === WON)
  const [wins, uncounted] = await Promise.all([
    winsFor(card.employeeId, rangeOf(card.period)),
    countsWins && isKpiAdmin(actor) ? countWinsWithMissingData() : null,
  ])
  return withResults({ ...card, employee }, wins, uncounted, now)
}

/** One query for the scorecards and one for everybody's wins, however many people there are. */
async function rowsWithScores(where: Prisma.KpiScorecardWhereInput, periodId: string, now: Date) {
  const cards = await prisma.kpiScorecard.findMany({
    where: { ...where, periodId },
    include: { period: true, employee: employeeSelect, lines: { select: { marks: true, target: true, metricKey: true } } },
    orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
  })
  if (cards.length === 0) return []
  const period = rangeOf(cards[0].period)
  const wins = await winsByEmployee({
    employeeIds: cards.filter((card) => card.status === "ACTIVE").map((card) => card.employeeId),
    period,
  })
  return cards.map((card) => ({
    id: card.id,
    status: card.status,
    employee: card.employee,
    lineCount: card.lines.length,
    totalMarks: totalMarks(card.lines),
    score:
      card.status === "DRAFT"
        ? null
        : presentScore(
            card.lines.map((line) => ({
              marks: line.marks,
              attainment: measure(line, wins.get(card.employeeId), period.start <= now).attainment,
            }))
          ),
  }))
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
