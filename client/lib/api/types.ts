// `export *` at the foot of this file re-exports payroll-types but does not
// bring its names into local scope, so Employee's structure ref imports it.
import type { Currency } from "./payroll-types"

// Hand-mirrored from server/src/generated/prisma's Role enum. No shared
// types package (client and server are separate projects) — if the
// server's Role enum changes, update this by hand.
export type Role = "SUPER_ADMIN" | "HR_ADMIN" | "FINANCE_OFFICER" | "REPORTING_MANAGER" | "EMPLOYEE"
export interface PostingRule { id: string; event: string; key: string; accountId: string; note: string | null; account: { code: string; name: string } }
export interface UnresolvedKey { event: string; key: string }

/** The second permission axis, held alongside `role` rather than instead of
    it. Null means no Sales Hub access at all. */
export type SalesRole = "SALES_ADMIN" | "SALES_MANAGER" | "SALES_USER"

export interface SetSalesRoleResult {
  salesRole: SalesRole | null
  salesTeam: SalesTrack | null
  /** Present when revoking or narrowing access leaves owned accounts without
      an owner who can work them. */
  orphanedAccounts?: number
}

export interface PublicUser {
  id: string
  email: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  employeeCode?: string
  salesRole: SalesRole | null
  /** The colour theme the person picked. Missing from a server that predates themes. */
  theme?: ThemeName
  /** False until the person has seen the one-time "choose your colours" window. */
  themeIntroSeen?: boolean
}

/** Mirrors the server's Theme enum. */
export type ThemeName = "DEEP_GREEN" | "LEGACY" | "LIGHT_MENU"

export type SalesAccountStatus = "ACTIVE" | "INACTIVE" | "DO_NOT_CONTACT"

export interface SalesAccountSummary {
  id: string
  name: string
  industry: string | null
  website: string | null
  address: string | null
  status: SalesAccountStatus
  /** Why the account is Inactive or Do Not Contact. The server requires one
      whenever the status leaves ACTIVE and clears it on the way back, so a
      status badge is never shown without the sentence explaining it. */
  statusReason: string | null
  /** A signed link to the visiting card picture, or null when there is none. */
  visitingCardUrl: string | null
  ownerEmployeeId: string
  ownerName: string
  /** A signed picture link, or null to show initials. */
  ownerAvatarUrl: string | null
  assigneeCount: number
  /** Named, not just counted — "All Accounts" shows who, not just how many. */
  assignees: { id: string; fullName: string; avatarUrl: string | null }[]
  /** Owner, assignee, or admin — computed per viewer. Gates write controls
      without re-deriving the server's rule client-side. */
  canManage: boolean
  /** Whether the *owner* can still work this account — role, employment and
      a working login. False after their access is revoked or their exit is
      recorded, since neither operation reassigns the account. */
  ownerActive: boolean
  /** Narrower than `canManage`: a communication's author is a required
      column, so an account with no Employee row behind it (Super Admin, HR
      Admin) is refused by the server however senior. Gates "Log a call"
      specifically, so the button is never offered where it cannot work. */
  canLogActivity: boolean
  /** The Owner or a Sales Admin may give the Sales Account to someone else. A collaborator may not. */
  canChangeOwner: boolean
  /** The person looking is the Owner. False for a collaborator and for an admin who is neither. */
  viewerIsOwner: boolean
  createdAt: string
}

/** Who the "New Sales Account" owner/collaborator pickers may offer —
    employees who already hold a salesRole, and only those. */
export interface SalesEligibleEmployee {
  id: string
  fullName: string
  designation: string
}

export interface CreateSalesAccountBody {
  name: string
  /** Absent for a Sales User: they are always the Owner of what they create. */
  ownerEmployeeId?: string
  industry?: string
  website?: string
  address?: string
  assigneeIds?: string[]
}

export type SalesContactStatus = "UNVERIFIED" | "VERIFIED" | "UNREACHABLE" | "INVALID"

