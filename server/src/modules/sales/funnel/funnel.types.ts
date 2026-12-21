/**
 * The shapes the funnel grid is made of (revision §27.6, §27.8, §27.10).
 *
 * The funnel is a *view over deals*, not a store of its own — nothing here is
 * a table. A row is assembled when it is read, which is what lets the grid
 * show a derived offer line and a slipped-date mark without either of them
 * ever being written down (§27.8, §27.15).
 */

import type { OpportunityStage, OpportunityStatus, SalesCommentKind, SalesStage } from "../../../generated/prisma/client"
import type { ForecastKey, ForecastTotals } from "../sales.forecast"

/** Who took a deal we lost, and with what (§27.4). */
export interface FunnelLostTo {
  partner: string | null
  amount: string | null
  product: string | null
}

/**
 * One remark on a deal. These are the deal's own `SalesComment` rows — the
 * funnel adds no remarks field of its own (§27.8).
 */
export interface FunnelRemark {
  id: string
  kind: SalesCommentKind
  body: string
  authorName: string
  createdAt: string
  /** Written during a Saturday review, and which one. */
  funnelMeetingId: string | null
}

/** One product line of a deal, for the row detail (§27.6). */
export interface FunnelLine {
  product: string
  brand: string | null
  model: string | null
  quantity: number | null
}

/** One line of the grid: one quoted deal, in the sheet's fifteen columns. */
export interface FunnelRow {
  /**
   * The sheet's S/N. Screen position, not an identity — it renumbers when the
   * list is filtered or sorted, exactly as the spreadsheet does (§27.6). The
   * durable handle is `opportunityId`.
   */
  serialNo: number

  opportunityId: string
  /** BS-OPP-00001. The real identity a person can quote back to you. */
  serial: string

  /** The Date column: when we quoted. */
  offeredOn: string | null

  salesAccountId: string
  accountName: string

  /**
   * The Opportunity's own name, headed "Opportunity name" in the grid. It was
   * headed "Project Name" on the team's sheet, but a Project is now its own
   * record (ADR 0005), and this field is `Opportunity.name`.
   */
  projectName: string

  useCase: string | null

  /** Summarised from the deal's lines: one shows its value, several show the
      first plus "+N more". The full list is in the row detail. */
  brand: string
  model: string
  quantity: string
  lineCount: number
  /** Every line, in order — what "+N more" points at. */
  lines: FunnelLine[]

  amount: string | null
  status: OpportunityStatus
  stage: OpportunityStage
  /** Where the customer is in buying, next to the Technical Stage. Null until set. */
  salesStage: SalesStage | null
  /** Its forecast group, or null once it is closed. */
  forecast: ForecastKey | null

  /** The raw date, for editing. */
  closingDate: string | null
  /** What the cell prints: "Oct 2026", or empty (§27.6). */
  closingDateLabel: string
  /**
   * The sheet's red closing date, derived rather than stored (§27.15). True
   * when the audit log shows the date has been pushed later.
   */
  closingDateSlipped: boolean
  /** What it was before it slipped, so the cell can say what changed. */
  previousClosingDate: string | null

  lostTo: FunnelLostTo
  nextStep: string | null

  /**
   * "We have offered <product> on <date>", composed here and **never
   * stored** (§27.8). Storing it would need an author, and inventing one
   * would be a fake record. Null when there is nothing true to say.
   */
  offerLine: string | null

  remarks: FunnelRemark[]

  // ── quotes and quarters (owner, 2026-10-13) ──

  /** The latest quote, or null when there is none ("Quote missing" on the Funnel). */
  latestQuote: { amount: string; quotedOn: string; reference: string | null } | null
  /** Every quote, newest first, for the row detail. */
  quotes: FunnelQuote[]
  quoteCount: number
  /** quoteCount - 1, never below 0. */
  quoteChanges: number
  quoteMissing: boolean
  /** "Q4 2026", from the expected closing date. Null with no date. */
  quarterLabel: string | null
  ownerName: string
  /** Office today minus the latest quote date (or the Funnel date with no quote). */
  daysSinceQuoted: number | null
  /** Closing date minus office today. Negative means overdue. Null with no date. */
  daysLeft: number | null
}

/** One quote, for the row detail. */
export interface FunnelQuote {
  id: string
  amount: string
  quotedOn: string
  reference: string | null
  note: string | null
  stage: OpportunityStage
}

/**
 * Two labelled figures, never one (§27.10).
 *
 * The sheet's own Grand Total quietly includes the lost rows, so a single
 * "Total" means different things to different readers.
 */
export interface FunnelTotals {
  /** Every deal in view. Null when none of them carries a price: zero would be
      a claim, and an unpriced view has made none. */
  quoted: string | null
  quotedCount: number
  /** The deals that are neither Lost nor Cancelled. Null on the same terms. */
  stillOpen: string | null
  stillOpenCount: number
  /** Rows carrying no amount at all. They are in neither figure, and saying
      how many is the difference between a total and a guess. */
  unpricedCount: number
}

/**
 * The strip above the grid (owner, 2026-10-13): one person's quarter against
 * their target. Every figure that is not known is null, never zero.
 */
export interface FunnelSummary {
  /** "Q4 2026". */
  quarterLabel: string
  /** Null when no target covers the quarter. */
  target: string | null
  won: string
  /** Target minus won. Null with no target. */
  gap: string | null
  /** Open quoted Opportunities closing in the quarter. Null when none is priced. */
  openQuoted: string | null
  /** openQuoted / gap, to one decimal, like "2.1". */
  coverage: string | null
  targetMet: boolean
  /** Open Funnel Opportunities with no quote yet, any quarter. */
  quoteMissingCount: number
}

export interface FunnelGrid {
  employeeId: string
  employeeName: string
  rows: FunnelRow[]
  /** True when the view holds more deals than `rows` shows. The totals still
      cover every deal in view, so the two can differ and the screen says so. */
  truncated: boolean
  totals: FunnelTotals
  /** The quarter strip for this person. It counts only the Opportunities they own. */
  summary: FunnelSummary
  /** Each forecast group over the whole view, whatever group is picked. */
  forecastTotals: ForecastTotals
}

// ── what the composer is fed ──

export interface FunnelLineInput {
  product: string
  oemBrand: string | null
  model: string | null
  quantity: number | null
  order: number
}

export interface FunnelDealInput {
  id: string
  serial: string
  salesAccountId: string
  accountName: string
  name: string
  useCase: string | null
  offeredOn: Date | null
  amount: unknown
  status: OpportunityStatus
  stage: OpportunityStage
  salesStage: SalesStage | null
  expectedCloseDate: Date | null
  lostToPartner: string | null
  lostToAmount: unknown
  lostToProduct: string | null
  nextStep: string | null
  lines: FunnelLineInput[]
  ownerName: string
  /** Newest first. */
  quotes: { id: string; amount: unknown; quotedOn: Date; reference: string | null; note: string | null; stage: OpportunityStage }[]
}

export interface FunnelCommentInput {
  id: string
  entityId: string
  kind: SalesCommentKind
  body: string
  authorName: string
  createdAt: Date
  funnelMeetingId: string | null
}

/**
 * One recorded change to a deal's `expectedCloseDate`, read from the audit
 * log. The funnel stores no flag for this (§27.15).
 */
export interface FunnelCloseChange {
  entityId: string
  from: Date | null
  to: Date | null
  changedAt: Date
}
