/**
 * The "Opportunities won" and "Value of deals won" KPIs, read from Sales. This file never writes.
 *
 * It uses the same rule as `winsFor` in Sales targets: the deal is Won now, the
 * credit belongs to the saved winner, and the day is `closedAt`. The current
 * owner and `updatedAt` can both change after a win, so neither is used.
 *
 * "Opportunities won" also counts for the winner's team mates on the account
 * (`shared`). The money does not: added up twice, it would be more than was sold.
 */

import prisma from "../../config/prisma"
import type { Prisma, SalesTrack } from "../../generated/prisma/client"
import type { KpiPeriodRange } from "./kpi.period"
import { onAccountsOf, PEOPLE_SELECT, sharersOf, teamsOf } from "./kpi.source.team"

export interface WinEvidence {
  opportunityId: string
  serial: string
  wonAt: Date
  /** The price in taka, or null when the deal has none. */
  amount: Prisma.Decimal | null
}

export interface WinResult {
  count: number
  evidence: WinEvidence[]
}

/** Every employee asked for is in the answer. A count of 0 means Sales was read and had none. */
export async function winsByEmployee(input: {
  employeeIds: string[]
  period: KpiPeriodRange
  track?: SalesTrack
  /** Also count a win for everybody of the same team on its account. */
  shared?: boolean
}, db: Prisma.TransactionClient | typeof prisma = prisma): Promise<Map<string, WinResult>> {
  const results = new Map<string, WinResult>(input.employeeIds.map((id) => [id, { count: 0, evidence: [] }]))
  if (results.size === 0) return results

  const ids = [...results.keys()]
  const rows = await db.opportunity.findMany({
    where: {
      status: "WON",
      // A win with no winner is nobody's, team mates included.
      wonByEmployeeId: input.shared ? { not: null } : { in: ids },
      ...(input.shared && { OR: [{ wonByEmployeeId: { in: ids } }, onAccountsOf(ids)] }),
      closedAt: { gte: input.period.start, lt: input.period.end },
      track: input.track,
    },
    select: { id: true, serial: true, wonByEmployeeId: true, closedAt: true, amount: true, ...PEOPLE_SELECT },
    orderBy: [{ closedAt: "asc" }, { serial: "asc" }],
  })

  const teams = input.shared ? await teamsOf(ids, db) : null
  for (const row of rows) {
    // The query already guarantees both values. This only tells TypeScript.
    if (!row.wonByEmployeeId || !row.closedAt) continue
    for (const employeeId of teams ? sharersOf(row, row.wonByEmployeeId, teams) : [row.wonByEmployeeId]) {
      const result = results.get(employeeId)
      if (!result) continue
      result.evidence.push({ opportunityId: row.id, serial: row.serial, wonAt: row.closedAt, amount: row.amount })
      result.count += 1
    }
  }
  return results
}

/**
 * Won deals that cannot be counted for anybody, because the winner or the win
 * date is missing. Company-wide: without them we cannot say whose or when.
 */
export function countWinsWithMissingData(): Promise<number> {
  return prisma.opportunity.count({
    where: { status: "WON", OR: [{ wonByEmployeeId: null }, { closedAt: null }] },
  })
}

/** This person's won deals with no price. They add 0 to the value, so HR is told. */
export function countWinsWithNoPrice(employeeId: string, period: KpiPeriodRange): Promise<number> {
  return prisma.opportunity.count({
    where: { status: "WON", wonByEmployeeId: employeeId, closedAt: { gte: period.start, lt: period.end }, amount: null },
  })
}