export interface SalesContactSummary {
  /** More numbers for the same person. Empty when there are none. */
  otherPhones: string[]
  id: string
  salesAccountId: string
  name: string
  designation: string | null
  phone: string | null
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

export interface CreateSalesContactBody {
  otherPhones?: string[]
  name: string
  designation?: string
  phone?: string
  email?: string
  note?: string
  isChampion?: boolean
  isEconomicBuyer?: boolean
}

export interface SetContactStatusBody {
  status: SalesContactStatus
  note?: string
}

/** Every field optional; absent leaves it alone, null clears it. */
export interface UpdateSalesContactBody {
  otherPhones?: string[]
  name?: string
  designation?: string | null
  phone?: string | null
  email?: string | null
  note?: string | null
  isChampion?: boolean
  isEconomicBuyer?: boolean
}

export type SalesChannel = "CALL" | "EMAIL" | "WHATSAPP" | "OTHER"

export interface SalesCommunicationSummary {
  id: string
  salesAccountId: string
  contactId: string | null
  channel: SalesChannel
  occurredAt: string
  summary: string
  detail: string | null
  employeeId: string
  createdAt: string
}

export interface LogCommunicationBody {
  channel: SalesChannel
  /** ISO 8601. The server refuses one in the future. */
  occurredAt: string
  summary: string
  detail?: string
  contactId?: string
}

/** One line of an account's story, rendered rather than raw — the channel is
    already a label and the author already a name. */
export interface TimelineItem {
  id: string
  kind: "communication" | "event" | "comment" | "meeting" | "task"
  at: string
  title: string
  meta: string | null
  by: string | null
  /** The long-form note on a communication. Null for an event. */
  detail: string | null
}

/** One changed field, already rendered server-side: `label` is a phrase
    rather than a column name, and ids have been resolved to people's names. */
export interface HistoryChange {
  field: string
  label: string
  /** Null when the field was set for the first time — show one value, not an arrow. */
  before: string | null
  after: string
}

/** One audit row from the account's own trail, or one of its contacts' —
    field-by-field, distinct from the Timeline's "what happened". */
export interface AccountHistoryEntry {
  id: string
  entity: "SALES_ACCOUNT" | "SALES_CONTACT"
  entityId: string
  action: string
  changedAt: string
  /** Already a name, not a user id. Null when nothing recorded who did it. */
  changedByName: string | null
  changes: HistoryChange[]
  note: string | null
}

/** One page of history. Wrapped so a capped read can admit it is capped. */
export interface AccountHistory {
  items: AccountHistoryEntry[]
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

export interface LoginResponse {
  accessToken: string
  user: PublicUser
}

export type EmploymentType = "FULL_TIME" | "PART_TIME" | "CONTRACT" | "INTERN"
export type EmploymentStatus = "ACTIVE" | "ON_LEAVE" | "RESIGNED" | "TERMINATED"

export interface Department {
  id: string
  name: string
  costNature: "DIRECT" | "ADMINISTRATIVE"
}

export interface Employee {
  id: string
  employeeCode: string
  fullName: string
  email: string
  designation: string
  department: Department
  employmentType: EmploymentType
  employmentStatus: EmploymentStatus
  joiningDate: string
  /** `null` is preflight blocker 3 waiting to happen — the directory says so. */
  salaryStructure: { id: string; name: string; currency: Currency } | null
}

export interface CreateStaffAccountInput {
  fullName: string
  email: string
  role: "EMPLOYEE" | "REPORTING_MANAGER"
  designation: string
  departmentId: string
  employmentType: EmploymentType
  joiningDate: string
  // Both optional: the server already accepted `reportingManagerId` (see
  // employee.validators.ts's createStaffAccountSchema) before this task —
  // only `shiftId` is new. Mirrored together since the create form sends both.
  reportingManagerId?: string
  shiftId?: string
}

export interface CreateStaffAccountResult {
  employeeCode: string
  temporaryPassword: string
  fullName: string
  email: string
}

export type LeaveStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED"
export type TeamStatus = "ACTIVE" | "ON_LEAVE" | "LEFT"

export type LeaveAccrualBasis = "PRO_RATED" | "PER_EVENT" | "EARNED" | "NONE"

/** Which half of a working day. Mirrors the server's LeaveSession enum. */
export type LeaveSession = "FIRST_HALF" | "SECOND_HALF"

/**
 * The shift window a half day is measured against, for one date.
 *
 * Per date rather than per employee: a dated shift override (Ramadan hours)
 * moves the midpoint, so a window cached at login would be wrong for a leave
 * filed into that window.
 */
export interface HalfDayWindow {
  startTime: string
  midpoint: string
  endTime: string
}

export interface LeaveType {
  id: string
  /** Stable machine key (CASUAL, SICK, EARNED, MATERNITY, LWP, …). */
  code: string
  name: string
  isPaid: boolean
  annualQuota: number
  carryForwardPct: number
  maxConsecutive: number | null
  allowsBackdating: boolean
  eligibleFor: EmploymentType[]
  /** Granted by the Bangladesh Labour Act rather than by company policy. */
  statutory: boolean
  /**
   * §117(3): holidays inside an earned-leave period are part of the leave, so
   * the day-count preview must charge calendar days for these types and
   * working days for every other one.
   */
  countsHolidays: boolean
  accrualBasis: LeaveAccrualBasis
  minServiceMonths: number
  maxAccrual: number | null
  /** Whether a request against this type may be a half day. */
  allowsHalfDay: boolean
}

export interface DecidedBy {
  id: string
  email: string
  fullName: string | null
}

export interface LeaveRequestItem {
  id: string
  employee: { id: string; fullName: string; employeeCode: string }
  leaveType: { id: string; code: string; name: string; isPaid: boolean }
  startDate: string
  endDate: string
  startSession: LeaveSession
  endSession: LeaveSession
  days: number
  reason: string | null
  status: LeaveStatus
  decidedBy: DecidedBy | null
  decidedAt: string | null
  decisionNote: string | null
  createdAt: string
}

/** Where an earned-leave entitlement came from. Only on EARNED types. */
export interface AccrualDetail {
  daysWorked: number
  perDaysWorked: number
  windowStart: string
  windowEnd: string
  /** Days in the window that predate attendance tracking, so are unknown. */
  untrackedDays: number
  eligible: boolean
  minServiceMonths: number
}

export interface LeaveBalanceItem {
  leaveTypeId: string
  code: string
  name: string
  isPaid: boolean
  annualQuota: number
  entitlement: number
  used: number
  pending: number
  balance: number
  accrual: AccrualDetail | null
}

export interface TeamMemberStatus {
  id: string
  fullName: string
  employeeCode: string
  designation: string
  status: TeamStatus
  currentLeave: { leaveTypeName: string; startDate: string; endDate: string } | null
}

export interface ApplyLeaveInput {
  leaveTypeId: string
  startDate: string
  endDate: string
  /** Defaulted server-side, so these are only optional to callers. */
  startSession?: LeaveSession
  endSession?: LeaveSession
  reason?: string
}

// ── ATTENDANCE ────────────────────────────────
// Hand-mirrored from server/src/modules/attendance/attendance.types.ts.
// No shared package between client and server by design — keep in sync.

export type AttendanceStatus =
  | "PRESENT"
  | "ABSENT"
  | "ON_LEAVE"
  | "HOLIDAY"
  | "WEEKLY_OFF"
  | "NOT_CHECKED_IN"
  | "NOT_TRACKED"

export type AttendanceApproval = "PENDING" | "APPROVED" | "REJECTED"

export type AttendanceSource = "WEB" | "MANUAL" | "RFID" | "FACE" | "FINGERPRINT"

export type HolidayType = "GENERAL" | "EXECUTIVE_ORDER" | "OPTIONAL" | "WORKING_DAY"

export type ExceptionCode =
  | "LATE"
  | "EARLY_OUT"
  | "MISSING_CHECKOUT"
  | "SHORTFALL"
  | "LEAVE_CONFLICT"
  | "WORKED_OFF_DAY"
  | "REGULARISED"
  | "MANUAL_ENTRY"
  | "AUTO_CHECK_OUT"

export interface ShiftInfo {
  id: string
  name: string
  startTime: string
  endTime: string
  breakMinutes: number
  graceMinutes: number
  weeklyOffDays: number[]
  expectedHours: number
}

export interface AttendanceDay {
  date: string
  status: AttendanceStatus
  isWorkingDay: boolean
  isOffDay: boolean
  isHoliday: boolean
  isWeeklyOff: boolean
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  expectedHours: number
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval | null
  source: AttendanceSource | null
  detail: string | null
  /**
   * How much of this day is leave: 0, 0.5 or 1. Emitted regardless of
   * status — a half-day is PRESENT *and* partly leave at the same time.
   */
  leaveFraction: number
  /**
   * Which half a `leaveFraction` of 0.5 covers — the half that is off. Null
   * when no leave touches the day.
   */
  leaveStartSession: "FIRST_HALF" | "SECOND_HALF" | null
  /**
   * What the unworked portion of a partial-leave day counts as, when nobody
   * punched. Null when there is no partial leave or an attendance row exists.
   */
  unservedStatus: "ABSENT" | "NOT_CHECKED_IN" | null
  regularised: boolean
  /** The nightly job wrote this check-out; nobody punched it. */
  autoCheckOut: boolean
  corrected: boolean
  attendanceId: string | null
}

export interface TodayAttendance {
  /** Anchors the client clock; never trust the browser's own. */
  serverTime: string
  date: string
  status: AttendanceStatus
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval | null
  shift: ShiftInfo
  canCheckIn: boolean
  canCheckOut: boolean
  detail: string | null
  /**
   * How much of today is leave: 0, 0.5 or 1. A half day and a whole day are
   * both ON_LEAVE with the same detail string, so this is the only thing that
   * separates them.
   */
  leaveFraction: number
}

export interface PunchResult {
  attendanceId: string
  date: string
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval
  status: AttendanceStatus
  isHoliday: boolean
  holidayName: string | null
  isWeeklyOff: boolean
  onApprovedLeave: boolean
  leaveTypeName: string | null
  shift: ShiftInfo
}

export interface AttendanceEmployeeRef {
  id: string
  fullName: string
  employeeCode: string
  designation: string
}

export interface ApprovalItem {
  id: string
  employee: AttendanceEmployeeRef
  date: string
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval
  regularised: boolean
  regularisedNote: string | null
  exceptions: ExceptionCode[]
  agingDays: number
  stalled: boolean
}

export interface DailySummaryRow {
  employee: AttendanceEmployeeRef
  status: AttendanceStatus
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval | null
  detail: string | null
}

export interface DailySummary {
  date: string
  totals: {
    present: number
    late: number
    absent: number
    onLeave: number
    holiday: number
    weeklyOff: number
    notCheckedIn: number
    pendingApproval: number
  }
  rows: DailySummaryRow[]
  conflicts: Array<{
    employeeId: string
    fullName: string
    reason: "CHECKED_IN_WHILE_ON_LEAVE"
  }>
}

/** The payroll contract. Shape is frozen — see the attendance design doc. */
export interface MonthlyAttendanceSummary {
  employee: AttendanceEmployeeRef
  month: number
  year: number
  workingDays: number
  present: number
  absent: number
  onLeave: number
  notCheckedIn: number
  late: number
  earlyOut: number
  holidays: number
  weeklyOffs: number
  workedOnOffDays: number
  workedHours: number
  /**
   * `workedHours` restricted to scheduled working days. Divide this by
   * `workingDaysFullyRecorded`, never `workedHours` by `present` — those two
   * are drawn from different sets of days, so the quotient is not a rate.
   */
  workedHoursOnWorkingDays: number
  /** Working days attended and fully measured: both punches present. */
  workingDaysFullyRecorded: number
  expectedHours: number
  /**
   * `expectedHours` counted only up to today, so a month still running can be
   * compared against hours actually worked. Equal to `expectedHours` once the
   * month is over, so no caller needs to branch on which month it is showing.
   */
  expectedHoursToDate: number
  shortfallHours: number
  missingCheckOut: number
  pendingApproval: number
  approved: number
  regularised: number
  rejected: number
}

/**
 * Attendance reports. Mirrors `server/src/modules/attendance/attendance.report.ts`
 * — kept in sync by hand, like everything else in this file.
 *
 * One range serves the daily, weekly and custom reports; the granularity picks
 * which of `rows` and `days` is populated. Exactly one of them ever is.
 */
export type ReportGranularity = "summary" | "daily"

export interface AttendanceReportRow {
  employee: AttendanceEmployeeRef
  /** Its own field rather than part of the ref: that ref is shared with the
   *  approval and summary payloads, which do not carry this join. */
  department: string
  workingDays: number
  present: number
  absent: number
  onLeave: number
  onPaidLeave: number
  onUnpaidLeave: number
  notCheckedIn: number
  late: number
  earlyOut: number
  holidays: number
  weeklyOffs: number
  workedOnOffDays: number
  workedHours: number
  expectedHours: number
  shortfallHours: number
  missingCheckOut: number
  pendingApproval: number
  approved: number
  regularised: number
  rejected: number
}

export interface AttendanceReportDay {
  employee: AttendanceEmployeeRef
  department: string
  date: string
  status: AttendanceStatus
  isWorkingDay: boolean
  checkIn: string | null
  checkOut: string | null
  workedHours: number | null
  expectedHours: number
  isLate: boolean
  isEarlyOut: boolean
  approval: AttendanceApproval | null
  regularised: boolean
  autoCheckOut: boolean
  detail: string | null
}

export interface AttendanceReport {
  from: string
  to: string
  granularity: ReportGranularity
  /** Roster size, so an empty range reads differently from an empty company. */
  headcount: number
  rows: AttendanceReportRow[]
  days: AttendanceReportDay[]
  totals: {
    workingDays: number
    present: number
    absent: number
    onLeave: number
    notCheckedIn: number
    late: number
    earlyOut: number
    workedHours: number
    expectedHours: number
    shortfallHours: number
    missingCheckOut: number
    pendingApproval: number
  }
}

export interface HolidayItem {
  id: string
  name: string
  date: string
  type: HolidayType
}

export interface ImpactBlock {
  affectedEmployees: number
  affectedDates: string[]
  monthsTouched: string[]
}

export interface HolidayWriteResult {
  holiday: HolidayItem
  impact?: ImpactBlock
}

export interface AuditEntry {
  id: string
  action: string
  changedBy: string | null
  changedAt: string
  before: unknown
  after: unknown
  note: string | null
}

export interface BulkDecisionResult {
  id: string
  ok: boolean
  error?: string
}

// ── EVENT LOG ─────────────────────────────────
// Hand-mirrored from server/src/modules/event/event.types.ts.

export type EventSeverity = "INFO" | "SUCCESS" | "WARNING" | "ERROR"

export interface EventItem {
  id: string
  type: string
  severity: EventSeverity
  entity: string
  entityId: string
  title: string
  meta: string | null
  /**
   * **Role-agnostic** — `"/leave"`, not `"/employee/leave"`. One event row is
   * read by an employee, their manager and HR, so the client prefixes it with
   * its own route group.
   */
  href: string | null
  createdAt: string
}

export interface EventPage {
  items: EventItem[]
  nextCursor: string | null
}

// ── NOTIFICATIONS ─────────────────────────────
// Hand-mirrored from server/src/modules/inbox/inbox.types.ts.

export type InboxTab = "important" | "primary" | "announcements" | "all"

export interface InboxItem {
  /** The notification id, or `event:<eventId>` for company activity. */
  id: string
  /** MINE is about you or waiting for you. ACTIVITY is company activity, with no read state. */
  source: "MINE" | "ACTIVITY"
  tab: "IMPORTANT" | "PRIMARY" | null
  title: string
  meta: string | null
  /** Role-agnostic ("/leave"). The client adds its own route group. */
  href: string | null
  unread: boolean
  /** Someone already decided this request. */
  closed: boolean
  createdAt: string
}

export interface InboxPage {
  items: InboxItem[]
  nextCursor: string | null
}

// ── ANNOUNCEMENTS ─────────────────────────────

export type AnnouncementAudience = "ALL" | "DEPARTMENT" | "ROLE"

export interface AnnouncementItem {
  id: string
  title: string
  body: string
  audience: AnnouncementAudience
  departmentId: string | null
  departmentName: string | null
  targetRole: Role | null
  publishedBy: string
  /** Null is a draft; a future instant is scheduled. */
  publishedAt: string | null
  /** Opens in front of each reader, and goes to their email. */
  isImportant: boolean
  /** When its email went out. Null when it has not. */
  emailedAt: string | null
  createdAt: string
  updatedAt: string
}

/** An important announcement this person has not read yet. */
export interface AnnouncementPopup {
  id: string
  notificationId: string
  title: string
  body: string
  publishedAt: string
}

export interface CreateAnnouncementInput {
  title: string
  body: string
  audience: AnnouncementAudience
  departmentId?: string
  targetRole?: Role
  /** Omit to publish now; explicit `null` keeps it a draft. */
  publishedAt?: string | null
  isImportant?: boolean
}

export type UpdateAnnouncementInput = Partial<CreateAnnouncementInput>

// ── DASHBOARD ─────────────────────────────────
// Hand-mirrored from server/src/modules/dashboard/dashboard.types.ts.

export type Tone = "green" | "yellow" | "red" | "neutral"

export interface DashboardStat {
  label: string
  /** Pre-formatted, money included. Never a raw number. */
  value: string
  sub: string
  tag: string
  tone: Tone
  /** Absent when the stat has no stored history, which is most of them. */
  trend?: number[]
  hotBar?: number
  href?: string
  failed?: boolean
  /** What the stat is about, as a meaning ("target", "margin"); the card maps it to an icon. */
  icon?: string
  /** The labelled row the stat sits in, when a page groups its stats. */
  group?: string
}

// `ChartBar` already exists at components/dashboard/types.ts:67 as
// `{ label, display, height }` and is what ChartCard consumes. Re-exported
// rather than redeclared, so there is one definition and the insights
// payload cannot drift from what the chart component accepts.
export type { ChartBar } from "@/components/dashboard/types"
import type { ChartBar } from "@/components/dashboard/types"

export interface DashboardTableCell {
  text?: string
  sub?: string
  weight?: number
  tag?: string
  tone?: Tone
}

export interface DashboardActivityItem {
  initial: string
  tone: Tone
  title: string
  meta: string
  status?: string
  statusTone?: Tone
  time: string
}

export interface TimeClockState {
  checkedIn: boolean
  /** The server's instant. Never re-seed a ticking clock from `new Date()`. */
  serverNow: string
  shift: string
  checkIn: string | null
  checkOut: string | null
  hoursToday: number | null
  canCheckIn: boolean
  canCheckOut: boolean
  detail: string | null
}

export interface DashboardPayload {
  role: Role
  greeting: {
    kicker: string
    heading: string
    sub: string
    cta: { label: string; href: string }
  }
  stats: DashboardStat[]
  chart?: { title: string; sub: string; bars: ChartBar[] }
  table?: {
    title: string
    headers: string[]
    rows: DashboardTableCell[][]
    href: string
  }
  feed?: DashboardActivityItem[]
  timeClock?: TimeClockState
  /** Nav badge counts keyed by nav href. */
  badges: Record<string, number>
}

// Payroll, expense and settlement types live in their own file; re-exported
// here so importers see a single module.
export * from "./payroll-types"

// ── DOCUMENTS & AVATAR ────────────────────────
// Hand-mirrored from server/src/modules/employee/employee.media.ts and the
// Prisma DocumentType enum.

export type DocumentType =
  | "CONTRACT"
  | "NID"
  | "CERTIFICATE"
  | "OFFER_LETTER"
  | "RESIGNATION"
  | "OTHER"

export interface DocumentItem {
  id: string
  type: DocumentType
  fileName: string
  bytes: number
  format: string
  uploadedAt: string
}

export interface SignedDocumentUrl {
  url: string
  expiresAt: string
}

// ── EMPLOYEE RECORD (tiered view) ─────────────
// Hand-mirrored from server/src/modules/employee/employee.types.ts. The
// server projects a row to one of five tiers depending on the caller's
// relationship to the subject, so every group below the required `work` is
// optional — a COLLEAGUE-tier row genuinely has no `employment`/`payroll`.

export interface WorkIdentity {
  fullName: string
  designation: string
  department: { id: string; name: string }
  reportingManager: { id: string; fullName: string } | null
  email: string
  phone: string | null
  avatarUrl: string | null
  /** Present for HR and Super Admin only. */
  role?: Role
}

export interface PersonalIdentity {
  dateOfBirth: string | null
  gender: string | null
  nationalId: string | null
  bloodGroup: string | null
  maritalStatus: string | null
  /** Present only when a request is PENDING. */
  nationalIdChangeRequest?: {
    id: string
    newValue: string
    requestedAt: string
  } | null
}

export interface ContactDetails {
  presentAddress: string | null
  permanentAddress: string | null
  emergencyContact: string | null
}

export interface EmploymentDetails {
  employeeCode: string
  employmentType: EmploymentType
  employmentStatus: EmploymentStatus
  joiningDate: string
  officeLocation: string | null
  shift: { id: string; name: string } | null
  /**
   * Whether the login works — `User.isActive` on the server, NOT
   * `employmentStatus`. The two are independent: a current employee can have
   * a disabled account, and a resigned one can still have a live login until
   * it is revoked. Render both, never one in place of the other.
   */
  accountActive: boolean
  /** The second permission axis, held alongside `role`. Null means no Sales
      Hub access. Granting/revoking is HR/Super Admin only. */
  salesRole: SalesRole | null
  /** The app team or the network team. Null means both. */
  salesTeam: SalesTrack | null
  deviceUserId?: string | null
  /**
   * Only sent to HR and Super Admin. True while the person has not chosen
   * their own password, which is when Resend password can do something.
   */
  passwordPending?: boolean
}

export interface PayrollDetails {
  salaryStructure: { id: string; name: string; currency: "BDT" | "USD" } | null
  bankAccountNumber: string | null
  bankName: string | null
  bankRoutingNumber: string | null
}

export interface ExitDetailsView {
  lastWorkingDay: string
  exitReason: string
  exitNote: string | null
}

export interface Blocker {
  field: string
  blocks: string
}

/**
 * Every group key is optional, matching the server's projection. A component
 * reading `employee.payroll.bankName` without a guard fails `tsc` rather than
 * crashing at runtime for a viewer whose tier never had it.
 */
export interface EmployeeView {
  id: string
  work: WorkIdentity
  personal?: PersonalIdentity
  contact?: ContactDetails
  employment?: EmploymentDetails
  payroll?: PayrollDetails
  exit?: ExitDetailsView | null
  documents?: DocumentItem[]
  blockers?: Blocker[]
  editableFields: string[]
}

/**
 * Live sessions behind one account.
 *
 * **No "signed in since" here, and none is coming from the server.** Refresh
 * tokens rotate on every refresh, so a token's age is the time since its last
 * rotation, not since the session began. `count` and `lastActiveAt` are the
 * two things that survive that; anything phrased as a sign-in time would be
 * inventing one.
 */
export interface AccountSessions {
  count: number
  lastActiveAt: string | null
}

/** One live sign-in. `sessionId` survives token rotation; the raw token never leaves the cookie. */
export interface SessionView {
  sessionId: string
  /** "Chrome on Windows", or "Unknown device". Derived server-side from the user agent. */
  device: string
  ipAddress: string | null
  startedAt: string
  lastUsedAt: string
  /** The session reading this list. The server refuses to revoke it. */
  current: boolean
}

/** Name and photo for an account with no employee record. Null for staff. */
export interface AccountIdentity {
  displayName: string | null
  avatarUrl: string | null
}

export interface MyProfileResponse {
  account: {
    email: string
    role: Role
    mustChangePassword: boolean
    /** When the account was opened, not when the person joined. */
    createdAt: string
    sessions: AccountSessions
    /** Set only by accounts with no employee record — staff get their name and photo from HR. */
    displayName: string | null
    avatarUrl: string | null
  }
  employee: EmployeeView | null
}

export interface UpdateEmployeeInput {
  phone?: string | null
  presentAddress?: string | null
  emergencyContact?: string | null
  maritalStatus?: string | null
  bloodGroup?: string | null
  fullName?: string
  dateOfBirth?: string | null
  gender?: string | null
  nationalId?: string | null
  permanentAddress?: string | null
  designation?: string
  departmentId?: string
  reportingManagerId?: string | null
  employmentType?: EmploymentType
  joiningDate?: string
  officeLocation?: string | null
  shiftId?: string | null
  deviceUserId?: string | null
  bankAccountNumber?: string | null
  bankName?: string | null
  bankRoutingNumber?: string | null
}

// ── EMPLOYEE INSIGHTS ─────────────────────────
// Hand-mirrored from server/src/modules/employee/employee.insights.ts. Every
// group is optional because the server projects it by tier: FINANCE gets
// `money` only, MANAGER gets `personal` (and `team` when the subject has
// subordinates), FULL gets all three, and every other tier 403s outright.

export interface EmployeeInsights {
  /** The shared axis, e.g. ["Mar","Apr","May","Jun","Jul","Aug"]. */
  months: string[]
  /** FULL and MANAGER. */
  personal?: {
    attendanceRate: ChartBar[]
    lateArrivals: ChartBar[]
    leaveDaysTaken: ChartBar[]
  }
  /** FULL and FINANCE. */
  money?: {
    netPay: ChartBar[]
    expenseClaims: ChartBar[]
  }
  /** FULL and MANAGER, and only when the subject has subordinates. */
  team?: {
    teamSize: ChartBar[]
    leaveDecisions: ChartBar[]
  }
}

// ── ASSETS ────────────────────────────────────
// Hand-mirrored from server/src/modules/asset/*.ts and the Prisma Asset*
// models. Money is a string everywhere here — Prisma.Decimal serializes to
// its string form, never a number.

export type AssetComputedStatus =
  | "RETIRED"
  | "LOST"
  | "IN_REPAIR"
  | "ASSIGNED"
  | "AVAILABLE"

export type AssetCondition = "NEW" | "GOOD" | "FAIR" | "DAMAGED"

export type AssetLifecycle = "IN_SERVICE" | "LOST" | "RETIRED"

export type AssetAttachmentKind =
  | "PHOTO"
  | "INVOICE"
  | "WARRANTY"
  | "CONDITION_OUT"
  | "CONDITION_IN"

export type AssetClassification = "IT" | "NON_IT"
export type AssetRequestKind = "NEW_ITEM" | "REPAIR" | "RETURN"
export type AssetRequestStatus =
  | "PENDING"
  | "APPROVED"
  | "ORDERED"
  | "REJECTED"
  | "CANCELLED"
  | "FULFILLED"
export type AssetRequestStage =
  | "AWAITING_APPROVAL"
  | "APPROVED"
  | "ORDERED"
  | "IN_REPAIR"
  | "AWAITING_COLLECTION"
  | "DONE"
  | "REJECTED"
  | "CANCELLED"

export interface AssetRequestTimelineEntry {
  action: string
  at: string
  byUserId: string | null
  note: string | null
}

export interface AssetHeldBy {
  assignmentId: string
  employeeId: string
  employeeCode: string
  fullName: string
  assignedAt: string
  conditionOut: AssetCondition
  acknowledgedAt: string | null
}

/**
 * `listAssets` / `getAsset` send the Prisma `category` relation as-is —
 * there is no server-side flattening to a bare `categoryName` string, so the
 * client does not invent one either.
 */
export interface Asset {
  id: string
  assetTag: string
  name: string
  categoryId: string
  category: { id: string; code: string; name: string }
  serialNumber: string | null
  model: string | null
  status: AssetComputedStatus
  heldBy: AssetHeldBy | null
  location: string | null
  /** The owning cost centre, not the holder's. No `departmentName` — `listAssets` does not include the relation, only `getAsset` (as `AssetDetail.department`) does. */
  departmentId: string | null
  /**
   * Absent — not null — for Manager and Employee. The server omits the field
   * rather than nulling it, so `"purchaseCost" in asset` is the honest test.
   */
  purchaseCost?: string
  vendor?: string
  currency: Currency
  warrantyExpiry: string | null
  /**
   * Null until Finance capitalises it — the ledger half of the register.
   *
   * **Nullable, not absent**, unlike `purchaseCost` above. That distinction is
   * the whole point: absence there is a *permission* fact (`stripCosts` drops
   * the field for roles that may not see money), whereas null here is a *state*
   * fact — the asset really has no capitalisation date. `listAssets` spreads
   * the row straight through, so these four always arrive.
   *
   * Typed `?: string` they invited `!== undefined`, which is true of null, so
   * every asset read as capitalised: the Capitalise button vanished and Pay
   * 409'd. Note that `string | null` does **not** make that comparison an
   * error — TS permits `!== undefined` against any nullable type, and no
   * type-aware ESLint rules are enabled here. The type documents the wire
   * shape; `ledgerStateOf` in `components/asset/asset-shared.ts` is the guard.
   */
  capitalisedAt: string | null
  capitalisedBy: string | null
  /** Frozen at capitalisation; 1.000000 for a BDT asset. Null until then. */
  fxRateToBdt: string | null
  purchaseCostBdt: string | null
  /** True once the payable raised at capitalisation has been cleared. Only
   *  present for roles that can see costs — the server omits it otherwise. */
  paid?: boolean
}

export interface AssetCategory {
  id: string
  code: string
  name: string
  requiresSerial: boolean
  isConsumable: boolean
  classification: AssetClassification
  tracksIndividually: boolean
  usefulLifeMonths: number | null
}

/**
 * Raw AssetAssignment row. `asset` / `employee` are populated on the reads
 * that include them (`getMyHoldings`, `listUnacknowledged`) and absent on the
 * write endpoints (`assignAsset`, `returnAsset`, `acknowledgeAssignment`).
 */
export interface AssetAssignment {
  id: string
  assetId: string
  employeeId: string
  assignedAt: string
  assignedBy: string
  conditionOut: AssetCondition
  issueNote: string | null
  acknowledgedAt: string | null
  returnedAt: string | null
  returnedTo: string | null
  conditionIn: AssetCondition | null
  returnNote: string | null
  asset?: {
    id: string
    assetTag: string
    name: string
    category: { id: string; name: string }
  }
  employee?: { id: string; fullName: string; employeeCode: string }
}

/**
 * Raw AssetRequest row. `category` / `employee` are populated by
 * `listAssetRequests`, absent on the write endpoints.
 */
export interface AssetRequest {
  id: string
  employeeId: string
  kind: AssetRequestKind
  categoryId: string | null
  assetId: string | null
  quantity: number | null
  reason: string
  status: AssetRequestStatus
  stage: AssetRequestStage
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
  expectedBy: string | null
  orderNote: string | null
  fulfilledAt: string | null
  fulfilledBy: string | null
  fulfilledAssetId: string | null
  fulfilledNote: string | null
  createdAt: string
  category?: { id: string; name: string }
  employee?: { id: string; fullName: string; employeeCode: string }
}

/** Raw AssetRepair row. `asset` is populated by `listRepairs` only. */
export interface AssetRepair {
  id: string
  assetId: string
  sentAt: string
  sentBy: string
  vendor: string | null
  fault: string
  expectedBack: string | null
  isWarranty: boolean
  returnedAt: string | null
  cost: string | null
  currency: Currency
  outcome: string | null
  conditionAfter: AssetCondition | null
  asset?: {
    id: string
    assetTag: string
    name: string
    category: { id: string; name: string }
  }
}

export interface AssetAttachment {
  id: string
  assetId: string | null
  assignmentId: string | null
  kind: AssetAttachmentKind
  publicId: string
  fileName: string
  bytes: number
  format: string
  uploadedBy: string | null
  uploadedAt: string
}

/**
 * What `getAsset` returns — `Asset` plus the relations only the single-asset
 * read includes: the resolved `department`, and the full history the detail
 * sheet's timeline is built from. `listAssets` returns bare `Asset` rows with
 * none of this, which is why the two are separate types rather than one with
 * optional fields.
 */
export interface AssetDetail extends Asset {
  notes: string | null
  purchaseDate: string | null
  department: { id: string; name: string } | null
  retiredAt: string | null
  retirementNote: string | null
  assignments: AssetAssignment[]
  repairs: AssetRepair[]
  attachments: AssetAttachment[]
}

export interface AssetImportIssue {
  rowNumber: number
  column: string | null
  message: string
}

export interface AssetImportPreview {
  rows: unknown[]
  issues: AssetImportIssue[]
  summary: Record<string, number>
}

export interface AssetImportCommitResult {
  assetCount: number
  assignmentCount: number
}

export interface CreateAssetInput {
  categoryId: string
  name: string
  assetTag?: string
  serialNumber?: string
  model?: string
  notes?: string
  purchaseDate?: string
  purchaseCost?: number
  currency?: Currency
  vendor?: string
  warrantyExpiry?: string
  departmentId?: string
  location?: string
}

// On an edit, a missing key keeps the field and `null` clears it. Only these
// five can be cleared; the server refuses `null` for the rest.
export type UpdateAssetInput = Partial<
  Omit<CreateAssetInput, "model" | "notes" | "vendor" | "location" | "warrantyExpiry">
> & {
  model?: string | null
  notes?: string | null
  vendor?: string | null
  location?: string | null
  warrantyExpiry?: string | null
}

/**
 * Required on retire and mark-lost. Retiring an asset is a write-off and
 * marking one lost is an accusation; neither should be possible without a
 * sentence saying why.
 */
export interface AssetLifecycleInput {
  note: string
  /** Decision 4: optional recovery priced where the facts are fresh. */
  recovery?: { amount: string; currency?: Currency; reason: string; kind?: AssetRecoveryKind }
}

export interface CreateAssetCategoryInput {
  code: string
  name: string
  requiresSerial?: boolean
  isConsumable?: boolean
  usefulLifeMonths?: number | null
}

export type UpdateAssetCategoryInput = Partial<Omit<CreateAssetCategoryInput, "code">>

export interface AssignAssetInput {
  employeeId: string
  conditionOut: AssetCondition
  issueNote?: string
}

export interface ReturnAssetInput {
  conditionIn: AssetCondition
  returnNote?: string
  /** Decision 4: optional recovery offered on a damaged return. */
  recovery?: { amount: string; currency?: Currency; reason: string; kind?: AssetRecoveryKind }
}

export interface SendAssetRepairInput {
  fault: string
  vendor?: string
  expectedBack?: string
  isWarranty?: boolean
}

export interface ReceiveAssetRepairInput {
  cost?: number
  currency?: Currency
  outcome?: string
  conditionAfter?: AssetCondition
}

export type SubmitAssetRequestInput =
  | { kind: "NEW_ITEM"; categoryId: string; quantity?: number; reason: string }
  | { kind: "REPAIR" | "RETURN"; assetId: string; reason: string }

export interface ApproveAssetRequestInput {
  note?: string
}

export interface RejectAssetRequestInput {
  note: string
}

export interface FulfilAssetRequestInput {
  assetId?: string
  note?: string
}

// ── OPERATING COSTS ───────────────────────────
// Hand-mirrored from server/src/modules/cost/*.ts and the Prisma
// CostCategory/CostCommitment/OperatingCost/CostAttachment models. Money is a
// string everywhere here — Prisma.Decimal serializes to its string form,
// never a number. `isOverdue` is a derived field computed server-side on
// every read (cost.derive.ts) — there is no stored overdue status, and this
// client never recomputes one.

export type CostStatus = "PENDING" | "PAID"

export interface CostCategory {
  id: string
  code: string
  name: string
}

/**
 * `category` is populated by `listCostCommitments` (which includes the
 * relation) and absent from `createCostCommitment`/`updateCostCommitment`,
 * which return the raw row.
 */
export interface CostCommitment {
  id: string
  categoryId: string
  category?: CostCategory
  label: string
  payee: string
  /** Null on purpose — rent and wifi are fixed, electricity and water are not. */
  amount: string | null
  currency: Currency
  dueDay: number | null
  startedOn: string
  /** Null means still running. A commitment is ended, never deleted. */
  endedOn: string | null
  notes: string | null
  createdAt: string
  updatedAt: string
}

export interface CostAttachment {
  id: string
  costId: string
  publicId: string
  fileName: string
  bytes: number
  format: string
  uploadedBy: string | null
  uploadedAt: string
}

/**
 * `category` and `commitment` are populated by `listCosts`/`getCost`, which
 * include both relations. `attachments` is populated by `getCost` only.
 * `isOverdue`: PENDING and past its `dueDate` — computed by the server on
 * every read, rendered as-is here, never recomputed.
 */
export interface CostBill {
  id: string
  categoryId: string
  category: CostCategory
  commitmentId: string | null
  commitment: CostCommitment | null
  label: string
  payee: string
  /** The month this bill is FOR, distinct from when it was paid. */
  periodMonth: number
  periodYear: number
  amount: string
  currency: Currency
  dueDate: string | null
  status: CostStatus
  paidAt: string | null
  paidBy: string | null
  paymentRef: string | null
  notes: string | null
  createdBy: string | null
  createdAt: string
  updatedAt: string
  isOverdue: boolean
  attachments?: CostAttachment[]
}

export interface CostCategoryTotal {
  categoryId: string
  categoryName: string
  /** Two currencies under one category are two rows, never one. */
  currency: Currency
  total: string
  paid: string
  outstanding: string
  billCount: number
}

export interface CostCurrencyTotal {
  currency: Currency
  total: string
  paid: string
  outstanding: string
}

export interface CostSummary {
  categories: CostCategoryTotal[]
  /**
   * One entry per currency present in the month — almost always just BDT.
   * Never a single scalar: adding a USD hosting bill to BDT rent produces a
   * figure that is not money in either currency, and this is the headline
   * number on the screen. Empty for a month with no bills.
   */
  totals: CostCurrencyTotal[]
  overdueCount: number
}

export interface CreateCostCategoryInput {
  code: string
  name: string
}

export type UpdateCostCategoryInput = Partial<Omit<CreateCostCategoryInput, "code">>

export interface CreateCommitmentInput {
  categoryId: string
  label: string
  payee: string
  amount?: number
  currency?: Currency
  dueDay?: number
  startedOn: string
  notes?: string
}

export interface UpdateCommitmentInput {
  label?: string
  payee?: string
  amount?: number | null
  currency?: Currency
  dueDay?: number | null
  notes?: string
  /** Ends the commitment. Never a delete — the bills it explains still exist. */
  endedOn?: string | null
}

export interface CreateCostInput {
  categoryId: string
  commitmentId?: string
  label: string
  payee: string
  periodMonth: number
  periodYear: number
  amount: number
  currency?: Currency
  dueDate?: string
  notes?: string
}

// The period a bill is FOR and the commitment it is linked to are set once,
// at creation — changing either after the fact is a different bill, not an
// edit of this one, so neither appears here.
export interface UpdateCostInput {
  categoryId?: string
  label?: string
  payee?: string
  amount?: number
  currency?: Currency
  dueDate?: string | null
  notes?: string
}

export interface PayCostInput {
  paidAt?: string
  paymentRef?: string
}

export interface CostImportIssue {
  rowNumber: number
  column: string | null
  message: string
}

export interface CostImportPreview {
  rows: unknown[]
  issues: CostImportIssue[]
  summary: Record<string, number>
}

export interface CostImportCommitResult {
  costCount: number
  paidCount: number
}

// ── USER ACCOUNTS ─────────────────────────────
// Hand-mirrored from server/src/modules/auth/user.service.ts. Account-level
// fields only — employment lives on EmployeeView, which /admin/employees
// owns. `employee` is null for the three administrative roles, which have no
// Employee row at all.

export interface UserAccount {
  id: string
  email: string
  role: Role
  /** false is the soft delete: locked out, row and history preserved. */
  isActive: boolean
  mustChangePassword: boolean
  createdAt: string
  employee: { id: string; employeeCode: string; fullName: string } | null
}

/** Narrower than Role: employee-tier accounts go through the Add-employee form. */
export interface CreateUserInput {
  email: string
  role: "SUPER_ADMIN" | "HR_ADMIN" | "FINANCE_OFFICER"
}

/** Result of sending a temporary password again. Shown once, like creation. */
export interface ResendInviteResult {
  id: string
  email: string
  temporaryPassword: string
}

export interface CreateUserResult {
  id: string
  email: string
  role: Role
  /** Shown once, never retrievable again. */
  temporaryPassword: string
}

// ── Reference data written from the Settings screens ──────────────────────
// Hand-mirrored from the server's Zod schemas, like every other type here.
// There is no shared package; that is deliberate.

export interface DepartmentInput {
  name: string
  costNature?: "DIRECT" | "ADMINISTRATIVE"
}

/** The whole `Shift` row. The server returns all of it since Project B. */
export interface Shift {
  id: string
  name: string
  startTime: string
  endTime: string
  breakMinutes: number
  graceMinutes: number
  /** 0=Sun … 6=Sat. `[5]` is Friday. */
  weeklyOffDays: number[]
  effectiveFrom: string | null
  effectiveTo: string | null
}

export interface ShiftInput {
  name: string
  startTime: string
  endTime: string
  breakMinutes?: number
  graceMinutes?: number
  weeklyOffDays?: number[]
}

/**
 * Every field optional and NO defaults applied — the server's update schema is
 * built from a defaults-free field set on purpose, so a PATCH writes only what
 * it carries. Sending a field here means intending to change it.
 */
export type ShiftUpdateInput = Partial<ShiftInput>

/**
 * Returned only when `weeklyOffDays` actually changed. Nothing else about a
 * shift rewrites history: `isLate` is decided at punch time and stored, while
 * weekly-off days are re-derived on every read.
 */
export interface ShiftImpact {
  affectedEmployees: number
  earliestAffectedDate: string | null
}

export interface ShiftWriteResult {
  shift: Shift
  impact?: ShiftImpact
}

export interface CreateLeaveTypeInput {
  code: string
  name: string
  annualQuota: number
  eligibleFor: EmploymentType[]
  isPaid?: boolean
  carryForwardPct?: number
  maxConsecutive?: number | null
  allowsBackdating?: boolean
  countsHolidays?: boolean
  accrualBasis?: LeaveAccrualBasis
  minServiceMonths?: number
  maxAccrual?: number | null
  allowsHalfDay?: boolean
}

/** `code` is immutable, and `statutory` is never settable through the API. */
export type UpdateLeaveTypeInput = Partial<Omit<CreateLeaveTypeInput, "code">>

// ── ACCOUNTING ──────────────────────────────────────────────────────
// Hand-mirrored from server/src/modules/accounting/accounting.types.ts and
// the Prisma models. No shared package, deliberately — keep these in step
// by hand when the server changes.

export type AccountType = "ASSET" | "LIABILITY" | "EQUITY" | "INCOME" | "EXPENSE"
export type AccountCashKind = "NONE" | "CASH" | "BANK"
export type JournalStatus = "DRAFT" | "PENDING_APPROVAL" | "POSTED" | "REVERSED"
export type JournalType = "OPENING" | "MANUAL" | "SYSTEM" | "REVERSAL" | "CLOSING"
export type PeriodStatus = "OPEN" | "CLOSED" | "LOCKED"
export type FinancialYearStatus = "OPEN" | "CLOSED"

export interface Account {
  id: string
  code: string
  name: string
  type: AccountType
  parentId: string | null
  isGroup: boolean
  cashKind: AccountCashKind
  isActive: boolean
  systemRole: string | null
  description: string | null
}

export interface AccountNode extends Omit<Account, "parentId"> {
  children: AccountNode[]
}

export interface CreateAccountInput {
  code: string
  name: string
  type: AccountType
  parentId?: string
  isGroup?: boolean
  cashKind?: AccountCashKind
  description?: string
}

export interface UpdateAccountInput {
  name?: string
  parentId?: string | null
  cashKind?: AccountCashKind
  isActive?: boolean
  description?: string | null
}

export interface Customer {
  id: string
  legalName: string
  billingAddress: string | null
  bin: string | null
  paymentDays: number
  salesAccountId: string | null
  createdAt: string
}

export interface Supplier {
  id: string
  name: string
  contactName: string | null
  contactPhone: string | null
  contactEmail: string | null
  bin: string | null
  paymentDays: number
  isActive: boolean
  createdAt: string
}

export interface VatCode {
  id: string
  code: string
  name: string
  ratePercent: string
  isActive: boolean
}

export type SupplierDocStatus = "DRAFT" | "APPROVED" | "REVERSED"

/**
 * Where a line's VAT rate came from (spec 2026-09-28 §1.6). CODE: the VAT
 * code's rate from Settings. MANUAL: a % typed on the line. Either way the
 * line keeps its VAT code.
 */
export type VatMethod = "CODE" | "MANUAL"

export interface SupplierBillLine {
  id: string
  description: string
  kind: "GOODS" | "SERVICE"
  amount: string
  sourceAmount: string | null
  vatCodeId: string
  vatMethod: VatMethod
  vatRatePercent: string | null
  vatAmount: string
}

/**
 * The one deal a bill belongs to now lives on the bill itself, not on each
 * line (Task 12) — `opportunityId` moved off `SupplierBillLine` onto here.
 */
export interface SupplierBill {
  id: string
  supplierId: string
  billNumber: string
  date: string
  dueDate: string
  currency: "BDT" | "USD"
  fxRateToBdt?: string | null
  status: SupplierDocStatus
  opportunityId: string
  createdBy?: string
  approvedBy?: string | null
  approvedAt?: string | null
  lines: SupplierBillLine[]
}

/**
 * `listSupplierBills` (`GET /api/supplier-bills`) uses an explicit Prisma
 * `select` that was never extended to include `opportunityId` or the
 * approval/send-back fields when those were added — narrower than the full
 * row `getSupplierBill`/`createSupplierBill`/`updateSupplierBill` return.
 * Kept as its own type rather than papering over the gap with optional
 * fields on `SupplierBill`.
 */
export interface SupplierBillListRow {
  id: string
  supplierId: string
  billNumber: string
  date: string
  dueDate: string
  currency: "BDT" | "USD"
  fxRateToBdt: string | null
  status: SupplierDocStatus
  createdBy: string
  lines: SupplierBillLine[]
}

/** How Finance paid the supplier. Mirrors the server's `SupplierPaymentMethod` enum. No Cash. */
export type SupplierPaymentMethod = "BANK_TRANSFER" | "CHEQUE" | "MOBILE_BANKING"

export interface SupplierPaymentAllocation {
  id: string
  billId: string
  amount: string
  amountUsd: string | null
  /** Only present when the payment is loaded through `reverseSupplierPayment` — the bill it settles, named. */
  bill?: { id: string; billNumber: string }
}

export interface SupplierPayment {
  id: string
  /** The payment voucher number, `PV-0001`. Made by the server. */
  number: string
  supplierId: string
  /** The one deal this payment belongs to (spec: every document belongs to one deal). */
  opportunityId: string
  date: string
  amount: string
  sourceAmount: string | null
  currency: "BDT" | "USD"
  fxRateToBdt: string | null
  reference: string | null
  /** Null only on a payment saved before the method existed. */
  paymentMethod: SupplierPaymentMethod | null
  bankName: string | null
  status: SupplierDocStatus
  approvedBy: string
  approvedAt: string
  /** Set only once a Super Admin reverses this payment. */
  reversedBy: string | null
  reversedAt: string | null
  reversalReason: string | null
  createdBy: string
  allocations: SupplierPaymentAllocation[]
  /** Only present on `createSupplierPayment`'s response (`name` only) and
   *  `reverseSupplierPayment`'s (`id` and `name`) — list/get do not include it. */
  supplier?: { id?: string; name: string }
}

export interface SupplierCreditNoteLine {
  id: string
  billLineId: string
  amount: string
  vatAmount: string
}

export interface SupplierCreditNote {
  id: string
  billId: string
  supplierId: string
  date: string
  reason: string
  status: SupplierDocStatus
  approvedBy: string | null
  approvedAt: string | null
  rejectionNote: string | null
  /** Always null in practice: a supplier credit note can never be sent back
   *  (design doc, "Approval"; `DealSendBackKind` excludes both credit-note
   *  kinds). Kept for shape parity with the bill/invoice it fixes. */
  sentBackBy: string | null
  sentBackAt: string | null
  createdBy: string
  lines: SupplierCreditNoteLine[]
}

export type AgeingBucket = "Not due" | "1-30" | "31-60" | "61-90" | "Over 90"

export interface SupplierAgeingRow {
  billId: string
  label: string
  supplierId: string
  supplierName: string
  dealId: string
  dealSerial: string
  dueDate: string
  outstanding: string
  bucket: AgeingBucket
}

export interface SupplierControlTieOut {
  subledgerTotal: string
  glBalance: string
  ties: boolean
}

/* -------------------------------------------------------------------------- */
/* Receivables & payables, Phase 3a (Selling) and Phase 3b (Earned revenue)    */
/* -------------------------------------------------------------------------- */

export type SaleLineKind = "GOODS" | "SERVICE"
export type CustomerPoStatus = "OPEN" | "COMPLETE" | "CANCELLED"
export type ReceivableDocStatus = "DRAFT" | "APPROVED" | "REVERSED"

export interface CustomerPoLine {
  id: string
  description: string
  kind: SaleLineKind
  quantity: string
  unitPrice: string
  amount: string
  vatCodeId: string
  vatMethod: VatMethod
  vatRatePercent: string | null
  vatCode: VatCode
  order: number
  /** Draft and approved invoice lines, for working out what is left to invoice. */
  invoiceLines: Array<{ amount: string }>
}
export interface CustomerPo {
  id: string
  serial: string
  customerPoNumber: string
  date: string
  invoiceTo: string | null
  status: CustomerPoStatus
  cancelReason: string | null
  createdBy: string
  customer: { id: string; legalName: string }
  opportunity: { id: string; serial: string; name: string }
  lines: CustomerPoLine[]
}
export interface PrefillLine { description: string; kind: "GOODS"; quantity: string; unitPrice: string | null }

export interface InvoiceablePo {
  id: string
  serial: string
  customerPoNumber: string
  customer: { id: string; legalName: string }
  opportunity: { id: string; serial: string; name: string }
  lines: Array<{
    id: string
    description: string
    kind: SaleLineKind
    amount: string
    vatCodeId: string
    vatMethod: VatMethod
    vatRatePercent: string | null
    remaining: string
  }>
}
export interface InvoiceLine {
  id: string
  poLineId: string
  description: string
  amount: string
  vatCodeId: string
  vatMethod: VatMethod
  vatRatePercent: string | null
  vatAmount: string
  poLine: { kind: SaleLineKind }
  vatCode: VatCode
}
export interface Invoice {
  id: string
  invoiceNumber: string
  date: string
  dueDate: string
  status: ReceivableDocStatus
  createdBy: string
  customer: { id: string; legalName: string }
  po: { id: string; serial: string; customerPoNumber: string; invoiceTo?: string | null; opportunity: { id: string; serial: string; name: string } }
  lines: InvoiceLine[]
}

/** How the customer paid. Mirrors the server's `ReceiptPaymentMethod` enum. */
export type ReceiptPaymentMethod = "CASH" | "BANK_TRANSFER" | "CHEQUE" | "MOBILE_BANKING"

export interface Receipt {
  id: string
  /** The money receipt number, `MR-0001`. Made by the server. */
  number: string
  /** The one deal this receipt belongs to (spec: every document belongs to one deal). */
  opportunityId: string
  date: string
  amount: string
  reference: string | null
  /** Null only on a receipt saved before the method existed. */
  paymentMethod: ReceiptPaymentMethod | null
  bankName: string | null
  status: ReceivableDocStatus
  approvedBy: string
  approvedAt: string
  /** Set only once a Super Admin reverses this receipt. */
  reversedBy: string | null
  reversedAt: string | null
  reversalReason: string | null
  createdBy: string
  vdsAmount: string
  vdsCertificateRef: string | null
  vdsCertificateDate: string | null
  aitAmount: string
  aitCertificateRef: string | null
  aitCertificateDate: string | null
  customer: { id: string; legalName: string }
  allocations: Array<{ id: string; receiptId: string; invoiceId: string; amount: string; createdAt: string; invoice: { id: string; invoiceNumber: string } }>
}

export interface CustomerCreditNote {
  id: string
  date: string
  reason: string
  status: ReceivableDocStatus
  createdBy: string
  invoice: { id: string; invoiceNumber: string }
  customer: { id: string; legalName: string }
  lines: Array<{ id: string; invoiceLineId: string; amount: string; vatAmount: string }>
}

export interface CustomerAgeingRow {
  invoiceId: string
  label: string
  customerId: string
  customerName: string
  dealId: string | null
  dealSerial: string | null
  dueDate: string
  outstanding: string
  bucket: AgeingBucket
}
export interface CustomerTieOut { subledgerTotal: string; glBalance: string; ties: boolean }

export interface StatementEntry {
  date: string
  kind: "Opening balance" | "Invoice" | "Receipt" | "Credit note"
  reference: string
  debit: string | null
  credit: string | null
  balance: string
}
export interface CustomerStatement {
  customer: { legalName: string; billingAddress: string | null; bin: string | null }
  from: string
  to: string
  openingBalance: string
  entries: StatementEntry[]
  closingBalance: string
}

/* -------------------------------------------------------------------------- */
/* Deal Money (deal-money-simplify)                                           */
/* -------------------------------------------------------------------------- */
// Hand-mirrored from server/src/modules/dealMoney/*.ts. No shared package,
// deliberately — keep these in step by hand.

/**
 * A customer credit note as it appears nested under a deal's invoice
 * (`invoice.creditNotes`, from `dealMoney.types.ts`'s `DEAL_INVOICE_INCLUDE`
 * — `{ include: { lines: true } }`, so no `invoice`/`customer` relation,
 * since the parent invoice is already known). Distinct from
 * `CustomerCreditNote` above, which is shaped for the standalone
 * `/api/customer-credit-notes` endpoints and does carry those.
 */
export interface DealMoneyCustomerCreditNote {
  id: string
  invoiceId: string
  customerId: string
  date: string
  reason: string
  status: ReceivableDocStatus
  approvedBy: string | null
  approvedAt: string | null
  rejectionNote: string | null
  sentBackBy: string | null
  sentBackAt: string | null
  createdBy: string
  lines: Array<{ id: string; creditNoteId: string; invoiceLineId: string; amount: string; vatAmount: string }>
}

/**
 * An invoice as it appears in the Money section: the same shape as
 * `Invoice` above (`DEAL_INVOICE_INCLUDE` extends `INVOICE_INCLUDE`, which
 * carries no `select`, so every `Invoice` scalar column comes back), plus
 * the approval / send-back fields `Invoice` above never carried, and the
 * allocations (approved receipts only, amount only) and credit notes the
 * Money section's numbers are worked out from. Same treatment as
 * `DealMoneyCustomerCreditNote` above and `DealMoneySupplierBill` below —
 * the base `Invoice` type stays as it was (out of this task's scope), these
 * fields are added here instead, where the Money section actually reads them.
 */
export interface DealMoneyInvoice extends Invoice {
  /** Who last saved this draft; null until it is edited after creation.
   *  That person cannot approve it, the same as `createdBy`. */
  updatedBy: string | null
  approvedBy: string | null
  approvedAt: string | null
  rejectionNote: string | null
  sentBackBy: string | null
  sentBackAt: string | null
  /**
   * The name behind `sentBackBy`, resolved server-side
   * (`server/src/utils/actors.ts`'s `resolveActors`) since that column is a
   * bare user id with no Prisma relation. Null when the invoice has never
   * been sent back, or when the account behind the id no longer exists.
   */
  sentBackByUser: { id: string; email: string; fullName: string | null } | null
  /** Approved payments only, oldest first. `receipt` is missing from an older server. */
  allocations: Array<{
    amount: string
    receipt?: { id: string; number: string; date: string; paymentMethod: ReceiptPaymentMethod | null }
  }>
  creditNotes: DealMoneyCustomerCreditNote[]
}

/**
 * A supplier bill as it appears in the Money section (`DEAL_BILL_INCLUDE`):
 * its own lines, its supplier, its payment allocations (approved payments
 * only, amount only) and its credit notes — a different, richer shape than
 * `SupplierBill`/`SupplierBillListRow` above, which serve the bill create /
 * edit / list screens.
 */
export interface DealMoneySupplierBill {
  id: string
  supplierId: string
  billNumber: string
  date: string
  dueDate: string
  currency: "BDT" | "USD"
  fxRateToBdt: string | null
  status: SupplierDocStatus
  approvedBy: string | null
  approvedAt: string | null
  opportunityId: string
  rejectionNote: string | null
  sentBackBy: string | null
  sentBackAt: string | null
  /**
   * The name behind `sentBackBy`, resolved server-side
   * (`server/src/utils/actors.ts`'s `resolveActors`), same treatment as
   * `DealMoneyInvoice.sentBackByUser`. Null when the bill has never been
   * sent back, or when the account behind the id no longer exists.
   */
  sentBackByUser: { id: string; email: string; fullName: string | null } | null
  createdBy: string
  /** Who last saved this draft; null until it is edited after creation.
   *  That person cannot approve it, the same as `createdBy`. */
  updatedBy: string | null
  supplier: { id: string; name: string }
  lines: SupplierBillLine[]
  /** Approved payments only, oldest first. `payment` is missing from an older server. */
  allocations: Array<{
    amount: string
    amountUsd: string | null
    payment?: { id: string; number: string; date: string; paymentMethod: SupplierPaymentMethod | null; currency: "BDT" | "USD" }
  }>
  creditNotes: SupplierCreditNote[]
}

export interface DealMoneyNumbers {
  sold: string
  stillOwed: string
  /** Null for anyone who cannot see cost (`canSeeCost` false) — never "0.00". */
  cost: string | null
  profit: string | null
}

export interface DealMoneyProductLine {
  id: string
  product: string
  model: string | null
  quantity: number | null
  supplier: { id: string; name: string } | null
}

/**
 * A deal whose money is recorded in this app (Won on or after go-live).
 * Mirrors `server/src/modules/dealMoney/dealMoney.types.ts`'s
 * `DealMoneyRecorded`.
 *
 * `bills` and `supplierPayments` are null, not empty arrays, for a viewer
 * who cannot see cost (`canSeeCost` false) — the server skips those queries
 * entirely rather than hiding a real empty result.
 */
export interface DealMoneyRecorded {
  moneyAllowed: true
  deal: {
    id: string
    serial: string
    name: string
    /** Which department the Opportunity belongs to. */
    track: SalesTrack
    customer: { id: string; legalName: string; billingAddress: string | null; paymentDays: number } | null
  }
  canSeeCost: boolean
  canEdit: boolean
  numbers: DealMoneyNumbers
  pos: CustomerPo[]
  bills: DealMoneySupplierBill[] | null
  /** `allocations[].bill` is always populated here (`DEAL_PAYMENT_INCLUDE`); `supplier` is always absent. */
  supplierPayments: SupplierPayment[] | null
  invoices: DealMoneyInvoice[]
  receipts: Receipt[]
  productLines: DealMoneyProductLine[]
}

/**
 * A deal whose money is not recorded in this app: not Won, or Won before
 * go-live. It carries no numbers and no documents at all, so the page shows
 * one sentence instead of a row of zeros. Mirrors the server's
 * `DealMoneyNotRecorded`.
 */
export interface DealMoneyNotRecorded {
  moneyAllowed: false
  notRecordedReason: "NOT_WON" | "WON_BEFORE_GO_LIVE"
  /** `SALES_GO_LIVE`, YYYY-MM-DD. */
  goLiveDate: string
  deal: { id: string; serial: string; name: string; track: SalesTrack }
}

/** The deal Money section's one payload, shown on both the deal page's
 *  Money section and the standalone deal money page. */
export type DealMoney = DealMoneyRecorded | DealMoneyNotRecorded

/** One row of the Deals Won list (`dealMoney.list.ts`'s `listDealMoney`). */
export interface DealMoneyListRow {
  id: string
  serial: string
  name: string
  customerName: string | null
  sold: string
  cost: string
  profit: string
  stillOwed: string
  /** Draft invoices, bills and credit notes waiting on this deal. */
  waiting: number
}

export interface DealMoneyListResult {
  rows: DealMoneyListRow[]
  total: number
}

/** Every kind of draft document the Waiting-for-approval queue can list. */
export type DealApprovalKind = "INVOICE" | "SUPPLIER_BILL" | "CUSTOMER_CREDIT_NOTE" | "SUPPLIER_CREDIT_NOTE"

/**
 * Narrower than `DealApprovalKind`: `dealMoney.sendBack.ts` refuses both
 * credit-note kinds (neither has an update or delete path, so a sent-back
 * credit note could never be fixed or re-approved), and the route itself
 * rejects them before the service runs.
 */
export type DealSendBackKind = "INVOICE" | "SUPPLIER_BILL"

export interface WaitingForApprovalRow {
  kind: DealApprovalKind
  id: string
  number: string
  dealId: string
  dealSerial: string
  party: string
  amount: string
  preparedBy: string
  preparedAt: string
  /**
   * The VAT rates a person typed by hand on this draft's lines, 2 decimals,
   * lowest first, no repeats. Empty when every line used a VAT code
   * (spec 2026-09-28 §1.6).
   */
  typedVatRates: string[]
}

/**
 * Not a VAT return — the app records VAT, it does not file it
 * (`dealMoney.vatSummary.ts`).
 */
export interface DealVatSummary {
  onInvoices: string
  onBills: string
  difference: string
  withheldByCustomers: string
  /** VAT on approved invoice lines whose rate was typed by hand, in the range. */
  typedOnInvoices: string
  /** The same for approved supplier bill lines. */
  typedOnBills: string
}

export interface AccountingPeriod {
  id: string
  financialYearId: string
  year: number
  month: number
  startDate: string
  endDate: string
  status: PeriodStatus
  closedBy: string | null
  closedAt: string | null
  reopenedBy: string | null
  reopenedAt: string | null
  reopenReason: string | null
}

export interface FinancialYear {
  id: string
  name: string
  startDate: string
  endDate: string
  status: FinancialYearStatus
  closedBy: string | null
  closedAt: string | null
  periods: AccountingPeriod[]
}

export interface JournalLine {
  id: string
  accountId: string
  account: { id: string; code: string; name: string; type: AccountType }
  debit: string
  credit: string
  narration: string | null
  departmentId: string | null
  employeeId: string | null
  sourceCurrency: Currency | null
  sourceAmount: string | null
  fxRateToBdt: string | null
  sortOrder: number
}

export interface JournalAttachment {
  id: string
  fileName: string
  bytes: number
  format: string
  uploadedAt: string
}

/** Who did something, resolved to a name. Mirrors server/src/utils/actors.ts. */
export interface ActorName {
  id: string
  email: string
  fullName: string | null
}

export interface Journal {
  id: string
  journalNo: string
  date: string
  periodId: string
  period: { id: string; year: number; month: number; status: PeriodStatus }
  type: JournalType
  status: JournalStatus
  narration: string
  reference: string | null
  sourceModule: string | null
  sourceRefId: string | null
  sourceEvent: string | null
  createdBy: string
  createdAt: string
  submittedBy: string | null
  submittedAt: string | null
  approvedBy: string | null
  approvedAt: string | null
  /**
   * The three actor columns above are bare user ids — there is no relation
   * behind them server-side, so a name has to be resolved separately. Only
   * the single-journal endpoint sends these; the register does not, and
   * does not show them.
   */
  createdByUser?: ActorName | null
  submittedByUser?: ActorName | null
  approvedByUser?: ActorName | null
  postedAt: string | null
  rejectionNote: string | null
  reversesId: string | null
  reversalReason: string | null
  lines: JournalLine[]
  attachments: JournalAttachment[]
}

/** What the editor sends. Amounts are decimal strings; omit the unused side. */
export interface JournalLineInput {
  accountId: string
  debit?: string
  credit?: string
  narration?: string | null
  departmentId?: string | null
  employeeId?: string | null
}

export interface CreateJournalInput {
  date: string
  type?: "MANUAL" | "OPENING"
  narration: string
  reference?: string | null
  lines: JournalLineInput[]
}

export type UpdateJournalInput = Partial<Omit<CreateJournalInput, "type">>

export interface JournalQuery {
  from?: string
  to?: string
  accountId?: string
  status?: JournalStatus
  type?: JournalType
  sourceModule?: string
  departmentId?: string
  employeeId?: string
  q?: string
  page?: number
  pageSize?: number
}

export interface JournalPage {
  rows: Journal[]
  total: number
}

export interface LedgerRow {
  journalId: string
  journalNo: string
  date: string
  narration: string
  lineNarration: string | null
  reference: string | null
  sourceModule: string | null
  debit: string
  credit: string
  runningBalance: string
}

export interface LedgerResult {
  account: { id: string; code: string; name: string; type: AccountType }
  from: string
  to: string
  openingBalance: string
  rows: LedgerRow[]
  totalDebit: string
  totalCredit: string
  closingBalance: string
}

export interface TrialBalanceRow {
  accountId: string
  code: string
  name: string
  type: AccountType
  openingDebit: string
  openingCredit: string
  periodDebit: string
  periodCredit: string
  closingDebit: string
  closingCredit: string
}

export interface TrialBalanceResult {
  from: string
  to: string
  rows: TrialBalanceRow[]
  totals: {
    openingDebit: string
    openingCredit: string
    periodDebit: string
    periodCredit: string
    closingDebit: string
    closingCredit: string
  }
  isBalanced: boolean
}

// -- FINANCIAL STATEMENTS --------------------------------------------
// Hand-mirrored from server/src/modules/statements/statements.types.ts.
// No shared package, deliberately � keep these in step by hand.

export interface StatementPeriod {
  from: string
  to: string
  /** "July 2026" � the server labels it so the client need not re-derive it. */
  label: string
}

export interface BreakdownRow {
  accountId: string
  code: string
  name: string
  current: string
  comparative: string
}

export interface StatementLine {
  key: string
  label: string
  code: string | null
  current: string
  comparative: string
  kind: "LINE" | "SUBTOTAL" | "DERIVED"
  breakdown: BreakdownRow[]
}

export interface PnlResult {
  period: StatementPeriod
  comparative: StatementPeriod
  lines: StatementLine[]
  netProfit: { current: string; comparative: string }
}

export interface PositionSection {
  heading: string
  lines: StatementLine[]
  subtotal: { current: string; comparative: string }
}

export interface PositionResult {
  period: StatementPeriod
  comparative: StatementPeriod
  assets: PositionSection[]
  totalAssets: { current: string; comparative: string }
  equityAndLiabilities: PositionSection[]
  totalEquityAndLiabilities: { current: string; comparative: string }
  balances: boolean
}

export interface EquityColumn {
  accountId: string
  code: string
  name: string
}

export interface EquityRow {
  label: string
  /** Keyed by accountId, matching `columns`. */
  values: Record<string, string>
  total: string
  kind: "OPENING" | "MOVEMENT" | "PROFIT" | "CLOSING"
}

/** No comparative � the statement carries its own opening and closing. */
export interface EquityResult {
  period: StatementPeriod
  columns: EquityColumn[]
  rows: EquityRow[]
}

/** The shape of the 409 body when the trial balance does not agree. */
export interface UnbalancedDetails {
  debitTotal: string
  creditTotal: string
  difference: string
  to: string
}

export interface CashFlowRow { key: string; label: string; current: string; comparative: string; isSubtotal?: boolean }
export interface CashFlowResult { period: StatementPeriod; comparativePeriod: StatementPeriod; operating: CashFlowRow[]; investing: CashFlowRow[]; financing: CashFlowRow[]; summary: CashFlowRow[] }
export interface NoteRow { accountId: string; code: string; name: string; current: string; comparative: string }
export interface StatementNoteView { ref: string; title: string; body: string | null; rows: NoteRow[]; total: string | null; totalComparative: string | null }
export interface NotesResult { period: StatementPeriod; comparativePeriod: StatementPeriod; notes: StatementNoteView[] }
export interface AnnexureRow { accountId: string; particulars: string; rate: string | null; costOpening: string; costAddition: string; costClosing: string; depOpening: string; depCharged: string; depClosing: string; writtenDownValue: string }
export interface AnnexureResult { period: StatementPeriod; rows: AnnexureRow[]; total: Omit<AnnexureRow, "accountId" | "particulars" | "rate"> }
export interface PolicyNote { id: string; ref: string; title: string; body: string; sortOrder: number; updatedBy: string | null; updatedAt: string; createdAt: string }

// ── DEPRECIATION & ASSET VALUE ─────────────────
// Hand-mirrored from server/src/modules/depreciation/* and
// server/src/modules/asset/asset.value.ts.

export type DepreciationRunStatus = "DRAFT" | "POSTED" | "REVERSED"

export interface DepreciationRunCharge {
  id: string
  assetId: string
  amount: string
  openingBookValue: string
  rate: string
  months: number
  asset?: { assetTag: string; name: string; categoryName?: string }
}

export interface DepreciationRunDetail {
  id: string
  runNo: string
  year: number
  month: number
  status: DepreciationRunStatus
  journalId: string | null
  journal?: { journalNo: string } | null
  createdBy: string
  createdAt: string
  postedBy: string | null
  postedAt: string | null
  reversedBy: string | null
  reversedAt: string | null
  charges: DepreciationRunCharge[]
}

export interface DepreciationRunSummary {
  id: string
  runNo: string
  year: number
  month: number
  status: DepreciationRunStatus
  journalId: string | null
  chargeCount: number
  total: string
}

export interface DepreciationPreflightItem {
  code: string
  message: string
}

export interface DepreciationPreflight {
  blockers: DepreciationPreflightItem[]
  warnings: DepreciationPreflightItem[]
  ok: boolean
}

export type AssetValueRowStatus = "VALUED" | "UNKNOWN" | "NOT_CAPITALISED"

export interface AssetValueRow {
  assetId: string
  assetTag: string
  name: string
  categoryName: string
  currency: Currency
  purchaseCost: string | null
  accumulated: string | null
  bookValue: string | null
  status: AssetValueRowStatus
}

export interface AssetValueTotal {
  currency: Currency
  purchaseCost: string
  accumulated: string
  bookValue: string
}

export interface AssetValueReport {
  rows: AssetValueRow[]
  totals: AssetValueTotal[]
  asOf: string
}

// ── ASSET RECOVERIES & EXIT CHECKLIST ─────────
// Hand-mirrored from server/src/modules/asset/asset.recoveries.ts and
// server/src/modules/asset/asset.exit.ts.

export type AssetRecoveryKind = "NOT_RETURNED" | "DAMAGED" | "LOST"
export type AssetRecoveryStatus = "PENDING" | "RECOVERED" | "WAIVED"

export interface AssetRecovery {
  id: string
  assetId: string
  employeeId: string
  assignmentId: string | null
  kind: AssetRecoveryKind
  amount: string
  currency: Currency
  reason: string
  status: AssetRecoveryStatus
  waivedBy: string | null
  waivedAt: string | null
  waiverReason: string | null
  adjustmentId: string | null
  settlementId: string | null
  createdBy: string
  createdAt: string
  updatedAt: string
  asset?: { assetTag: string; name: string; category?: { name: string } }
  adjustment?: { payslip?: { payslipNo: string } | null } | null
  settlement?: { settlementNo: string } | null
}

export interface CreateRecoveryInput {
  assetId: string
  employeeId: string
  assignmentId?: string
  kind?: AssetRecoveryKind
  amount: string
  currency?: Currency
  reason: string
}

export interface UpdateRecoveryInput {
  amount?: string
  currency?: Currency
  reason?: string
}

export interface ExitChecklistOpenAssignment {
  assignmentId: string
  assetId: string
  assetTag: string
  assetName: string
  categoryName: string
  assignedAt: string
  conditionOut: string
  acknowledgedAt: string | null
}

export interface ExitChecklist {
  employeeId: string
  openAssignments: ExitChecklistOpenAssignment[]
  pendingRecoveries: AssetRecovery[]
  hasOutstanding: boolean
}

// ── EMAIL DISPATCH LOG ────────────────────────

/**
 * One attempted send. Hand-mirrored from the server's `DispatchItem` —
 * client and server share no validation package, so this is duplicated
 * deliberately and kept in sync by hand.
 *
 * Three states, not two: `sentAt` set means the mail server accepted it,
 * `error` set means it refused, and both null means the process died before
 * the send resolved. A boolean could not tell the last from the first.
 */
export interface EmailDispatch {
  id: string
  to: string
  kind: string
  subject: string
  entity: string | null
  entityId: string | null
  /** The mail server accepted it. NOT proof a person received it. */
  sentAt: string | null
  error: string | null
  createdAt: string
}

export interface EmailDispatchPage {
  items: EmailDispatch[]
  nextCursor: string | null
}

// ── SALES: OPPORTUNITIES, COMMENTS, TARGETS, DASHBOARD ────────────────────
// Hand-mirrored from server/src/modules/sales/sales.types.ts. There is no
// shared package between the two projects and that is deliberate, so a drift
// here surfaces as a runtime undefined rather than a type error. Read the two
// files side by side when changing either.

export type SalesTrack = "NETWORKING" | "SOFTWARE_DEVELOPMENT"

export type OpportunityStatus = "ONGOING" | "WON" | "LOST" | "CANCELLED"

/**
 * Each stage is defined by who the deal is waiting on, which is what makes it
 * actionable rather than decorative. Meaningful only while the status is
 * ONGOING; on close it freezes at whatever it was, and the interface reads it
 * in the past tense — "Lost, at Bid & Submission".
 */
export type OpportunityStage =
  // The Technical Stage. `lib/api/sales/stages.ts` says which track may use
  // which; the union only holds the values.
  | "ON_DECK"
  | "DISCOVERY_QUALIFICATION"
  | "REQUIREMENT_GATHERING"
  | "SOLUTIONING"
  | "BRD_SRS"
  | "DEMO_POC"
  | "BID_SUBMISSION"
  | "PROPOSAL_SUBMISSION"
  | "TECHNICAL_WIN"
  | "TECHNICAL_LOSS"

/**
 * Where the customer is in buying (spec 2026-11-05). It sits next to
 * `OpportunityStage`, which is the work we do. A hand copy of the server's
 * `SalesStage` enum; `lib/api/sales/sales-stages.ts` says which belongs to
 * which track.
 */
export type SalesStage =
  | "PENDING_INITIAL_MEETING"
  // Networking
  | "AWARENESS"
  | "RESEARCH_AND_INTERNAL_EDUCATION"
  | "BUDGET_AND_TIMING_DETERMINATION"
  | "PROJECT_FUNDED_AND_KICKED_OFF"
  | "SOLUTION_SHARED_COMPETITIVE_POSITION"
  | "SOLUTION_FRONT_RUNNER"
  | "RECOMMENDATION_TO_FUND"
  | "DECISION_TO_FUND"
  | "PURCHASE_ORDER_RECEIVED"
  // Software
  | "NEED_UNDERSTOOD"
  | "CUSTOMER_IS_COMPARING_OPTIONS"
  | "BUDGET_AND_TIMING_KNOWN"
  | "PROJECT_FUNDED_AND_SCOPE_AGREED"
  | "WE_ARE_ONE_OF_THE_OPTIONS"
  | "WE_ARE_THE_FAVOURITE"
  | "RECOMMENDATION_TO_BUY"
  | "DECISION_TO_BUY"
  | "WORK_ORDER_RECEIVED"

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
  /** Null means nobody has costed this line. Never render it as zero. */
  unitValue: string | null
  lineValue: string | null
  /** The profit as a percentage of `lineValue`, "-100.00" to "100.00". Null is "no margin yet". */
  marginPercent: string | null
  /** `lineValue` times `marginPercent`, worked out by the server. Null when either is missing — never "0.00". */
  marginAmount: string | null
  description: string | null
  order: number
  /** Who we will buy this product from. Optional while the deal is open,
      required on every line before it can be marked Won. */
  supplier: { id: string; name: string } | null
  createdAt: string
  updatedAt: string
}

/** One price we sent the customer (owner, 2026-10-13). Mirrors server. */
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

/** What a new quote sends. */
export interface QuoteBody {
  amount: string
  quotedOn: string
  reference?: string | null
  note?: string | null
}

/** The forecast groups (owner, 2026-12-20). Mirrors server sales.forecast.ts. */
export type ForecastKey = "PIPELINE" | "BEST_CASE" | "COMMIT" | "NOT_SET"
export interface ForecastGroup {
  count: number
  /** Null when nothing in the group has a price. Never shown as zero. */
  value: string | null
  unpricedCount: number
}
export type ForecastTotals = Record<ForecastKey, ForecastGroup>

export type SaleType = "PRODUCT" | "PROJECT"

export interface WonSaleRow {
  opportunityId: string
  serial: string
  name: string
  salesAccountName: string
  track: SalesTrack
  saleType: SaleType | null
  ownerName: string
  wonOn: string | null
  value: string | null
  project: ProjectListRow | null
  delivery: { delivered: number; total: number } | null
}

export interface OpportunitySummary {
  saleType: SaleType | null
  id: string
  serial: string
  salesAccountId: string
  salesAccountName: string
  name: string
  track: SalesTrack
  /** Null means unpriced. The deal value, and the only figure that counts. */
  amount: string | null
  currency: string
  /** The deal's margin: its products' margins added up by the server. Null when no product carries one — never "0.00". */
  marginAmount: string | null
  /** Products whose margin cannot be worked out: no Total price, or no percentage. */
  unmarginedLineCount: number
  expectedCloseDate: string | null
  /** The day the quote is planned to go out, YYYY-MM-DD. A reminder only (owner, 2026-11-02). */
  expectedQuoteOn: string | null
  /** Set once the quotation or proposal has gone out: it is then in the funnel. */
  offeredOn: string | null
  oemAccountManager: string | null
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
  /** The task that is the next step, and who does it. Null for a step saved before it was a task. */
  nextStepTask: { id: string; personName: string } | null
  /** What the customer needs, and the account's challenge behind it. */
  need: { text: string; challengeId: string | null } | null
  ownerEmployeeId: string
  ownerName: string
  wonByEmployeeId: string | null
  lastActivityAt: string
  createdAt: string
  updatedAt: string
  lines: OpportunityLineSummary[]
  /** Sum of the priced lines only. */
  /** Every price we sent, newest first. Once there is one, `amount` is the first one's amount. */
  quotes: OpportunityQuoteView[]
  lineTotal: string
  unpricedLineCount: number
  /**
   * True only when at least one line carries a value and the total differs
   * from the deal value. The interface says so and offers one button; it
   * never synchronises on its own.
   */
  amountDiffersFromLines: boolean
  /** The Project started from this Won Opportunity (ADR 0005), at most one. */
  project: { id: string; serial: string; name: string; status: ProjectStatus } | null
  /** Whether the requirement includes software. Null until answered, and the
      Hand-over is offered only once it is Yes (spec §2.5). */
  softwareNeeded: boolean | null
  /** The Hand-over link (spec §2.5). Exactly one of the two is set. */
  handedOverFrom: { id: string; serial: string; name: string } | null
  handedOverTo: { id: string; serial: string; name: string } | null
  /** Whether this viewer may change the deal. Decided by the server: the
      directory is shared, so seeing one and working it are different. */
  canManage: boolean
  /** May this viewer edit or delete the latest quote: the owner or a Sales Admin. */
  canEditQuotes: boolean
}

export interface OpportunityPage {
  items: OpportunitySummary[]
  nextCursor: string | null
}

export interface CreateOpportunityBody {
  salesAccountId: string
  name: string
  track: SalesTrack
  amount?: string
  expectedCloseDate?: string
  oemAccountManager?: string
  ownerEmployeeId?: string
  /** Adds the owner as a collaborator in the same action when they lack access. */
  addAssignment?: boolean
  /** The meeting it came out of, when made from that meeting's minutes. */
  meetingId?: string
  need: NeedBody
  nextStep: string
  nextStepDueOn: string
  brief?: Partial<OpportunityBrief>
  contactIds?: string[]
  expectedQuoteOn?: string
  /** Products with a quantity, or the names of modules. */
  items?: { name: string; quantity?: number; description?: string }[]
}

export interface UpdateOpportunityBody {
  name?: string
  track?: SalesTrack
  amount?: string | null
  expectedCloseDate?: string | null
  /** The day the quote is planned to go out. Null clears it. */
  expectedQuoteOn?: string | null
  oemAccountManager?: string | null
  ownerEmployeeId?: string
  addAssignment?: boolean
  need?: NeedBody
  nextStep?: string
  nextStepDueOn?: string
  brief?: Partial<OpportunityBrief>
  contactIds?: string[]
  meetingId?: string | null
}

/** One stage an Opportunity reached. A day nobody knows is null. Mirrors server sales.types.ts. */
export interface StageDateRow {
  id: string | null
  stage: string
  reachedOn: string | null
  isCurrent: boolean
}
export interface StageDates {
  technical: StageDateRow[]
  sales: StageDateRow[]
  canEdit: boolean
}

/** One Opportunity read on its own page. */
export type BriefReplaceKind = "NEW" | "REPLACING" | "ADDING"
export type BriefWorkKind = "NEW_APP" | "CHANGE_APP" | "REPLACE_APP"
export type BriefCurrentTool = "PAPER_OR_EXCEL" | "OTHER_SOFTWARE" | "NOTHING"
export type BriefPlatform = "WEB" | "MOBILE" | "BOTH"

/** The questions about the job. Null always means "Not known yet". */
export interface OpportunityBrief {
  // Networking
  replaceKind: BriefReplaceKind | null
  mustInstall: boolean | null
  brandWanted: string | null
  // Software
  workKind: BriefWorkKind | null
  currentTool: BriefCurrentTool | null
  userCount: number | null
  platform: BriefPlatform | null
  mustConnect: boolean | null
  connectTo: string | null
  /** YYYY-MM-DD. */
  goLiveOn: string | null
}

export interface OpportunityContact {
  id: string
  name: string
  designation: string | null
  phone: string | null
  email: string | null
  isChampion: boolean
  isEconomicBuyer: boolean
}

/** One of the account's challenges, or words. `asNew` writes another challenge in place of changing the words. */
export type NeedBody = { challengeId: string } | { text: string; asNew?: boolean }

export interface ChangeNextStepBody {
  nextStep?: string | null
  nextStepDueOn?: string | null
  /** REPLACE starts another job and leaves the old one open in Tasks. */
  mode?: "EDIT" | "REPLACE"
  done?: true
  doneOn?: string
  outcome?: string
  next?: NextTaskBody
  /** Set when it is changed during a Saturday meeting. */
  funnelMeetingId?: string
}

export interface OpportunityDetail extends OpportunitySummary {
  /** The day money starts being recorded, YYYY-MM-DD. */
  salesGoLive: string
  brief: OpportunityBrief
  /** The people we are talking to. */
  contacts: OpportunityContact[]
  fromMeeting: { id: string; title: string } | null
  /** Other challenges of the account that name this Opportunity. */
  alsoFor: { id: string; text: string }[]
}

/** The numbers on the account lists, one entry per account id (owner, 2026-12-31). */
export interface AccountListFacts {
  openDealCount: number
  /** Null when no open deal has a price. */
  openDealAmount: string | null
  wonThisYearAmount: string | null
  lastActivityAt: string | null
  nextMeetingAt: string | null
  hasChampion: boolean
  unverifiedContactCount: number
}

/** One account at a glance. `facts` is null for a person who cannot work it. */
export interface AccountOverview {
  facts: {
    openDealCount: number
    openDealAmount: string | null
    wonThisYearCount: number
    wonThisYearAmount: string | null
    wonCount: number
    wonAmount: string | null
    lastSale: { id: string; name: string; closedAt: string | null } | null
    lastActivityAt: string | null
    nextMeeting: { title: string; scheduledAt: string } | null
    meetingsThisYear: number
  } | null
  counts: {
    contacts: number
    opportunities: number | null
    meetings: number | null
    tasks: number | null
    lateTasks: number | null
    remarks: number | null
  }
}

/** A problem the customer has today. */
export interface SalesChallenge {
  id: string
  text: string
  createdByName: string | null
  createdAt: string
  solvedAt: string | null
  opportunity: { id: string; serial: string; name: string } | null
  opportunityHidden: boolean
}

export interface OpportunityOverview {
  counts: { documents: number; meetings: number; tasks: number; lateTasks: number; comments: number }
  people: { champion: boolean; economicBuyer: boolean }
}

/** The numbers around the All Opportunities list. */
export interface OpportunityListSummary {
  ongoing: ForecastTotals[ForecastKey]
  won: ForecastTotals[ForecastKey]
  /** Lost and Cancelled together. */
  closedOther: ForecastTotals[ForecastKey]
  attention: { late: number; stuck: number; closePassed: number; stuckDays: number }
  /** Everything the filters admit, not only the rows loaded so far. */
  shown: ForecastTotals[ForecastKey]
  forecast: ForecastTotals
}

/** The counters above the Before Quotation grid. Mirrors server sales.types.ts. */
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

export interface OpportunityLineBody {
  product: string
  oemBrand?: string
  model?: string
  partNo?: string
  quantity?: number
  unitValue?: string
  lineValue?: string
  /** A percentage of the Total price, -100 to 100. Negative is a product sold at a loss. */
  marginPercent?: string
  description?: string
  /** Who we will buy this product from. Optional while the deal is open. */
  supplierId?: string | null
}

/** Null clears a value; absent leaves it alone. The two are different asks. */
export interface UpdateOpportunityLineBody {
  product?: string
  oemBrand?: string | null
  model?: string | null
  partNo?: string | null
  quantity?: number | null
  unitValue?: string | null
  lineValue?: string | null
  marginPercent?: string | null
  description?: string | null
  supplierId?: string | null
}

export type SalesCommentKind = "GENERAL" | "CUSTOMER_FEEDBACK" | "MANAGEMENT_NOTE"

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
  /** More exist beyond `limit`. Say so; a capped list looks like a short one. */
  truncated: boolean
  limit: number
}

