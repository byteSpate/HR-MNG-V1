import type {
  OpportunityStage,
  OpportunityStatus,
  SalesStage,
  SalesCommentKind,
  SalesTrack,
  SalesAccountStatus,
  SalesChannel,
  SalesContactStatus,
} from "../../generated/prisma/client"
import type { DashboardStat, Tone as DashboardTone } from "../dashboard/dashboard.types"
import type { ForecastKey } from "./sales.forecast"
import type { ForecastTotals } from "./sales.forecast"
import type { SalesTargetQuarter } from "./targets/target.service"
import type { MinutesKind, SectionContent } from "./minutes/minutes.content"

export interface OpportunityLineSummary {
  deliveredOn: string | null
  deliveredByName: string | null
  warrantyEndsOn: string | null
  id: string
  opportunityId: string
  product: string
  oemBrand: string | null
  model: string | null
  /** The maker's part number (SKU). Networking products only. */
  partNo: string | null
  quantity: number | null
  unitValue: string | null
  lineValue: string | null
  /** The profit as a percentage of `lineValue`, "-100.00" to "100.00". Null is "no margin yet". */
  marginPercent: string | null
  /** `lineValue` times `marginPercent`, worked out when read. Null when either is missing — never "0.00". */
  marginAmount: string | null
  /** "Description" on screen ("What it covers" was its old name on a Module). */
  description: string | null
  order: number
  /** Who we will buy this product from. Optional while the deal is open,
   *  required on every line before it can be marked Won. */
  supplier: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

/** One price we sent the customer (owner, 2026-10-13). */
export interface OpportunityQuoteView {
  id: string
  amount: string
  /** YYYY-MM-DD. */
  quotedOn: string
  reference: string | null
  note: string | null
  /** The stage the Opportunity was at when this quote was given. */
  stage: OpportunityStage
}

export interface OpportunitySummary {
  id: string
  serial: string
  salesAccountId: string
  salesAccountName: string
  name: string
  track: SalesTrack
  amount: string | null
  currency: string
  /** The deal's margin: its products' margins added up. Null when no product carries one — never "0.00". */
  marginAmount: string | null
  /** Products whose margin cannot be worked out: no Total price, or no percentage. */
  unmarginedLineCount: number
  expectedCloseDate: string | null
  /** The day the quote is planned to go out, YYYY-MM-DD. Shown in Before Quotation. */
  expectedQuoteOn: string | null
  offeredOn: string | null
  oemAccountManager: string | null
  saleType: "PRODUCT" | "PROJECT" | null
  status: OpportunityStatus
  statusReason: string | null
  closedAt: string | null
  stage: OpportunityStage
  stageChangedAt: string
  /** Where the customer is in buying. Null until somebody sets it (spec 2026-11-05). */
  salesStage: SalesStage | null
  /** Its forecast group, read from the sales stage. Null once it is closed. */
  forecast: ForecastKey | null
  nextStep: string | null
  nextStepDueOn: string | null
  /** What the customer needs, and the account's challenge behind it. */
  need: { text: string; challengeId: string | null } | null
  /** The task that is the next step, and who does it. */
  nextStepTask: { id: string; personName: string } | null
  /** Whether the requirement includes software (§26.9). Null until answered. */
  softwareNeeded: boolean | null
  ownerEmployeeId: string
  ownerName: string
  wonByEmployeeId: string | null
  lastActivityAt: string
  createdAt: string
  updatedAt: string
  lines: OpportunityLineSummary[]
  /** Every price we sent, newest first (owner, 2026-10-13). Once there is one, `amount` is the first one's amount. */
  quotes: OpportunityQuoteView[]
  lineTotal: string
  unpricedLineCount: number
  amountDiffersFromLines: boolean
  /** The Project started from this Won Opportunity (ADR 0005), at most one. */
  project: { id: string; serial: string; name: string; status: ProjectStatusValue } | null
  /** The Hand-over link (spec §2.5). Exactly one of the two is set. */
  handedOverFrom: { id: string; serial: string; name: string } | null
  handedOverTo: { id: string; serial: string; name: string } | null
  /** Whether this viewer may change the deal. The directory is shared, so
      seeing one and being able to work it are different questions. */
  canManage: boolean
  /** May the viewer edit or delete the latest quote: the same people as `canManage`. */
  canEditQuotes: boolean
}

export interface SalesCommentSummary {
  id: string
  entity: "SALES_ACCOUNT" | "OPPORTUNITY"
  entityId: string
  kind: SalesCommentKind
  body: string
  authorUserId: string
  authorEmployeeId: string | null
  authorName: string
  createdAt: string
  updatedAt: string
}

export interface SalesCommentPage {
  items: SalesCommentSummary[]
  truncated: boolean
  limit: number
}

export interface SalesAccountSummary {
  id: string
  name: string
  industry: string | null
  website: string | null
  address: string | null
  status: SalesAccountStatus
  /**
   * Why the account is Inactive or Do Not Contact. The service requires one
   * whenever the status leaves ACTIVE and clears it on the way back, so a
   * status badge is never rendered without the sentence explaining it.
   */
  statusReason: string | null
  /** A signed link to the visiting card picture, or null when there is none. */
  visitingCardUrl: string | null
  ownerEmployeeId: string
  ownerName: string
  /** A signed picture link, or null to show initials. Same for each assignee. */
  ownerAvatarUrl: string | null
  assigneeCount: number
  /** Named, not just counted — "All Accounts" shows who, not just how many. */
  assignees: { id: string; fullName: string; avatarUrl: string | null }[]
  /**
   * Owner, assignee, or admin — computed per viewer, not stored. Lets the
   * client hide write controls on an account it can only read, without
   * duplicating requireAccountAccess's rule client-side.
   */
  canManage: boolean
  /**
   * Whether the *owner* can still work this account — a granted sales role,
   * employment that has not ended, and a login that still works.
   *
   * Eligibility is checked when an account is created, but ownership outlives
   * that moment: revoking hub access or recording an exit leaves the account
   * still naming them. Neither operation is blocked — HR's workflow is not
   * the hub's to gate — so this surfaces the resulting state instead, and a
   * Sales Admin can find the accounts that need a new owner.
   */
  ownerActive: boolean
  /**
   * Narrower than `canManage`, and not merely a nicety: `SalesCommunication`
   * has a required `employeeId`, so logging a call is impossible for an
   * account with no Employee row behind it — Super Admin and HR Admin are
   * seeded exactly that way. They pass every permission check and then take
   * a 400 from `logCommunication`, so a "Log a call" button offered to them
   * is a control that cannot do anything.
   */
  canLogActivity: boolean
  /**
   * Whether this caller may give the Sales Account to someone else: the
   * Owner, or a Sales Admin. A collaborator may edit it but not do this.
   */
  canChangeOwner: boolean
  /** The person looking is the Owner. False for a collaborator and for an admin who is neither. */
  viewerIsOwner: boolean
  createdAt: string
}

export interface SalesContactSummary {
  id: string
  salesAccountId: string
  name: string
  designation: string | null
  phone: string | null
  /** More numbers for the same person. Empty when there are none. */
  otherPhones: string[]
  email: string | null
  isPrimary: boolean
  isChampion: boolean
  isEconomicBuyer: boolean
  status: SalesContactStatus
  /** ISO, or null when nobody has reached this person yet. */
  verifiedAt: string | null
  note: string | null
  createdAt: string
}

export interface SalesCommunicationSummary {
  id: string
  salesAccountId: string
  contactId: string | null
  channel: SalesChannel
  occurredAt: string
  summary: string
  detail: string | null
  /** Frozen at writing. Who made the call, not whoever owns the account now. */
  employeeId: string
  createdAt: string
}

/**
 * One audit row from the account's own trail, or one of its contacts' —
 * the field-by-field record, distinct from the Timeline's "what happened".
 * `before`/`after` are only ever the changed fields, per `writeAudit`'s own
 * contract, never a full snapshot.
 */
/**
 * One changed field, already rendered for reading: the label is a phrase
 * rather than a column name, and any id has been resolved to a person's name.
 */
export interface HistoryChange {
  /** The raw column, kept so the client can key a list without using the label. */
  field: string
  label: string
  /** Null when the field was set for the first time — show one value, not an arrow. */
  before: string | null
  after: string
}

export interface AccountHistoryEntry {
  id: string
  entity: "SALES_ACCOUNT" | "SALES_CONTACT"
  entityId: string
  action: string
  changedAt: string
  /** Resolved to a name. Null when nothing recorded who did it. */
  changedByName: string | null
  changes: HistoryChange[]
  note: string | null
}

/**
 * One page of an account's history.
 *
 * Wrapped rather than a bare array so a truncated read can say so. Silently
 * returning the newest hundred of five hundred rows would look identical to
 * an account with a hundred rows, and the panel would have no way to tell the
 * reader that there is more.
 */
export interface AccountHistory {
  items: AccountHistoryEntry[]
  /** More rows exist beyond `limit`. Paging is Phase 2. */
  truncated: boolean
  limit: number
}

export interface OpportunityHistoryEntry extends Omit<AccountHistoryEntry, "entity"> {
  entity: "OPPORTUNITY" | "OPPORTUNITY_LINE"
}

export interface OpportunityHistory {
  items: OpportunityHistoryEntry[]
  truncated: boolean
  limit: number
}

/**
 * One line of an account's story, from either of the two tables that hold it.
 *
 * Rendered rather than raw: the channel is already a label and the author is
 * already a name, so the panel does not need a second round trip to turn
 * WHATSAPP and a uuid into something a person can read.
 */
export interface TimelineItem {
  /** Prefixed by kind, because a communication and an event can share an id. */
  id: string
  kind: "communication" | "event" | "comment" | "meeting" | "task"
  at: string
  title: string
  meta: string | null
  by: string | null
  /** The long-form note on a communication. Null for an event — those have
      no free-text body of their own. */
  detail: string | null
}

// ── MEETINGS (phase 3) ─────────────────────────────────────────────────────

export interface SalesMeetingAttendeeSummary {
  id: string
  side: "OURS" | "THEIRS"
  employeeId: string | null
  contactId: string | null
  /** From the employee or contact record when there is one, else as typed. */
  name: string
  designation: string | null
}

export interface SalesMeetingSummary {
  id: string
  salesAccountId: string
  salesAccountName: string
  opportunityId: string | null
  opportunitySerial: string | null
  opportunityName: string | null
  title: string
  mode: "CUSTOMER_SITE" | "OUR_OFFICE" | "ONLINE"
  scheduledAt: string
  endsAt: string | null
  location: string | null
  notes: string | null
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED"
  cancelReason: string | null
  outcome: string | null
  completedAt: string | null
  attendees: SalesMeetingAttendeeSummary[]
  /**
   * The meeting's minutes, once started (phase 4). Shown to everyone who can
   * see the meeting: that they exist is not what they say (§25.27).
   */
  minutes: { id: string; status: SalesMinutesStatus; lastSentAt: string | null } | null
  /** Whether the viewer works the account, and so may change the meeting. */
  canManage: boolean
}

// ── MEETING MINUTES (phase 4) ──────────────────────────────────────────────

export type SalesMinutesStatus = "DRAFT" | "SENT" | "EDITED_AFTER_SENDING"

/** One minutes document, for the people who work the account. */
export interface SalesMinutesDetail {
  id: string
  meetingId: string
  status: SalesMinutesStatus
  lastSentAt: string | null
  purpose: string | null
  meetingWithNote: string | null
  /** The requirement question's answer; null until answered. */
  requirementFound: boolean | null
  /** The meeting has no deal, so the question is asked (§25.6). */
  asksRequirement: boolean
  /** Sent at least once, so the answer can no longer change. */
  requirementLocked: boolean
  /** "Meeting Minutes – APS Group". */
  title: string
  /** The meeting's title. */
  subtitle: string
  /** The header's labelled lines, exactly as the PDF prints them. */
  header: { label: string; value: string }[]
  fileName: string
  companyName: string
  meeting: {
    id: string
    title: string
    scheduledAt: string
    endsAt: string | null
    status: "SCHEDULED" | "COMPLETED" | "CANCELLED"
    salesAccountId: string
    salesAccountName: string
    opportunityId: string | null
    opportunitySerial: string | null
    opportunityName: string | null
  }
  attendees: { side: "OURS" | "THEIRS"; name: string; designation: string | null }[]
  sections: { heading: string; kind: MinutesKind; content: SectionContent }[]
  preparers: { employeeId: string; name: string; title: string | null; titleExtra: string | null }[]
  /** Every copy downloaded for sending, newest first. Each is kept exactly as it went out. */
  sends: { id: string; sentAt: string; sentByName: string | null; sentTo: string | null; fileName: string }[]
  /** One line per save and per send (§25.35), newest first. */
  history: { id: string; at: string; byName: string | null; text: string }[]
  /** Deals made from this meeting (Opportunity.meetingId). */
  originatedDeals: { id: string; serial: string; name: string }[]
  /** Only before the first send (§25.9). */
  canDelete: boolean
}

/** One row of the Meeting Minutes page (§25.28). */
export interface SalesMinutesListItem {
  id: string
  meetingId: string
  meetingTitle: string
  scheduledAt: string
  salesAccountId: string
  salesAccountName: string
  preparedBy: string[]
  status: SalesMinutesStatus
  lastSentAt: string | null
}

// ── TASKS (phase 3) ────────────────────────────────────────────────────────

/** What kind of work a task records (owner, 2026-11-02). Same order as the Prisma enum. */
export type SalesTaskType =
  | "VISIT_FOLLOW_UP"
  | "QUOTATION_SENT"
  | "REQUIREMENT_SENT"
  | "CALL_OR_EMAIL"
  | "LEARNING"
  | "INTERNAL_WORK"
  | "OTHER"

export interface SalesTaskSummary {
  milestoneId: string | null
  /** The module (the Opportunity's line) a Project Task builds. */
  moduleId: string | null
  id: string
  origin: "SELF" | "FUNNEL_MEETING" | "PROJECT" | "TAKE_OUT"
  type: SalesTaskType
  /** Who gave it, for a take-out or a meeting action item. Null for a task a person made for themselves. */
  givenByName: string | null
  /** The day it was given, YYYY-MM-DD in office time. Null when givenByName is null. */
  givenOn: string | null
  /** Always set in phase 3; nullable because a phase 5 project task may have no account. */
  salesAccountId: string | null
  salesAccountName: string | null
  opportunityId: string | null
  opportunitySerial: string | null
  opportunityName: string | null
  meetingId: string | null
  meetingTitle: string | null
  title: string
  detail: string | null
  /** YYYY-MM-DD. */
  dueOn: string
  priority: "LOW" | "NORMAL" | "HIGH"
  assignedToEmployeeId: string
  assignedToName: string
  status: "PENDING" | "DONE" | "CANCELLED"
  outcome: string | null
  cancelReason: string | null
  completedAt: string | null
  /** The office day it was done, YYYY-MM-DD. Null when it is not done. */
  doneOn: string | null
  /** Pending and due before today in office time. Worked out when read, never stored. */
  overdue: boolean
  /** Only the owner changes a task, a Sales Admin included. */
  canManage: boolean
  canDelete: boolean
  /** Why it cannot be deleted, for its own person. Null when it can, or when it is not theirs. */
  whyNotDelete: string | null
  /** True when this is the next step of its Opportunity. */
  isNextStep: boolean
  createdAt: string
}

/**
 * One person's take-outs for the Saturday review (owner, 2026-11-02): the open
 * ones, and the ones done in the week under review.
 */
export interface PersonWeek {
  /** The Sunday the week starts on, YYYY-MM-DD. */
  weekStart: string
  employee: { id: string; fullName: string }
  takeOuts: { open: SalesTaskSummary[]; doneThisWeek: SalesTaskSummary[] }
}

/** One stage an Opportunity reached. A day nobody knows is null, never guessed. */
export interface StageDateRow {
  id: string | null
  stage: string
  /** YYYY-MM-DD. */
  reachedOn: string | null
  isCurrent: boolean
}
/** The dated path of both stages, oldest first (owner, 2026-12-20). */
export interface StageDates {
  technical: StageDateRow[]
  sales: StageDateRow[]
  canEdit: boolean
}

/** A set of Opportunities added up. `value` is null when none has a price. */
export interface OpportunityGroup {
  count: number
  value: string | null
  unpricedCount: number
}

/** The numbers around the All Opportunities list (owner, 2026-12-31). */
export interface OpportunityListSummary {
  ongoing: OpportunityGroup
  won: OpportunityGroup
  /** Lost and Cancelled together. */
  closedOther: OpportunityGroup
  attention: { late: number; stuck: number; closePassed: number; stuckDays: number }
  /** Everything the filters admit, not only the rows loaded so far. */
  shown: OpportunityGroup
  forecast: Record<"PIPELINE" | "BEST_CASE" | "COMMIT" | "NOT_SET", OpportunityGroup>
}

/** The counters above the Before Quotation grid (owner, 2026-11-02). */
export interface BeforeQuotationSummary {
  total: number
  /** An expected quote date in the next 14 days. */
  quoteDueSoon: number
  noNextStep: number
  /** No activity for 30 days. */
  quiet: number
  /** In one stage for 21 days. */
  stuck: number
}

export interface SalesTaskStatusResult extends SalesTaskSummary {
  /** After Done, the date to offer for the next follow-up: today plus 15 days. Null otherwise. */
  nextFollowUpOn: string | null
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────
// DashboardStat and Tone are imported rather than redeclared: the sales hub
// renders through the same record kit as every role dashboard, so a second
// definition here would be a second answer to what a stat looks like.

/**
 * One Band 2 row: something that needs doing, with the count and the link to
 * the filtered list behind it.
 */
export interface SalesActionRow {
  key: string
  label: string
  count: number
  /** The sentence under the count. Never a bare number repeated. */
  detail: string
  tone: DashboardTone
  /** Role-agnostic, as every sales href is. The client prefixes /sales. */
  href: string
}

/** One person in the admin roll-up. Every row names who it is about. */
export interface SalesTeamRow {
  employeeId: string
  employeeName: string
  /** This quarter's target in taka, carry included. Null means none set — never "0.00". */
  target: string | null
  /** Value of the deals this person won this quarter. */
  valueWon: string
  dealsWon: number
  ongoing: number
  /** The whole year: the target as it was set, and what was won against it. */
  yearlyTarget: string | null
  yearWon: string
  /** Null with no target. Never 0. */
  yearPercent: number | null
  yearDealsWon: number
  yearUnpricedWon: number
  /** This person's open Opportunities, by how sure they are. */
  forecast: ForecastTotals
}

/** One month of won deal value, split by team. */
export interface SalesMonthWon {
  /** 1 to 12. */
  month: number
  networking: string
  software: string
  dealsWon: number
  unpricedWonCount: number
}

export interface SalesEndedQuarter {
  quarter: number
  won: number
  lost: number
  cancelled: number
}

/** Everything the charts on the Overview draw. */
export interface SalesCharts {
  year: { target: string | null; won: string; percent: number | null; dealsWon: number; unpricedWonCount: number }
  quarters: SalesTargetQuarter[]
  months: SalesMonthWon[]
  forecast: ForecastTotals
  ended: SalesEndedQuarter[]
  /** Only for the whole team. The best result first. */
  people?: { employeeId: string; employeeName: string; target: string | null; won: string; percent: number | null }[]
}

/** The first records behind one line of "What needs doing". */
export interface SalesWorkList {
  total: number
  rows: {
    id: string
    title: string
    account: string | null
    /** Only for an Opportunity. Null is "no price yet". */
    amount?: string | null
    on: string | null
    who: string | null
    /** Role-agnostic, as every sales href is. */
    href: string
  }[]
}

export interface SalesWorkloadRow {
  employeeId: string
  employeeName: string
  closing: number
  tasks: number
  quiet: number
  stuck: number
  unverified: number
}

export interface SalesDashboardPayload {
  scope: "me" | "employee" | "all"
  employeeId: string | null
  employeeName: string
  calendarYear: number
  quarter: number
  /** Band 1. Presentation-ready, tone chosen here and not in the client. */
  stats: DashboardStat[]
  /** The Q1 to Q4 table. A quarter with no target carries null, never zero. */
  quarters: SalesTargetQuarter[]
  /** Band 2, only the rows that have a table behind them. */
  actions: SalesActionRow[]
  /** Present only for the admin roll-up. */
  team?: SalesTeamRow[]
  /** The next four are sent only when a page asks for its own part. */
  charts?: SalesCharts
  /** `isYou`: nobody but an admin may set their own target. */
  targets?: { employeeId: string; employeeName: string; yearlyTarget: string | null; isYou: boolean }[]
  margin?: DashboardStat[]
  totals?: { opportunities: number; accountsWorkedOn: number }
  /** Keyed by href, counted once, so a card and its nav badge cannot drift. */
  badges: Record<string, number>
  /**
   * What this page cannot show yet, so it can say so in words. An empty
   * "Tasks due" row would read as "no tasks", which is a number nobody
   * measured.
   */
  notBuilt: string[]
}

/** What every part of the dashboard says about itself, plus the part that was asked for. */
type DashboardHead = "scope" | "employeeId" | "employeeName" | "calendarYear" | "quarter"
export type SalesDashboardPart = Pick<SalesDashboardPayload, DashboardHead> & Partial<Omit<SalesDashboardPayload, DashboardHead>>

export interface SalesPerson {
  employeeId: string
  employeeName: string
}

/**
 * A link to a file kept outside the app, with the Stage it belongs to
 * (spec 2026-09-28 §1.5). Every version stays: nothing is overwritten.
 */
export interface DocumentLinkSummary {
  id: string
  opportunityId: string
  name: string
  /** Null for a file, which opens through its own request, and when `locked`:
   *  a Costing and BOQ link seen by someone who is not an admin. */
  url: string | null
  /** Set when this is a file in our store, not a link. */
  file: { name: string; format: string; bytes: number } | null
  docType: "PROPOSAL" | "SRS" | "DESIGN" | "CONTRACT" | "MEETING_NOTES" | "TEST_REPORT" | "USER_GUIDE" | "OTHER"
  /** A label for the team only: the client has no sign-in. */
  sharing: "INTERNAL" | "CLIENT"
  /** The same for every version of one document. */
  familyId: string
  version: number
  stage: string
  kind: "GENERAL" | "COSTING_BOQ"
  quoteId: string | null
  locked: boolean
  createdBy: string
  createdByName: string | null
  createdAt: string
  canRemove: boolean
}

/** A saved set of modules. Names and what each covers, never a price. */
export interface ModuleTemplateSummary {
  id: string
  name: string
  modules: Array<{ name: string; description: string | null }>
  /** Its maker, or a Sales Admin. */
  canManage: boolean
}

/** A Project's own status. Separate from its Opportunity's: the delivery work
 *  moves on after the sale is Won (spec 2026-09-28 §1.7). */
export type ProjectStatusValue = "NOT_STARTED" | "IN_PROGRESS" | "BLOCKED" | "ON_HOLD" | "COMPLETED" | "CANCELLED"

export interface ProjectTeamMemberSummary {
  employeeId: string
  fullName: string
  responsibility: string | null
  /** False once they stop being the account's Owner or a collaborator. */
  onAccount: boolean
}

export interface ProjectMilestoneSummary {
  id: string
  title: string
  dueOn: string | null
  doneAt: string | null
  order: number
  /** The module this milestone delivers, or null. */
  moduleId: string | null
}

export interface ProjectLineSummary {
  id: string
  product: string
  oemBrand: string | null
  model: string | null
  partNo: string | null
  quantity: number | null
  supplierName: string | null
  lineValue: string | null
  marginPercent: string | null
  /** "Description" on screen, for products and Modules alike. */
  description: string | null
  /** Worked out from the tasks linked to this module. Null when it has none. */
  taskProgress: { done: number; total: number; percent: number } | null
  done: { at: string; byName: string | null } | null
}

export interface ProjectSummary {
  goLiveOn: string | null
  supportEndsOn: string | null
  changes: { waiting: number; agreedCost: string | null; agreedDays: number }
  id: string
  serial: string
  name: string
  opportunity: { id: string; serial: string; name: string; track: string }
  salesAccount: { id: string; name: string }
  manager: { employeeId: string; fullName: string; onAccount: boolean }
  team: ProjectTeamMemberSummary[]
  startOn: string | null
  dueOn: string | null
  /** Optional, for projects that are subscription only. */
  nextRenewalOn: string | null
  priority: "LOW" | "NORMAL" | "HIGH"
  budget: string | null
  value: string | null
  plannedCost: string | null
  /** Finance and Super Admin only; null for everyone else, and `canSeeCost` says which. */
  spentSoFar: string | null
  canSeeCost: boolean
  status: ProjectStatusValue
  statusReason: string | null
  completedAt: string | null
  milestones: ProjectMilestoneSummary[]
  /** How far along the work is (spec §2.3). Null, never 0%, when no task counts. */
  progress: { done: number; total: number; percent: number } | null
  /** Open and late tasks per person, the Project Manager included. */
  people: Array<{ employeeId: string; fullName: string; open: number; late: number }>
  /** Null when there is nothing honest to say: finished, cancelled, or not yet started. */
  health: "ON_TRACK" | "AT_RISK" | "LATE" | null
  /** Why it is Late or At risk, in one line. Null when it is neither. */
  healthReason: string | null
  /** The delivery date promised to the client. `dueOn` is our own target. */
  promisedOn: string | null
  /** Newest first. `isChange` marks a date that replaced an earlier promise. */
  promises: Array<{
    id: string; promisedOn: string; reason: string | null; approvedBy: string | null; approvedOn: string | null
    isChange: boolean; createdAt: string
  }>
  /** What we wait for from the client: still waiting first. */
  clientItems: Array<{ id: string; item: string; neededOn: string; receivedOn: string | null; late: boolean }>
  /** Days to the finish date, negative once it has passed. Null with no date or a finished Project. */
  daysLeft: number | null
  /** Whole days of silence on a Project in progress that has gone quiet, else null. */
  quietDays: number | null
  /** The newest of: a Daily Log line, a task change, a milestone or product tick, a change to the Project. */
  lastUpdateAt: string
  /** The Daily Log line written most recently, or null. `text` is null on a day marked as no work. */
  latestLog: { date: string; byName: string | null; text: string | null; noWork: boolean } | null
  openTaskCount: number
  lines: ProjectLineSummary[]
  canManage: boolean
  canTick: boolean
  createdAt: string
  updatedAt: string
}

/** The Project's Daily Log for one week: a day each, a team member each (spec §2.2). */
export interface ProjectDailyLogView {
  weekStart: string
  days: Array<{
    date: string
    people: Array<{
      employeeId: string
      fullName: string
      /** Why the day is not an ordinary working day, or null when it is one. */
      label: string | null
      noWork: boolean
      text: string | null
      /** A working day that has come, on a Project in progress, with no line. */
      missing: boolean
    }>
  }>
}

export interface ProjectListRow {
  id: string
  serial: string
  name: string
  salesAccountName: string
  opportunitySerial: string
  /** The Opportunity's track, so a list can show Networking or Software. */
  track: string
  managerName: string
  status: ProjectStatusValue
  dueOn: string | null
  /** Optional, for projects that are subscription only. */
  nextRenewalOn: string | null
  milestonesDone: number
  milestonesTotal: number
  /** On track, At risk or Late. Null when there is nothing honest to say (finished, cancelled, not started). */
  health: "ON_TRACK" | "AT_RISK" | "LATE" | null
  /** Null, never 0, when no task counts. */
  progressPercent: number | null
  openTasks: number
  /** Open tasks whose due date has passed. */
  lateTasks: number
  /** Days to the finish date, negative once it has passed. Null with no date or a finished Project. */
  daysLeft: number | null
  /** Whole days of silence on a Project in progress that has gone quiet, else null. */
  quietDays: number | null
  lastUpdateAt: string
}

// ── Company profile (spec 2026-09-30) ──────────────────────────────────────
export type ProfileQuestionTypeValue = "YES_NO" | "TEXT" | "NUMBER" | "CHOICE"

export interface ProfileQuestionView {
  key: string
  text: string
  type: ProfileQuestionTypeValue
  /** Yes/No only: the follow-up asked when the answer is Yes. */
  detailLabel: string | null
  /** Pick list only. */
  options: string[] | null
  example: string | null
  answer: string | null
  detail: string | null
  answeredByName: string | null
  answeredAt: string | null
}

export interface ProfileGroupView {
  key: string
  title: string
  questions: ProfileQuestionView[]
}

export interface CustomAnswerView {
  id: string
  question: string
  answer: string
  answeredByName: string | null
  answeredAt: string
}

export interface AccountProfile {
  groups: ProfileGroupView[]
  custom: CustomAnswerView[]
  /** Current questions with an answer, and how many there are. Old and own questions are not counted. */
  answered: number
  total: number
  /** Whether the viewer may change the profile: the owner, a collaborator, or a Sales Admin. */
  canManage: boolean
}

// ── Heatmap (owner, 2026-10-13) ────────────────────────────────────────────
export type HeatmapColour = "GREEN" | "RED" | "GREY"

export interface HeatmapPartView {
  id: string
  title: string
  note: string | null
  /** A tick, a cross, or null when nobody has checked this part. */
  mark: "GREEN" | "RED" | null
}

export interface HeatmapProductView {
  id: string
  title: string
  /** Worked out from the parts (`heatmap.colour.ts`). Nobody picks it. */
  colour: HeatmapColour
  /** The optional short note. Only with RED. */
  note: string | null
  /** Who last ticked or crossed a part, and when. Null while the product is Grey. */
  markedByName: string | null
  markedAt: string | null
  /** Visible parts only, in order. */
  parts: HeatmapPartView[]
  tickedCount: number
  /** Parts with a tick or a cross. */
  checkedCount: number
}

export interface HeatmapGroupView {
  id: string
  title: string
  products: HeatmapProductView[]
}

export interface AccountHeatmap {
  groups: HeatmapGroupView[]
  counts: Record<HeatmapColour, number>
  /** Whether the viewer may change it: the owner, a collaborator, or a Sales Admin. */
  canManage: boolean
}

/** One approved invoice in a Payments table (owner, 2026-10-18). Money as strings. */
export interface PaymentRow {
  invoiceId: string
  invoiceNumber: string
  /** YYYY-MM-DD. */
  date: string
  dueDate: string
  opportunityId: string
  opportunityName: string
  accountId: string
  accountName: string
  /** With VAT, less approved credit notes. */
  invoiceTotal: string
  received: string
  balance: string
  /** Received ÷ Invoice total, one decimal. Null when the total is 0. */
  percentPaid: number | null
  status: "PAID" | "PART_PAID" | "UNPAID" | "OVERDUE"
  receipts: { number: string; date: string; method: string | null; amount: string }[]
}

export interface PaymentsTable {
  rows: PaymentRow[]
  totals: { invoiceTotal: string; received: string; balance: string }
}

/** One row of the Contacts page (owner, 2026-10-18). */
export interface ContactDirectoryRow {
  id: string
  name: string
  designation: string | null
  phone: string | null
  otherPhones: string[]
  email: string | null
  status: "UNVERIFIED" | "VERIFIED" | "UNREACHABLE" | "INVALID"
  isPrimary: boolean
  isChampion: boolean
  isEconomicBuyer: boolean
  note: string | null
  verifiedAt: string | null
  /** Whether the viewer may edit or delete this person. */
  canManage: boolean
  accountId: string
  accountName: string
  /** Typed on the account, so it can be blank. */
  accountIndustry: string | null
}

export interface ContactDirectoryPage {
  rows: ContactDirectoryRow[]
  /** The industries to filter by, each once. */
  industries: string[]
  /** Every match, for the page count. */
  total: number
  page: number
  pageSize: number
}

/** The Heatmap band on the Sales dashboard (owner, 2026-10-18): every account against each product. */
export interface HeatmapOverviewAccount {
  id: string
  name: string
}

export interface HeatmapOverviewProduct {
  id: string
  title: string
  groupTitle: string
  green: number
  red: number
  /** Accounts in scope with no tick and not all parts crossed. */
  notChecked: number
  /** Who is Green and who is Red, so a click can open the account. */
  greenAccounts: HeatmapOverviewAccount[]
  redAccounts: HeatmapOverviewAccount[]
}

export interface HeatmapOverview {
  employeeName: string
  /** Active accounts in scope. */
  accounts: number
  /** Accounts where somebody has ticked or crossed at least one part. */
  checkedAccounts: number
  products: HeatmapOverviewProduct[]
}

// The list editor in Sales Settings. Hidden things are included here.
export type HeatmapListLevel = "groups" | "products" | "parts"

export interface HeatmapListPart {
  id: string
  title: string
  note: string | null
  hidden: boolean
  /** How many accounts ticked it. 0 means it can be deleted. */
  usedBy: number
}

export interface HeatmapListProduct {
  id: string
  title: string
  hidden: boolean
  /** Accounts with a colour on it or a tick on any of its parts. */
  usedBy: number
  parts: HeatmapListPart[]
}

export interface HeatmapListGroup {
  id: string
  title: string
  hidden: boolean
  usedBy: number
  products: HeatmapListProduct[]
}

export interface HeatmapList {
  groups: HeatmapListGroup[]
}

export interface WonSaleRow {
  opportunityId: string
  serial: string
  name: string
  salesAccountName: string
  track: string
  saleType: "PRODUCT" | "PROJECT" | null
  ownerName: string
  wonOn: string | null
  value: string | null
  project: ProjectListRow | null
  delivery: { delivered: number; total: number } | null
}
