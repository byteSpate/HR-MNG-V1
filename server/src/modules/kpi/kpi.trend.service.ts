/** How a team's marks and counted KPIs moved, month by month, and what is missing. */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { formatDateOnly } from "../../utils/dates"
import { officeDateOf } from "../attendance/attendance.time"
import { measuredCards, type MeasuredCard } from "./kpi.list.service"
import { presentScore } from "./kpi.measure"
import { toMoneyString } from "../payroll/payroll.money"
import { KPI_METRICS } from "./kpi.metrics"
import { kpiMonths, type KpiMonth } from "./kpi.period"
import { atMonthEnd, measureCard, waitingIn } from "./kpi.snapshot"
import { evidenceOfMetric, moneyOf, type EvidenceItem } from "./kpi.sources"

/** Numbers of records are added up. Percentages are never averaged: the page divides the two totals. */
const totalsOf = (items: readonly EvidenceItem[], isMoney = false) => ({
  counted: items.filter((item) => item.counted).length,
  total: items.length,
  ...(isMoney ? { amount: toMoneyString(moneyOf(items)) } : {}),
})

function metricTotals(rows: readonly MeasuredCard[], months: readonly KpiMonth[]) {
  return KPI_METRICS.flatMap(({ key, title, kind, unit, addsMoney }) => {
    const withIt = rows.filter(({ card }) => card.lines.some((line) => line.metricKey === key))
    if (withIt.length === 0) return []
    const items = withIt.flatMap(({ sources }) => evidenceOfMetric(sources.evidence, key))
    return [{
      key, title, kind, unit,
      months: months.map((month) => totalsOf(items.filter((item) => item.on >= month.from && item.on <= month.to), addsMoney)),
      all: totalsOf(items.filter((item) => months.some((month) => item.on >= month.from && item.on <= month.to)), addsMoney),
    }]
  })
}

/** Marks at the end of the month. For the month we are in, the marks now. */
function marksAt({ card, sources, measured }: MeasuredCard, month: KpiMonth, today: string) {
  const { earned, measuredMarks } = presentScore(month.to < today ? measureCard(card, atMonthEnd(sources, month)) : measured)
  return { earned, measuredMarks }
}

export async function trend(scope: Prisma.KpiScorecardWhereInput, managerId: string | null, periodId: string, now = new Date()) {
  const period = await prisma.kpiPeriod.findUnique({ where: { id: periodId } })
  if (!period) throw new AppError(404, "We could not find this KPI period. Choose another one.")
  const today = formatDateOnly(officeDateOf(now))
  const months = kpiMonths(formatDateOnly(period.startsOn), formatDateOnly(period.endsOn)).filter((month) => month.from <= today)

  const [cards, people] = await Promise.all([
    measuredCards({ AND: [scope, { status: "ACTIVE" }] }, periodId, now),
    prisma.employee.findMany({
      where: { employmentStatus: { in: ["ACTIVE", "ON_LEAVE"] }, ...(managerId ? { reportingManagerId: managerId } : {}) },
      select: { id: true, fullName: true, employeeCode: true },
      orderBy: [{ fullName: "asc" }, { id: "asc" }],
    }),
  ])
  const withCard = new Set(cards.map(({ card }) => card.employeeId))
  const measured = cards.flatMap((row) => row.measured)
  return {
    months: months.map(({ month }) => month),
    people: cards.map((row) => ({
      scorecardId: row.card.id,
      employee: row.card.employee,
      marks: months.map((month) => marksAt(row, month, today)),
    })),
    metrics: metricTotals(cards, months),
    coverage: {
      people: people.length,
      without: people.filter((person) => !withCard.has(person.id)),
      kpis: measured.length,
      kpisWithoutResult: measured.filter((line) => line.state !== "COUNTED").length,
      waitingCount: waitingIn(measured),
    },
    readAt: now,
  }
}