export interface CreateSalesCommentBody {
  entity: "SALES_ACCOUNT" | "OPPORTUNITY"
  entityId: string
  kind: SalesCommentKind
  body: string
}

/** Where a quarter sits against today. Only an ended quarter's shortfall is carried. */
export type SalesQuarterPhase = "ended" | "current" | "upcoming"

export interface SalesTargetQuarter {
  quarter: number
  phase: SalesQuarterPhase
  /** This quarter's equal part of the yearly target. */
  share: string | null
  /** Shortfall carried in from the quarter before; null when not known yet or not possible. */
  carried: string | null
  /** A carry may still arrive: the quarter before has not ended. */
  carryPending: boolean
  /** Share plus carried. Null means no target covers the quarter — a dash, never ৳0. */
  target: string | null
  valueWon: string
  dealsWon: number
  /** Wins with no price, left out of `valueWon` and named instead. */
  unpricedWonCount: number
  /** Target minus won: positive is short, negative is ahead. */
  gap: string | null
}

export interface SalesTargetYear {
  employeeId: string
  employeeName: string
  calendarYear: number
  /** Null means nobody set one. Render "Not set", never ৳0. */
  yearlyTarget: string | null
  /** The dates the target covers, "YYYY-MM-DD", inside the year. Null when no target is set. */
  startDate: string | null
  endDate: string | null
  note: string | null
  valueWon: string
  dealsWon: number
  unpricedWonCount: number
  quarters: SalesTargetQuarter[]
}

