import type { SalesTrack } from "../../../generated/prisma/client"
import type { Money } from "../../payroll/payroll.money"
import { isTeamWork, type SalesTeam } from "../sales.team"

export interface FunnelShareGroup {
  salesAccountId: string
  /** The Opportunity Owner. */
  ownerEmployeeId: string
  track: SalesTrack
  count: number
  amount: Money | null
}

/**
 * Whose Funnel an Opportunity is in (`teamWorkOf` in sales.team.ts), for the team list, from figures the database has already
 * added up by account and Opportunity Owner. One read for everybody, never one
 * per person. A shared Opportunity counts on each person's row, so the rows
 * must not be added together.
 */
export function sharePerPerson(
  groups: FunnelShareGroup[],
  accounts: { id: string; ownerEmployeeId: string; assigneeIds: string[] }[],
  teams: ReadonlyMap<string, SalesTeam | null>
): Map<string, { count: number; amount: Money | null }> {
  const peopleOn = new Map(accounts.map((a) => [a.id, [a.ownerEmployeeId, ...a.assigneeIds]]))
  const out = new Map<string, { count: number; amount: Money | null }>()
  for (const group of groups) {
    const helpers = (peopleOn.get(group.salesAccountId) ?? []).filter((id) => isTeamWork(teams.get(id) ?? null, group.track))
    for (const person of new Set([group.ownerEmployeeId, ...helpers])) {
      const had = out.get(person) ?? { count: 0, amount: null }
      out.set(person, {
        count: had.count + group.count,
        amount: group.amount === null ? had.amount : had.amount === null ? group.amount : had.amount.plus(group.amount),
      })
    }
  }
  return out
}
