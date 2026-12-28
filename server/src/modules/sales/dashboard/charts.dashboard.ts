/** The numbers behind the charts on the Overview. Nothing is estimated: a deal with no price is counted, never added as zero. */

import prisma from "../../../config/prisma"
import type { SalesTrack } from "../../../generated/prisma/client"
import { officeDateOf } from "../../attendance/attendance.time"
import { dec, sum, toMoneyString, ZERO, type Money } from "../../payroll/payroll.money"
import type { SalesEndedQuarter, SalesMonthWon } from "../sales.types"
import { quarterOf } from "../targets/sales.quarters"
import { yearRange } from "../targets/target.service"
import { ownerFilter } from "./dashboard.subject"

/** Whole percent of a target. Null when there is no target: 0% of nothing is a claim nobody made. */
export const percentOfTarget = (won: Money, target: Money | null): number | null =>
  target !== null && target.greaterThan(0) ? Math.round(Number(won.dividedBy(target).times(100))) : null

/** Twelve months, each win in the month it was won in the office's own time. */
export function monthsWon(wins: { amount: Money | null; closedAt: Date | null; track: SalesTrack }[]): SalesMonthWon[] {
  return Array.from({ length: 12 }, (_, index) => {
    const here = wins.filter((win) => win.closedAt !== null && officeDateOf(win.closedAt).getUTCMonth() === index)
    const valueOf = (track: SalesTrack) =>
      toMoneyString(sum(here.map((win) => (win.track === track && win.amount !== null ? dec(win.amount) : ZERO))))
    return {
      month: index + 1,
      networking: valueOf("NETWORKING"),
      software: valueOf("SOFTWARE_DEVELOPMENT"),
      dealsWon: here.length,
      unpricedWonCount: here.filter((win) => win.amount === null).length,
    }
  })
}

/** Won, lost and cancelled in each quarter. Won comes from the caller, so it is the same count as everywhere else. */
export async function endedByQuarter(employeeIds: string[], calendarYear: number, dealsWon: number[]): Promise<SalesEndedQuarter[]> {
  const rows = await prisma.opportunity.findMany({
    where: { ...ownerFilter(employeeIds), status: { in: ["LOST", "CANCELLED"] }, closedAt: yearRange(calendarYear) },
    select: { status: true, closedAt: true },
  })
  const count = (status: string, quarter: number) =>
    rows.filter((row) => row.status === status && row.closedAt !== null && quarterOf(row.closedAt) === quarter).length
  return dealsWon.map((won, index) => ({
    quarter: index + 1, won, lost: count("LOST", index + 1), cancelled: count("CANCELLED", index + 1),
  }))
}