/**
 * An amount of deal value in taka for a date range inside one year. The
 * server splits it over the quarters the range covers, by how much of each
 * quarter is covered.
 */
export interface SetSalesTargetBody {
  employeeId: string
  calendarYear: number
  amount: string
  startDate: string
  endDate: string
  note?: string
}

/** The margin won on one account, from the products on its won deals. */
export interface SalesAccountMargin {
  value: string
  /** Products in the sum. */
  counted: number
  /** Products with no Total price or no percentage, left out and named. */
  missing: number
  /** Won deals with no products at all, whose margin cannot be known. */
  dealsWithoutProducts: number
}

export interface SalesActionRow {
  key: string
  label: string
  count: number
  detail: string
  tone: Tone
  /** Role-agnostic. The client prefixes `/sales`. */
  href: string
}

export interface SalesTeamRow {
  employeeId: string
  employeeName: string
  /** This quarter's target in taka, carry included. Null means none set. */
  target: string | null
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

export interface SalesMonthWon {
  /** 1 to 12. */
  month: number
  networking: string
  software: string
  dealsWon: number
  unpricedWonCount: number
}

export interface SalesCharts {
  year: { target: string | null; won: string; percent: number | null; dealsWon: number; unpricedWonCount: number }
  quarters: SalesTargetQuarter[]
  months: SalesMonthWon[]
  forecast: ForecastTotals
  ended: { quarter: number; won: number; lost: number; cancelled: number }[]
  /** Only for the whole team. The best result first. */
  people?: { employeeId: string; employeeName: string; target: string | null; won: string; percent: number | null }[]
}

export type SalesWorkKey = "closing" | "tasks" | "quiet" | "stuck" | "unverified" | "meetings" | "minutes"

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

/** One Overview page's share of the dashboard. */
export type SalesDashboardPartName = "charts" | "actions" | "targets" | "team"

export interface SalesDashboardHead {
  scope: "me" | "employee" | "all"
  employeeId: string | null
  employeeName: string
  calendarYear: number
  quarter: number
}
export interface SalesDashboardParts {
  charts: SalesDashboardHead & { charts: SalesCharts }
  actions: SalesDashboardHead & { actions: SalesActionRow[]; badges: Record<string, number> }
  targets: SalesDashboardHead & {
    quarters: SalesTargetQuarter[]
    /** `isYou`: nobody but an admin may set their own target. */
    targets: { employeeId: string; employeeName: string; yearlyTarget: string | null; isYou: boolean }[]
    margin: DashboardStat[]
  }
  team: SalesDashboardHead & { team: SalesTeamRow[]; totals: { opportunities: number; accountsWorkedOn: number } }
}

export interface SalesPerson {
  employeeId: string
  employeeName: string
}

// ── Meetings and tasks (phase 3, revision §24) ──────────────────────────────

export type SalesMeetingMode = "CUSTOMER_SITE" | "OUR_OFFICE" | "ONLINE"
export type SalesMeetingStatus = "SCHEDULED" | "COMPLETED" | "CANCELLED"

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
  mode: SalesMeetingMode
  scheduledAt: string
  endsAt: string | null
  location: string | null
  notes: string | null
  status: SalesMeetingStatus
  cancelReason: string | null
  outcome: string | null
  completedAt: string | null
  attendees: SalesMeetingAttendeeSummary[]
  /** The meeting's minutes once started (phase 4). Everyone who can see the
      meeting sees this much; what the minutes say is for the people who work
      the account (revision §25.27). */
  minutes: { id: string; status: SalesMinutesStatus; lastSentAt: string | null } | null
  /** Whether the viewer works the account, and so may change the meeting. */
  canManage: boolean
}

