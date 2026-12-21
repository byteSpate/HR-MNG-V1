import type { Prisma } from "../../../generated/prisma/client"
import type { Money } from "../../payroll/payroll.money"
import { ownedScopeFor } from "../sales.access"

/**
 * Whose Funnel an Opportunity is in (owner, 2026-12-20). The Owner and the
 * collaborators of an account work its Opportunities together, so a quoted one
 * is in each of their Funnels, whoever the Opportunity Owner is.
 *
 * Membership only. A target, a Won and its credit still belong to one person,
 * the Opportunity Owner: see `funnel.quarter.ts`.
 */
export function funnelMembership(employeeId: string): Prisma.OpportunityWhereInput {
  return { OR: [{ ownerEmployeeId: employeeId }, { salesAccount: ownedScopeFor(employeeId) }] }
}

export interface FunnelShareGroup {
  salesAccountId: string
  /** The Opportunity Owner. */
  ownerEmployeeId: string
  count: number
  amount: Money | null
}

/**
 * The same membership for the team list, from figures the database has already
 * added up by account and Opportunity Owner. One read for everybody, never one
 * per person. A shared Opportunity counts on each person's row, so the rows
 * must not be added together.
 */
export function sharePerPerson(
  groups: FunnelShareGroup[],
  accounts: { id: string; ownerEmployeeId: string; assigneeIds: string[] }[]
): Map<string, { count: number; amount: Money | null }> {
  const peopleOn = new Map(accounts.map((a) => [a.id, [a.ownerEmployeeId, ...a.assigneeIds]]))
  const out = new Map<string, { count: number; amount: Money | null }>()
  for (const group of groups) {
    for (const person of new Set([group.ownerEmployeeId, ...(peopleOn.get(group.salesAccountId) ?? [])])) {
      const had = out.get(person) ?? { count: 0, amount: null }
      out.set(person, {
        count: had.count + group.count,
        amount: group.amount === null ? had.amount : had.amount === null ? group.amount : had.amount.plus(group.amount),
      })
    }
  }
  return out
}
