/**
 * Who shares a deal in the KPI counts (owner, 2026-12-31): everybody who works
 * the account and is in the deal's team. The rule itself is in sales.team.ts.
 */

import type { Prisma, SalesTrack } from "../../generated/prisma/client"
import type { SalesTeam } from "../sales/sales.team"
import type { Db } from "./kpi.sources"

export const PEOPLE_SELECT = {
  track: true,
  salesAccount: { select: { ownerEmployeeId: true, assignments: { select: { employeeId: true } } } },
} satisfies Prisma.OpportunitySelect

interface SharedDeal {
  track: SalesTrack
  salesAccount: { ownerEmployeeId: string; assignments: { employeeId: string }[] }
}

export const onAccountsOf = (employeeIds: string[]): Prisma.OpportunityWhereInput => ({
  salesAccount: {
    OR: [{ ownerEmployeeId: { in: employeeIds } }, { assignments: { some: { employeeId: { in: employeeIds } } } }],
  },
})

/** Only people with a team. Somebody with no team keeps their own deals and shares none. */
export async function teamsOf(employeeIds: string[], db: Db): Promise<Map<string, SalesTeam>> {
  const rows = await db.employee.findMany({
    where: { id: { in: employeeIds }, salesTeam: { not: null } },
    select: { id: true, salesTeam: true },
  })
  return new Map(rows.map((row) => [row.id, row.salesTeam!]))
}

/** The person whose deal it is, and their team mates on the account. Each once. */
export function sharersOf(deal: SharedDeal, ownerId: string | null, teams: Map<string, SalesTeam>): Set<string> {
  const { ownerEmployeeId, assignments } = deal.salesAccount
  const mates = [ownerEmployeeId, ...assignments.map((a) => a.employeeId)].filter((id) => teams.get(id) === deal.track)
  return new Set(ownerId ? [ownerId, ...mates] : mates)
}