// ── Meeting minutes (phase 4, revision §25) ─────────────────────────────────

export type SalesMinutesStatus = "DRAFT" | "SENT" | "EDITED_AFTER_SENDING"
/** What a section holds (§25.18). The Next Steps table's columns are fixed. */
export type MinutesKind = "PARAGRAPHS" | "BULLETS" | "SUBTOPICS" | "TABLE" | "RICH"

/**
 * Formatted text (the owner's change, 2026-09-15): the Word-style toolbar's
 * document, as Tiptap saves it. The server checks every node and mark against
 * a fixed list; the client only needs its shape.
 */
export interface RichNode {
  type: string
  attrs?: Record<string, unknown>
  content?: RichNode[]
  text?: string
  marks?: { type: string; attrs?: Record<string, unknown> }[]
}

export interface RichDoc {
  type: "doc"
  content: RichNode[]
}

/** A bullet and the second level under it; the documents go no deeper. */
export interface MinutesBullet {
  text: string
  sub: string[]
}

export interface MinutesTopic {
  title: string
  text: string
  bullets: MinutesBullet[]
}

/** A Next Steps row. `taskId` is the task it made, which the server alone sets. */
export interface MinutesTableRow {
  actionItem: string
  responsible: string
  status: string
  taskId: string | null
}

