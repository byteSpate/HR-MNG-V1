import type { OpportunityStage, SalesStage, SalesTrack } from "../../generated/prisma/client"

/**
 * Which stages belong to which track (spec 2026-09-28 §2.4, 2026-09-30). The
 * enum holds every value; this is the one place that says which a track may
 * use, so the validators and the funnel cannot disagree. Order is funnel
 * order. The client keeps a hand copy in client/lib/api/sales/stages.ts.
 */
export const NETWORKING_STAGES: readonly OpportunityStage[] = [
  "ON_DECK", "DISCOVERY_QUALIFICATION", "SOLUTIONING", "DEMO_POC",
  "BID_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
]

export const SOFTWARE_STAGES: readonly OpportunityStage[] = [
  "ON_DECK", "REQUIREMENT_GATHERING", "BRD_SRS", "DEMO_POC",
  "PROPOSAL_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
]

/** The Technical Stage names people read. The client keeps a hand copy. */
export const STAGE_LABEL: Record<OpportunityStage, string> = {
  ON_DECK: "On Deck",
  DISCOVERY_QUALIFICATION: "Discovery & Qualification",
  REQUIREMENT_GATHERING: "Requirement Gathering",
  SOLUTIONING: "Solutioning",
  BRD_SRS: "BRD & SRS",
  DEMO_POC: "Demo / POC",
  BID_SUBMISSION: "Bid & Submission",
  PROPOSAL_SUBMISSION: "Proposal Submission",
  TECHNICAL_WIN: "Technical Win",
  TECHNICAL_LOSS: "Technical Loss",
}

export function stagesFor(track: SalesTrack): readonly OpportunityStage[] {
  return track === "SOFTWARE_DEVELOPMENT" ? SOFTWARE_STAGES : NETWORKING_STAGES
}

/** Where a new Opportunity of this track starts, and where it goes back to when its track changes. */
export function firstStageFor(track: SalesTrack): OpportunityStage {
  return stagesFor(track)[0]
}

export function stageFitsTrack(stage: OpportunityStage, track: SalesTrack): boolean {
  return stagesFor(track).includes(stage)
}

export const WRONG_TRACK_STAGE: Record<SalesTrack, string> = {
  NETWORKING: "That stage is for Software Development Opportunities. Pick a Networking stage.",
  SOFTWARE_DEVELOPMENT: "That stage is for Networking Opportunities. Pick a Software Development stage.",
}

/**
 * The stages at which an offer has gone out, on either track. Reaching one the
 * first time stamps the offer date and puts the Opportunity in the funnel
 * (revision §27.2). Technical Win counts too, so a deal that skips straight to
 * it still joins the funnel. Technical Loss does not: a deal can fail
 * technically before any price is sent (owner, 2026-11-28).
 */
export const QUOTED_STAGES: ReadonlySet<string> = new Set([
  "BID_SUBMISSION", // Networking
  "PROPOSAL_SUBMISSION", // Software
  "TECHNICAL_WIN",
])

/** Every stage ahead of the track's quote stage: the first four on both tracks. */
const beforeQuote = (stages: readonly OpportunityStage[]) =>
  stages.slice(0, stages.findIndex((stage) => QUOTED_STAGES.has(stage)))

export const BEFORE_QUOTE_STAGES: Record<SalesTrack, readonly OpportunityStage[]> = {
  NETWORKING: beforeQuote(NETWORKING_STAGES),
  SOFTWARE_DEVELOPMENT: beforeQuote(SOFTWARE_STAGES),
}

/**
 * What the stage change asks for. REQUIRED: the first move into a quote stage
 * needs Quote 1 (or "Move without a quote" with a reason). Null: nothing to
 * ask. A later price change is added in the quotes box.
 */
export function quoteAskFor(
  stage: OpportunityStage,
  opp: { offeredOn: Date | string | null },
): "REQUIRED" | null {
  return QUOTED_STAGES.has(stage) && !opp.offeredOn ? "REQUIRED" : null
}

// ── Sales stages: where the customer is in buying (spec 2026-11-05) ──
//
// They sit next to the Technical Stages above and never replace them. The enum holds
// every value; these lists say which belong to which track. Networking names are
// management's. Software names are a proposal that management still checks.

export const NETWORKING_SALES_STAGES: readonly SalesStage[] = [
  "PENDING_INITIAL_MEETING", "AWARENESS", "RESEARCH_AND_INTERNAL_EDUCATION",
  "BUDGET_AND_TIMING_DETERMINATION", "PROJECT_FUNDED_AND_KICKED_OFF",
  "SOLUTION_SHARED_COMPETITIVE_POSITION", "SOLUTION_FRONT_RUNNER",
  "RECOMMENDATION_TO_FUND", "DECISION_TO_FUND", "PURCHASE_ORDER_RECEIVED",
]

export const SOFTWARE_SALES_STAGES: readonly SalesStage[] = [
  "PENDING_INITIAL_MEETING", "NEED_UNDERSTOOD", "CUSTOMER_IS_COMPARING_OPTIONS",
  "BUDGET_AND_TIMING_KNOWN", "PROJECT_FUNDED_AND_SCOPE_AGREED",
  "WE_ARE_ONE_OF_THE_OPTIONS", "WE_ARE_THE_FAVOURITE",
  "RECOMMENDATION_TO_BUY", "DECISION_TO_BUY", "WORK_ORDER_RECEIVED",
]

export function salesStagesFor(track: SalesTrack): readonly SalesStage[] {
  return track === "SOFTWARE_DEVELOPMENT" ? SOFTWARE_SALES_STAGES : NETWORKING_SALES_STAGES
}

export function salesStageFitsTrack(stage: SalesStage, track: SalesTrack): boolean {
  return salesStagesFor(track).includes(stage)
}

/** Stage 10 of the track. An Opportunity that is Won gets it. */
export function lastSalesStageFor(track: SalesTrack): SalesStage {
  const list = salesStagesFor(track)
  return list[list.length - 1]
}

export const WRONG_TRACK_SALES_STAGE: Record<SalesTrack, string> = {
  NETWORKING: "That sales stage is for Software Development Opportunities. Pick a Networking sales stage.",
  SOFTWARE_DEVELOPMENT: "That sales stage is for Networking Opportunities. Pick a Software Development sales stage.",
}

export const PAIR_REFUSAL =
  "These two stages do not fit together. Pick a sales stage that fits this Technical Stage, or save with a reason."

/**
 * Which sales stages each Technical Stage allows, as the first and last
 * position (1 to 10) in the track's sales list. A stage both tracks use has one
 * range for both. A guess made for management to check (spec 2026-11-05). The
 * client keeps a hand copy in `client/lib/api/sales/sales-stages.ts`.
 */
const SALES_RANGE: Record<OpportunityStage, readonly [number, number]> = {
  ON_DECK: [1, 4],
  DISCOVERY_QUALIFICATION: [2, 5],
  REQUIREMENT_GATHERING: [2, 4],
  SOLUTIONING: [2, 7],
  BRD_SRS: [2, 7],
  DEMO_POC: [2, 7],
  BID_SUBMISSION: [5, 9],
  PROPOSAL_SUBMISSION: [2, 9],
  TECHNICAL_WIN: [5, 10],
  TECHNICAL_LOSS: [1, 9],
}

export function salesStageFitsWork(track: SalesTrack, work: OpportunityStage, sales: SalesStage): boolean {
  const position = salesStagesFor(track).indexOf(sales) + 1
  if (position === 0) return false
  const [min, max] = SALES_RANGE[work]
  return position >= min && position <= max
}
