/**
 * The app team and the network team (owner, 2026-12-31). This is the one place
 * that says what a team is and what its people share. The Funnel, Won Projects,
 * the KPI counts and the Hand-over all ask here.
 *
 * A person's team is `Employee.salesTeam`, picked by HR beside their Sales Hub
 * access. An Opportunity's team is its `track`. No team means both.
 */

import prisma from "../../config/prisma"
import type { Prisma, SalesTrack } from "../../generated/prisma/client"
import { ownedScopeFor } from "./sales.access"

export type SalesTeam = SalesTrack

/** Only a first guess, for somebody HR has not put in a team yet. */
const TEAM_OF_DEPARTMENT: Record<string, SalesTeam> = {
  "Software Development": "SOFTWARE_DEVELOPMENT",
  "Network & Security": "NETWORKING",
}

export const teamOfDepartment = (name: string): SalesTeam | null => TEAM_OF_DEPARTMENT[name] ?? null

export async function teamOf(employeeId: string, client: Prisma.TransactionClient | typeof prisma = prisma): Promise<SalesTeam | null> {
  const row = await client.employee.findUnique({ where: { id: employeeId }, select: { salesTeam: true } })
  return row?.salesTeam ?? null
}

/**
 * The Opportunities a person works: the ones they own, and their own team's
 * ones on every account they own or help with. An Opportunity of the other
 * team on a shared account is not theirs.
 */
export function teamWorkOf(employeeId: string, team: SalesTeam | null): Prisma.OpportunityWhereInput {
  return {
    OR: [{ ownerEmployeeId: employeeId }, { salesAccount: ownedScopeFor(employeeId), ...(team ? { track: team } : {}) }],
  }
}

/** The same rule for rows that are already read. */
export const isTeamWork = (team: SalesTeam | null, track: SalesTrack): boolean => team === null || team === track