export type MinutesSection =
  | { heading: string; kind: "PARAGRAPHS"; content: { paragraphs: string[] } }
  | { heading: string; kind: "BULLETS"; content: { bullets: MinutesBullet[] } }
  | { heading: string; kind: "SUBTOPICS"; content: { topics: MinutesTopic[] } }
  | { heading: string; kind: "TABLE"; content: { rows: MinutesTableRow[] } }
  | { heading: string; kind: "RICH"; content: RichDoc }

export interface SalesMinutesDetail {
  id: string
  meetingId: string
  status: SalesMinutesStatus
  lastSentAt: string | null
  purpose: string | null
  meetingWithNote: string | null
  requirementFound: boolean | null
  /** The meeting has no deal, so the requirement question is asked. */
  asksRequirement: boolean
  /** Sent at least once, so the answer no longer changes. */
  requirementLocked: boolean
  /** "Meeting Minutes – APS Group". */
  title: string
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
    status: SalesMeetingStatus
    salesAccountId: string
    salesAccountName: string
    opportunityId: string | null
    opportunitySerial: string | null
    opportunityName: string | null
  }
  attendees: { side: "OURS" | "THEIRS"; name: string; designation: string | null }[]
  sections: MinutesSection[]
  preparers: { employeeId: string; name: string; title: string | null; titleExtra: string | null }[]
  /** Every copy downloaded for sending, newest first, each kept exactly as it went out. */
  sends: { id: string; sentAt: string; sentByName: string | null; sentTo: string | null; fileName: string }[]
  /** One line per save and per send, newest first. */
  history: { id: string; at: string; byName: string | null; text: string }[]
  /** Deals made from this meeting. */
  originatedDeals: { id: string; serial: string; name: string }[]
  /** Only before the first send. */
  canDelete: boolean
}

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

