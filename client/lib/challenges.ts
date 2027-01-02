import type { SalesChallenge } from "@/lib/api/types"

/** One challenge belongs to one Opportunity at most. So offer only the free ones, and the one it already has. */
export function freeChallenges<T extends Pick<SalesChallenge, "id" | "solvedAt" | "opportunity" | "opportunityHidden">>(list: T[], keepId?: string | null): T[] {
  return list.filter((c) => c.id === keepId || (!c.solvedAt && !c.opportunity && !c.opportunityHidden))
}
