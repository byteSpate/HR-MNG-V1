import type { OpportunityStage, SalesTrack } from "../types"

/**
 * Hand copy of `server/src/modules/sales/sales.stages.ts`. Keep the two in
 * step by hand, as `types.ts` already is. The server is the one that decides
 * which stage fits which track — this copy only decides which to offer.
 */
export const NETWORKING_STAGES: OpportunityStage[] = [
  "ON_DECK", "DISCOVERY_QUALIFICATION", "SOLUTIONING", "DEMO_POC",
  "BID_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
]

export const SOFTWARE_STAGES: OpportunityStage[] = [
  "ON_DECK", "REQUIREMENT_GATHERING", "BRD_SRS", "DEMO_POC",
  "PROPOSAL_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
]

export const stagesFor = (track: SalesTrack): OpportunityStage[] =>
  track === "SOFTWARE_DEVELOPMENT" ? SOFTWARE_STAGES : NETWORKING_STAGES

export const TRACK_LABEL: Record<SalesTrack, string> = {
  NETWORKING: "Networking",
  SOFTWARE_DEVELOPMENT: "Software Development",
}

/** Every track, in the order the picker offers them. */
export const TRACKS: SalesTrack[] = ["NETWORKING", "SOFTWARE_DEVELOPMENT"]

/**
 * The stages that show a box for links to files kept outside the app (Google
 * Drive). The box never blocks a stage change: with no link it only says so.
 * Links are the same rows as the Documents tab, tagged with the stage they were
 * added at.
 */
export const STAGE_LINK_FIELDS: Partial<
  Record<OpportunityStage, { title: string; empty: string; namePlaceholder: string; kind?: "COSTING_BOQ" }>
> = {
  REQUIREMENT_GATHERING: {
    title: "Requirement document",
    empty: "No requirement document link added yet.",
    namePlaceholder: "Requirement v1",
  },
  SOLUTIONING: {
    title: "Design files",
    empty: "No design file link added yet.",
    namePlaceholder: "Design v1",
  },
  BRD_SRS: {
    title: "BRD and SRS files",
    empty: "No BRD or SRS link added yet.",
    namePlaceholder: "BRD v1",
  },
  DEMO_POC: {
    title: "Validation report",
    empty: "No validation report link added yet.",
    namePlaceholder: "Validation v1",
  },
  // Each link may belong to a quote, and only Sales Admins and Super Admins can
  // open them (owner, 2026-10-18).
  BID_SUBMISSION: {
    title: "Costing and BOQ link",
    empty: "No costing or BOQ link added yet.",
    namePlaceholder: "Costing v1",
    kind: "COSTING_BOQ",
  },
}

/**
 * The stages at which a quote has gone out (hand copy of the server's
 * `QUOTED_STAGES`). Reaching one the first time puts the Opportunity on the
 * Funnel. Technical Loss is not one: a deal can fail before any price is sent.
 */
export const QUOTED_STAGES: ReadonlySet<OpportunityStage> = new Set<OpportunityStage>([
  "BID_SUBMISSION", "PROPOSAL_SUBMISSION", "TECHNICAL_WIN",
])

/** Every stage ahead of the track's quote stage: the first four on both tracks. */
const beforeQuote = (stages: OpportunityStage[]) => stages.slice(0, stages.findIndex((stage) => QUOTED_STAGES.has(stage)))

/** A hand copy of the server's `BEFORE_QUOTE_STAGES`. The Before Quotation view uses it to name the stages. */
export const BEFORE_QUOTE_STAGES: Record<SalesTrack, OpportunityStage[]> = {
  NETWORKING: beforeQuote(NETWORKING_STAGES),
  SOFTWARE_DEVELOPMENT: beforeQuote(SOFTWARE_STAGES),
}

/**
 * What the stage change asks for (owner, 2026-10-13). REQUIRED: the first
 * move into a quote stage needs Quote 1, or "Move without a quote". Null:
 * nothing to ask. The server checks the same rule.
 */
/** What people call the team that works each track. */
export const TEAM_LABEL: Record<SalesTrack, string> = { SOFTWARE_DEVELOPMENT: "App team", NETWORKING: "Network team" }
export const teamText = (team: SalesTrack | null) => (team ? TEAM_LABEL[team] : "Both teams")

export function quoteAskFor(stage: OpportunityStage, opp: { offeredOn: string | null }): "REQUIRED" | null {
  return QUOTED_STAGES.has(stage) && !opp.offeredOn ? "REQUIRED" : null
}