/** A Next Steps row as Save sends it: `newTask` is the tick, sent once. */
export interface MinutesTableRowBody extends MinutesTableRow {
  newTask?: { dueOn: string }
}

export type MinutesSectionBody =
  | Exclude<MinutesSection, { kind: "TABLE" }>
  | { heading: string; kind: "TABLE"; content: { rows: MinutesTableRowBody[] } }

export interface SaveMinutesBody {
  purpose: string | null
  meetingWithNote: string | null
  sections: MinutesSectionBody[]
  preparers: { employeeId: string; titleExtra: string | null }[]
}

export interface MinutesTemplateSection {
  heading: string
  kind: MinutesKind
  /** New minutes put the meeting's outcome note here. One section at most, of paragraphs. */
  startsWithOutcome?: boolean
}

export interface MinutesTemplate {
  sections: MinutesTemplateSection[]
  isDefault: boolean
  updatedAt: string | null
}

export interface MeetingAttendeeBody {
  side: "OURS" | "THEIRS"
  employeeId?: string
  contactId?: string
  name?: string
  designation?: string
}

export interface CreateMeetingBody {
  salesAccountId: string
  opportunityId?: string
  title: string
  mode?: SalesMeetingMode
  scheduledAt: string
  endsAt?: string
  location?: string
  notes?: string
  attendees?: MeetingAttendeeBody[]
}

/** Absent leaves a field alone; null clears it. The attendee list, when sent, replaces the old one. */
export interface UpdateMeetingBody {
  opportunityId?: string | null
  title?: string
  mode?: SalesMeetingMode
  scheduledAt?: string
  endsAt?: string | null
  location?: string | null
  notes?: string | null
  attendees?: MeetingAttendeeBody[]
}

export type ChangeMeetingStatusBody =
  | { status: "COMPLETED"; outcome?: string; nextSteps?: { title: string; dueOn: string; makeNextStep?: boolean }[] }
  | { status: "CANCELLED"; reason: string }
  | { status: "SCHEDULED" }

export interface ListMeetingsQuery {
  /** The search box (owner, 2026-11-10). Searched on the server. */
  q?: string
  salesAccountId?: string
  opportunityId?: string
  status?: SalesMeetingStatus
  mine?: boolean
  /** One person's meetings (the Logs tab, when a Sales Admin reads someone's log). */
  attendeeEmployeeId?: string
  from?: string
  to?: string
}

export type SalesTaskStatus = "PENDING" | "DONE" | "CANCELLED"
export type SalesTaskPriority = "LOW" | "NORMAL" | "HIGH"
export type SalesTaskOrigin = "SELF" | "FUNNEL_MEETING" | "PROJECT" | "TAKE_OUT"
/** What kind of work a task records (owner, 2026-11-02). Mirrors server sales.types.ts, same order as the Prisma enum. */
export type SalesTaskType =
  | "VISIT_FOLLOW_UP"
  | "QUOTATION_SENT"
  | "REQUIREMENT_SENT"
  | "CALL_OR_EMAIL"
  | "LEARNING"
  | "INTERNAL_WORK"
  | "OTHER"
/** overdue: before today. today. now: today or overdue. week: today and the six days after. */
export type TaskDueFilter = "overdue" | "today" | "now" | "week"

export interface SalesTaskSummary {
  milestoneId: string | null
  /** The module a Project Task builds. */
  moduleId: string | null
  id: string
  origin: SalesTaskOrigin
  type: SalesTaskType
  /** Who gave it, for a take-out or a meeting action item. Null for a task a person made for themselves. */
  givenByName: string | null
  /** The day it was given, YYYY-MM-DD. Null when givenByName is null. */
  givenOn: string | null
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
  priority: SalesTaskPriority
  assignedToEmployeeId: string
  assignedToName: string
  status: SalesTaskStatus
  outcome: string | null
  cancelReason: string | null
  completedAt: string | null
  /** The office day it was done, YYYY-MM-DD. Null when it is not done. */
  doneOn: string | null
  /** Pending and due before today. Worked out by the server. */
  overdue: boolean
  /** Only the owner changes a task, a Sales Admin included. */
  canManage: boolean
  /** May this viewer delete it. The server decides. */
  canDelete: boolean
  /** Why its own person cannot delete it. Null when they can. */
  whyNotDelete: string | null
  /** True when this is the next step of its Opportunity. */
  isNextStep: boolean
  createdAt: string
}

export interface SalesTaskStatusResult extends SalesTaskSummary {
  /** After Done, the date to offer for the next follow-up. Null otherwise. */
  nextFollowUpOn: string | null
}

export interface CreateTaskBody {
  /** Optional (owner, 2026-11-02): learning and office work have no account. */
  salesAccountId?: string
  opportunityId?: string
  meetingId?: string
  title: string
  detail?: string
  dueOn: string
  priority?: SalesTaskPriority
  type?: SalesTaskType
}

/** "I did this": one line about something already done. */
export interface LogDoneBody {
  title: string
  type: SalesTaskType
  /** The day it was done, YYYY-MM-DD. Not in the future. */
  doneOn: string
  salesAccountId?: string
  opportunityId?: string
  detail?: string
  meetingId?: string
}

export interface UpdateTaskBody {
  opportunityId?: string | null
  meetingId?: string | null
  title?: string
  detail?: string | null
  dueOn?: string
  priority?: SalesTaskPriority
  type?: SalesTaskType
  /** Another account takes the old Opportunity and meeting off. */
  salesAccountId?: string | null
  /** "What came of it?", for a finished task. */
  outcome?: string | null
}

/** The job after this one. */
export interface NextTaskBody {
  title: string
  dueOn: string
}

export type ChangeTaskStatusBody =
  | { status: "DONE"; outcome?: string; doneOn?: string; next?: NextTaskBody }
  | { status: "CANCELLED"; reason: string }
  | { status: "PENDING" }

export interface ListTasksQuery {
  /** The search box (owner, 2026-11-10). Searched on the server. */
  q?: string
  status?: SalesTaskStatus
  due?: TaskDueFilter
  origin?: SalesTaskOrigin
  salesAccountId?: string
  opportunityId?: string
  meetingId?: string
  mine?: boolean
  type?: SalesTaskType
  /** Logs: only tasks that belong to no account. */
  noAccount?: boolean
  /** Only take-outs: tasks an admin gave, at a meeting or outside one. */
  takeOuts?: boolean
  /** The day range a task counts for: the day it was done, or its due day when not done. YYYY-MM-DD. */
  from?: string
  to?: string
  /** A Sales Admin may read another person's tasks. Anyone else is ignored by the server. */
  assignedToEmployeeId?: string
}

/**
 * Editing an account. Absent leaves a field alone; null clears it. The two
 * are different asks, and without the distinction a website typed once can
 * never be removed.
 */
