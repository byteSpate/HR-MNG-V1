import type { OpportunityStage, SalesStage, SalesTrack } from "../types"
import { stagesFor } from "./stages"

/**
 * Hand copy of the sales stage lists in `server/src/modules/sales/sales.stages.ts`.
 * Keep the two in step by hand, as `stages.ts` already is. The sales stage and the
 * Technical Stage are separate (owner, 2026-12-20): neither limits the other.
 */
export const NETWORKING_SALES_STAGES: SalesStage[] = [
  "PENDING_INITIAL_MEETING", "AWARENESS", "RESEARCH_AND_INTERNAL_EDUCATION",
  "BUDGET_AND_TIMING_DETERMINATION", "PROJECT_FUNDED_AND_KICKED_OFF",
  "SOLUTION_SHARED_COMPETITIVE_POSITION", "SOLUTION_FRONT_RUNNER",
  "RECOMMENDATION_TO_FUND", "DECISION_TO_FUND", "PURCHASE_ORDER_RECEIVED",
]

export const SOFTWARE_SALES_STAGES: SalesStage[] = [
  "PENDING_INITIAL_MEETING", "NEED_UNDERSTOOD", "CUSTOMER_IS_COMPARING_OPTIONS",
  "BUDGET_AND_TIMING_KNOWN", "PROJECT_FUNDED_AND_SCOPE_AGREED",
  "WE_ARE_ONE_OF_THE_OPTIONS", "WE_ARE_THE_FAVOURITE",
  "RECOMMENDATION_TO_BUY", "DECISION_TO_BUY", "WORK_ORDER_RECEIVED",
]

export const salesStagesFor = (track: SalesTrack): SalesStage[] =>
  track === "SOFTWARE_DEVELOPMENT" ? SOFTWARE_SALES_STAGES : NETWORKING_SALES_STAGES

/**
 * The stage one tap moves to. It stops at the quote stage: Technical Win or
 * Technical Loss is a result, so the user picks it in Update stage.
 */
export function nextWorkStage(track: SalesTrack, work: OpportunityStage): OpportunityStage | null {
  const stages = stagesFor(track)
  const next = stages[stages.indexOf(work) + 1]
  return !next || next === "TECHNICAL_WIN" || next === "TECHNICAL_LOSS" ? null : next
}