export interface UpdateSalesAccountBody {
  name?: string
  ownerEmployeeId?: string
  industry?: string | null
  website?: string | null
  address?: string | null
  status?: SalesAccountStatus
  /** Required by the server whenever the status leaves ACTIVE. */
  statusReason?: string | null
  /** Employee ids. Saved with the fields, all or nothing (owner, 2026-12-20). */
  collaborators?: { add: string[]; remove: string[] }
}

/** The saved account, and who was really added, removed or asked about, by name. */
export interface SavedSalesAccount extends SalesAccountSummary {
  collaboratorChanges: { added: string[]; removed: string[]; requested: string[] }
}

// ── the funnel (revision §27) ───────────────────────────────────────────────
// Hand-mirrored from the server's `funnel/funnel.types.ts`, as everything in
// this file is. Keep the two in step by hand; there is no shared package.

/** Who took a deal we lost, and with what (§27.4). */
export interface FunnelLostTo {
  partner: string | null
  amount: string | null
  product: string | null
}

/** One remark: the deal's own comment, not a funnel field (§27.8). */
export interface FunnelRemark {
  id: string
  kind: SalesCommentKind
  body: string
  authorName: string
  createdAt: string
  funnelMeetingId: string | null
}

/** One product line of a deal, for the row detail (§27.6). */
export interface FunnelLine {
  product: string
  brand: string | null
  model: string | null
  quantity: number | null
}

/** One line of the grid, in the sheet's fifteen columns (§27.6). */
export interface FunnelRow {
  /** Screen position, not an identity — it renumbers on filter and sort. */
  serialNo: number
  opportunityId: string
  serial: string
  offeredOn: string | null
  salesAccountId: string
  accountName: string
  /** Headed "Project Name" in the grid. There is no Project table (§27.6). */
  projectName: string
  useCase: string | null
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
  /** Its forecast group, read from the sales stage. Null once it is closed. */
  forecast: ForecastKey | null
  closingDate: string | null
  /** "Oct 2026", or empty. Never a day number (§27.6). */
  closingDateLabel: string
  /** Derived from the audit log, stored nowhere (§27.15). */
  closingDateSlipped: boolean
  previousClosingDate: string | null
  lostTo: FunnelLostTo
  nextStep: string | null
  /** Composed per read and never stored (§27.8). */
  offerLine: string | null
  remarks: FunnelRemark[]
  // ── quotes and quarters (owner, 2026-10-13) ──
  /** The latest quote, or null ("Quote missing"). */
  latestQuote: { amount: string; quotedOn: string; reference: string | null } | null
  /** Every quote, newest first. */
  quotes: FunnelQuote[]
  quoteCount: number
  /** quoteCount - 1, never below 0. */
  quoteChanges: number
  quoteMissing: boolean
  /** "Q4 2026", from the closing date. */
  quarterLabel: string | null
  ownerName: string
  daysSinceQuoted: number | null
  /** Negative means overdue. */
  daysLeft: number | null
}

export interface FunnelQuote {
  id: string
  amount: string
  quotedOn: string
  reference: string | null
  note: string | null
  stage: OpportunityStage
}

/** The quarter strip: one person's quarter against their target. Unknown is null, never zero. */
export interface FunnelSummary {
  quarterLabel: string
  target: string | null
  won: string
  gap: string | null
  openQuoted: string | null
  /** Like "2.1". */
  coverage: string | null
  targetMet: boolean
  quoteMissingCount: number
}

/** Two labelled figures, never one (§27.10). */
export interface FunnelTotals {
  /** Null when nothing in view is priced: zero would be a claim (§27.10). */
  quoted: string | null
  quotedCount: number
  /** Deals carrying no amount. Not in the figure, and said out loud. */
  unpricedCount: number
}

export interface FunnelGrid {
  employeeId: string
  employeeName: string
  rows: FunnelRow[]
  /**
   * True when the view holds more deals than `rows` shows. The totals still
   * cover every deal in view, so the two can differ and the screen says so.
   */
  truncated: boolean
  totals: FunnelTotals
  /** Counts only the Opportunities this person owns. */
  summary: FunnelSummary
  /** Each forecast group over the whole view, whatever group is picked. */
  forecastTotals: ForecastTotals
}

/**
 * One person's take-outs for the Saturday review (owner, 2026-11-02). Mirrors server
 * sales.types.ts.
 */
export interface PersonWeek {
  /** The Sunday the week starts on, YYYY-MM-DD. */
  weekStart: string
  employee: { id: string; fullName: string }
  takeOuts: { open: SalesTaskSummary[]; doneThisWeek: SalesTaskSummary[] }
}

/** What a take-out list asks for. Absent employeeId means the caller's own. */
export interface TakeOutQuery {
  employeeId?: string
  opportunityId?: string
  status?: "PENDING" | "DONE"
  from?: string
  to?: string
}

export interface FunnelTeamRow {
  employeeId: string
  employeeName: string
  dealCount: number
  /** Null when the person has no priced deals. Never rendered as zero. */
  quoted: string | null
  salesTeam: SalesTrack | null
  reviewed: boolean
  summary: FunnelSummary
  /** Take-outs and meeting action items still open. */
  openTakeOuts: number
}

export interface FunnelTeam {
  /** The Sunday of the week under review. */
  weekStart: string
  /** "Q4 2026": the quarter the figures are for. */
  quarterLabel: string
  rows: FunnelTeamRow[]
}

/** A deal, as a line of the weekly report names it. */
export interface ReportDeal {
  opportunityId: string
  serial: string
  name: string
  accountName: string
}

export interface WeeklyFunnelPerson {
  employeeId: string
  employeeName: string
  salesTeam: SalesTrack | null
  added: ReportDeal[]
  stages: (ReportDeal & { kind: "TECHNICAL" | "SALES"; stage: string; reachedOn: string })[]
  quotes: (ReportDeal & { amount: string })[]
  won: (ReportDeal & { amount: string | null })[]
  lost: (ReportDeal & { status: "LOST" | "CANCELLED"; reason: string | null })[]
  meetings: { id: string; title: string; accountName: string }[]
  tasks: { id: string; title: string; accountName: string | null }[]
  /** Ongoing and quoted, today. */
  funnelCount: number
  funnelValue: string | null
}

export interface WeeklyFunnelReport {
  /** The Sunday and the Thursday. */
  weekStart: string
  weekEnd: string
  people: WeeklyFunnelPerson[]
}

export type FunnelSort = "offeredOn" | "amount" | "expectedCloseDate" | "account"

export interface FunnelQueryOptions {
  /** The search box (owner, 2026-11-10). Searched on the server. */
  q?: string
  employeeId?: string
  /** The track, so the grid can show one track's sheet rather than both. */
  track?: SalesTrack
  salesAccountId?: string
  changedLastWeek?: boolean
  sort?: FunnelSort
  direction?: "asc" | "desc"
  /** Only rows closing in "2027-Q2", or "NONE" for no closing date. Absent means every row. */
  quarter?: string
  forecast?: ForecastKey
  /** Only the ones this person is the Opportunity Owner of. */
  owned?: boolean
}

/**
 * The cells the grid may write. Status is not among them: changing it has its
 * own rules and lives on the deal page (§27.7).
 */
export type FunnelCellField =
  | "expectedCloseDate"
  | "lostToPartner"
  | "lostToAmount"
  | "lostToProduct"

export interface FunnelCellEdit {
  field: FunnelCellField
  value: string | null
}

export interface FunnelMeetingDetail {
  id: string
  weekStart: string
  heldOn: string
  status: "SCHEDULED" | "COMPLETED"
  ranByEmployeeId: string
  ranByName: string
  note: string | null
  attendees: { employeeId: string; employeeName: string }[]
  /** Kept apart from attendance on purpose (§27.3). */
  reviewed: { employeeId: string; employeeName: string; reviewedAt: string }[]
  actionItemCount: number
}

export interface FunnelActionBody {
  assignedToEmployeeId: string
  title: string
  detail?: string | null
  /** Defaults to next Saturday when absent (§27.13). */
  dueOn?: string
  priority?: "LOW" | "NORMAL" | "HIGH"
  salesAccountId?: string | null
  opportunityId?: string | null
}

/**
 * The Project record (ADR 0005). Hand-mirrored from
 * `server/src/modules/sales/sales.types.ts`; the server's `ProjectStatusValue`
 * is called `ProjectStatus` here, because a client type called `...Value` reads
 * like a leak of an internal name.
 */
export type ProjectStatus = "NOT_STARTED" | "IN_PROGRESS" | "BLOCKED" | "ON_HOLD" | "COMPLETED" | "CANCELLED"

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
  /** "What it covers", on a Software Opportunity's Modules (spec §2.4). */
  description: string | null
  done: { at: string; byName: string | null } | null
  /** Worked out from the tasks linked to this module. Null when it has none. */
  taskProgress: { done: number; total: number; percent: number } | null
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
  status: ProjectStatus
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
  lastUpdateAt: string
  /** The Daily Log line written most recently. `text` is null on a day marked as no work. */
  latestLog: { date: string; byName: string | null; text: string | null; noWork: boolean } | null
  openTaskCount: number
  lines: ProjectLineSummary[]
  canManage: boolean
  canTick: boolean
  createdAt: string
  updatedAt: string
}

export interface ProjectListRow {
  id: string
  serial: string
  name: string
  salesAccountName: string
  opportunitySerial: string
  /** The Opportunity's track, so a list can show Networking or Software. */
  track: SalesTrack
  managerName: string
  status: ProjectStatus
  dueOn: string | null
  nextRenewalOn: string | null
  milestonesDone: number
  milestonesTotal: number
  health: "ON_TRACK" | "AT_RISK" | "LATE" | null
  /** Null, never 0, when no task counts. */
  progressPercent: number | null
  openTasks: number
  lateTasks: number
  daysLeft: number | null
  quietDays: number | null
  lastUpdateAt: string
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

export type SalesDocumentType = "PROPOSAL" | "SRS" | "DESIGN" | "CONTRACT" | "MEETING_NOTES" | "TEST_REPORT" | "USER_GUIDE" | "OTHER"
export type DocumentSharing = "INTERNAL" | "CLIENT"

/** A saved set of modules. Names and what each covers, never a price. */
export interface ModuleTemplateSummary {
  id: string
  name: string
  modules: Array<{ name: string; description: string | null }>
  /** Its maker, or a Sales Admin. */
  canManage: boolean
}

/**
 * A file in our store, or a link to one kept outside the app, with the Stage
 * it belongs to (spec 2026-09-28 §1.5). Every version stays.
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
  docType: SalesDocumentType
  /** A label for the team only: the client has no sign-in. */
  sharing: DocumentSharing
  /** The same for every version of one document. */
  familyId: string
  version: number
  stage: OpportunityStage
  kind: "GENERAL" | "COSTING_BOQ"
  quoteId: string | null
  locked: boolean
  createdBy: string
  createdByName: string | null
  createdAt: string
  canRemove: boolean
}

// ── Company profile (spec 2026-09-30) ──────────────────────────────────────
export type ProfileQuestionType = "YES_NO" | "TEXT" | "NUMBER" | "CHOICE"

export interface ProfileQuestionView {
  key: string
  text: string
  type: ProfileQuestionType
  detailLabel: string | null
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
  answered: number
  total: number
  canManage: boolean
}

// ── Heatmap (owner, 2026-10-13). Mirrors server sales.types.ts ────────────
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
  /** Worked out by the server from the parts. Nobody picks it. */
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

/** One approved invoice in a Payments table (owner, 2026-10-18). Mirrors server sales.types.ts. */
export interface PaymentRow {
  invoiceId: string
  invoiceNumber: string
  date: string
  dueDate: string
  opportunityId: string
  opportunityName: string
  accountId: string
  accountName: string
  invoiceTotal: string
  received: string
  balance: string
  percentPaid: number | null
  status: "PAID" | "PART_PAID" | "UNPAID" | "OVERDUE"
  receipts: { number: string; date: string; method: string | null; amount: string }[]
}

export interface PaymentsTable {
  rows: PaymentRow[]
  totals: { invoiceTotal: string; received: string; balance: string }
}

/** One row of the Contacts page (owner, 2026-10-18). Mirrors server sales.types.ts. */
export interface ContactDirectoryRow {
  otherPhones: string[]
  id: string
  name: string
  designation: string | null
  phone: string | null
  email: string | null
  status: SalesContactStatus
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
  total: number
  page: number
  pageSize: number
}

/** The Heatmap band on the Sales dashboard. Mirrors server sales.types.ts. */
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
  notChecked: number
  greenAccounts: HeatmapOverviewAccount[]
  redAccounts: HeatmapOverviewAccount[]
}

export interface HeatmapOverview {
  employeeName: string
  accounts: number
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

/** Only what changed. A null answer clears it. */
export interface UpdateAccountProfileBody {
  answers?: Record<string, { answer: string; detail?: string } | null>
  custom?: {
    add?: Array<{ question: string; answer: string }>
    update?: Array<{ id: string; question: string; answer: string }>
    remove?: string[]
  }
}

// ── Sales Hub permission switches ────────────────────────────────────────
/** Mirrors `PermissionKey` in server/src/modules/sales/sales.permissions.ts. Keep both in step by hand. */
export type SalesPermissionKey =
  | "account.create"
  | "account.edit"
  | "opportunity.create"
  | "opportunity.delete"
  | "opportunity.change_stage"
  | "opportunity.skip_quote"
  | "opportunity.change_status"
  | "opportunity.hand_over"
  | "opportunity.edit_products"
  | "opportunity.remove_document"
  | "project.start"
  | "project.edit"
  | "meeting.create"
  | "minutes.send"
  | "minutes.edit_template"
  | "task.create"
  | "funnel.edit_cell"
  | "target.set"
  | "team.dashboard"
  | "team.funnel"

export interface SalesPermissionRow {
  key: SalesPermissionKey
  label: string
  group: string
  phase: 1 | 2
  default: boolean
  enabled: boolean
  changedAt: string | null
  changedByName: string | null
}

export interface SaveSalesPermissionsBody {
  changes: Array<{ key: SalesPermissionKey; enabled: boolean }>
}

export interface SalesPermissionHistoryRow {
  key: string
  label: string
  enabled: boolean
  changedAt: string
  changedByName: string | null
}

// ── Collaborator removal requests ────────────────────────────────────────
export type SalesRemovalStatus = "PENDING" | "APPROVED" | "REFUSED" | "CANCELLED"

export interface SalesRemovalRequest {
  id: string
  salesAccountId: string
  accountName: string
  employeeId: string
  employeeName: string
  requestedByName: string | null
  /** Only the person who asked can cancel a request. */
  requestedByMe: boolean
  status: SalesRemovalStatus
  refusalReason: string | null
  createdAt: string
  decidedAt: string | null
}

export interface ProjectChange {
  id: string
  title: string
  detail: string | null
  askedOn: string
  extraCost: string | null
  extraDays: number | null
  decision: "WAITING" | "AGREED" | "REFUSED"
  decidedOn: string | null
}
