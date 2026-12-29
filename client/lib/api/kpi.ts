import { apiFetch } from "./client"

export type KpiLineKind = "COUNT" | "RATE" | "DELIVERABLE"

export interface KpiMetric {
  key: string
  version: number
  title: string
  kind: KpiLineKind
  unit: string
  description: string
  /** Adds up taka. The Sales target can be used for its target. */
  addsMoney?: true
}

/** Both days are YYYY-MM-DD and both are included. */
export interface KpiPeriod {
  id: string
  name: string
  from: string
  to: string
}
export type KpiPeriodRow = KpiPeriod & { scorecardCount: number }
export type KpiPeriodInput = Omit<KpiPeriod, "id">

export interface KpiPerson {
  id: string
  fullName: string
  employeeCode: string
  designation: string
}

/** Every number is a decimal string with 2 places. */
export interface KpiScore {
  earned: string
  measuredMarks: string
  totalMarks: string
  complete: boolean
}

export interface KpiScorecardRow {
  id: string
  status: "DRAFT" | "ACTIVE"
  employee: KpiPerson
  lineCount: number
  totalMarks: string
  /** Null for a draft. */
  score: KpiScore | null
  /** Null until the score is final. */
  rating: string | null
  /** Results added by hand that HR has not checked yet. */
  waitingCount: number
}

export interface KpiCheckpoint {
  id: string
  label: string
  dueOn: string
  planned: string | null
  marks: string | null
}

export interface KpiLine {
  id: string
  title: string
  description: string | null
  kind: KpiLineKind
  unit: string | null
  target: string | null
  marks: string
  metricKey: string | null
  metricVersion: number | null
  /** The first day to count, when it is before the period. Missing in scores saved before 29 December 2026. */
  countFrom?: string | null
  checkpoints: KpiCheckpoint[]
}

export interface KpiLineResult {
  /**
   * COUNTED includes a real zero. NONE_CONFIRMED is HR saying, at the final
   * score, that there was nothing. The others mean there is no number to show.
   */
  state: "COUNTED" | "NO_RESULT_YET" | "NOT_STARTED" | "NONE_CONFIRMED"
  actual: string | null
  attainmentPercent: string | null
  earned: string | null
  evidenceCount: number | null
  /** For a percentage: 18 of 20. Missing for the other types. */
  share?: { part: number; whole: number }
  /** Results added by hand that HR has not checked yet. */
  waitingCount: number
}

export interface KpiDateResult {
  state: "NOT_DUE" | "WAITING" | "MISSING" | "ON_TIME" | "LATE"
  daysLate: number
  earned: string | null
}
/** `result` is null for a planned number, and before the period starts. */
export type KpiResultCheckpoint = KpiCheckpoint & { result: KpiDateResult | null }

export interface KpiScorecard {
  id: string
  status: "DRAFT" | "ACTIVE"
  revision: number
  startedAt: string | null
  period: KpiPeriod
  employee: KpiPerson
  totalMarks: string
  lines: KpiLine[]
}

export type KpiResultLine = Omit<KpiLine, "checkpoints"> & { checkpoints: KpiResultCheckpoint[]; result: KpiLineResult }

export type KpiScorecardResult = Omit<KpiScorecard, "lines"> & {
  lines: KpiResultLine[]
  score: KpiScore
  /** Null until HR saves the final score. The lines and the score are the saved ones then. */
  final: KpiReview | null
  /** Sales changed after the score became final. */
  sourceChanged: boolean
  canAdd: boolean
  canDecide: boolean
  /** Records in Sales that nobody gets credit for, because something is missing. Sent to HR only. */
  uncounted: Array<{ metricKey: string; count: number }>
  readAt: string
}

/** One saved score: a month, or the final one. It never changes. */
export interface KpiReview {
  id: string
  kind: "MONTHLY" | "FINAL"
  /** Like 2026-12. */
  month: string
  version: number
  score: string
  measuredMarks: string
  rating: string | null
  comment: string | null
  reason: string | null
  reviewerName: string
  createdAt: string
  /** Null until the person answers. */
  agreed: boolean | null
  reply: string | null
  repliedAt: string | null
  reopenedAt: string | null
  reopenReason: string | null
}

export type KpiReviewDetail = KpiReview & {
  snapshot: { managerName: string | null; lines: KpiResultLine[]; score: KpiScore }
}

export interface KpiReviewMonth {
  month: string
  from: string
  to: string
  isFinished: boolean
  checkBy: string
  waitingCount: number
  /** What a check would save now. Null until the month is over. */
  score: KpiScore | null
  latest: KpiReview | null
  /** The numbers moved after the last check. */
  changed: boolean
}

export interface KpiReviews {
  months: KpiReviewMonth[]
  final: {
    isPeriodOver: boolean
    score: KpiScore
    waitingCount: number
    noResultLines: { id: string; title: string; marks: string }[]
    saved: KpiReview | null
  }
  /** Every saved version, newest first. */
  history: KpiReview[]
  canReview: boolean
  canReopen: boolean
  canReply: boolean
}

export type KpiEntryStatus = "WAITING" | "ACCEPTED" | "REFUSED"

/** One result added by hand. */
export interface KpiEntry {
  id: string
  checkpointId: string | null
  doneOn: string
  quantity: string | null
  part: number | null
  whole: number | null
  proofUrl: string
  note: string | null
  status: KpiEntryStatus
  decidedAt: string | null
  decisionReason: string | null
  createdAt: string
}

export interface KpiEntryInput {
  lineId: string
  checkpointId: string | null
  doneOn: string
  quantity: string | null
  part: number | null
  whole: number | null
  proofUrl: string
  note: string | null
}

export interface KpiEvidenceItem {
  id: string
  /** The deal number, for a deal. */
  serial: string | null
  /** YYYY-MM-DD, the day in Dhaka that it counts for. */
  on: string
  /** For a percentage: false when it was not on time. */
  counted: boolean
  /** For a follow-up: the day "Done" was pressed. Null when it was not done. */
  doneOn?: string | null
  /** Null when the reader cannot open this record in the Sales Hub. */
  names: { title: string; customer: string } | null
  /** The price of the deal, for "Value of deals won". Null is no price. Missing when `names` is null. */
  amount?: string | null
}
export interface KpiEvidence {
  total: number
  counted: number
  /** The total in taka, for "Value of deals won". */
  amount?: string
  items: KpiEvidenceItem[]
  readAt: string
}

export interface KpiLineInput {
  id: string | null
  title: string
  description: string | null
  kind: KpiLineKind
  unit: string | null
  target: string | null
  marks: string
  metricKey: string | null
  countFrom: string | null
  checkpoints: Array<{ id: string | null; label: string; dueOn: string; planned: string | null; marks: string | null }>
}

const send = <T>(accessToken: string, path: string, method: string, body?: unknown) =>
  apiFetch<T>(`/api/kpi${path}`, { method, accessToken, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
const read = <T>(accessToken: string, path: string) => apiFetch<T>(`/api/kpi${path}`, { accessToken })

export const listMyScorecards = (token: string) => read<KpiScorecardResult[]>(token, "/me")
export const getScorecardResult = (token: string, id: string) => read<KpiScorecardResult>(token, `/scorecards/${id}/result`)

export const getLineEvidence = (token: string, scorecardId: string, lineId: string) =>
  read<KpiEvidence>(token, `/scorecards/${scorecardId}/lines/${lineId}/evidence`)

export const listKpiEntries = (token: string, scorecardId: string, lineId: string) =>
  read<{ entries: KpiEntry[] }>(token, `/scorecards/${scorecardId}/lines/${lineId}/entries`)
export const addKpiEntry = (token: string, scorecardId: string, input: KpiEntryInput) =>
  send<KpiEntry>(token, `/scorecards/${scorecardId}/entries`, "POST", input)
export const removeKpiEntry = (token: string, id: string) => send<void>(token, `/entries/${id}`, "DELETE")
export const decideKpiEntry = (
  token: string,
  id: string,
  input: { from: KpiEntryStatus; to: "ACCEPTED" | "REFUSED"; reason: string | null }
) => send<KpiEntry>(token, `/entries/${id}/decision`, "POST", input)

export const listKpiReviews = (token: string, scorecardId: string) => read<KpiReviews>(token, `/scorecards/${scorecardId}/reviews`)
export const getKpiReview = (token: string, id: string) => read<KpiReviewDetail>(token, `/reviews/${id}`)
export const checkKpiMonth = (
  token: string,
  scorecardId: string,
  input: { month: string; seenScore: string; comment: string | null; reason: string | null }
) => send<KpiReview>(token, `/scorecards/${scorecardId}/reviews`, "POST", input)
export const saveFinalScore = (
  token: string,
  scorecardId: string,
  input: { seenScore: string; noResultLineIds: string[]; comment: string | null }
) => send<KpiReview>(token, `/scorecards/${scorecardId}/final`, "POST", input)
export const reopenFinalScore = (token: string, scorecardId: string, reason: string) =>
  send<{ ok: true }>(token, `/scorecards/${scorecardId}/reopen`, "POST", { reason })
export const replyToKpiReview = (token: string, id: string, input: { agreed: boolean; reply: string | null }) =>
  send<KpiReview>(token, `/reviews/${id}/reply`, "POST", input)

export const listTeamPeriods = (token: string) => read<KpiPeriod[]>(token, "/team/periods")
export const listTeamScorecards = (token: string, periodId: string) =>
  read<KpiScorecardRow[]>(token, `/team?periodId=${encodeURIComponent(periodId)}`)

/** `counted` of `total`. The two are the same for a KPI that is a number. */
export interface KpiTotal {
  counted: number
  total: number
  /** For a KPI that adds up taka. */
  amount?: string
}
export interface KpiTrend {
  /** Like 2026-12. Only the months that have started. */
  months: string[]
  people: Array<{ scorecardId: string; employee: KpiPerson; marks: Array<{ earned: string; measuredMarks: string }> }>
  metrics: Array<{ key: string; title: string; kind: KpiLineKind; unit: string; months: KpiTotal[]; all: KpiTotal }>
  coverage: {
    people: number
    without: Array<{ id: string; fullName: string; employeeCode: string }>
    kpis: number
    kpisWithoutResult: number
    waitingCount: number
  }
  readAt: string
}
/** `team` is the caller's own people. `all` is everybody, for HR. */
export const getKpiTrend = (token: string, scope: "team" | "all", periodId: string) =>
  read<KpiTrend>(token, `${scope === "team" ? "/team" : ""}/trend?periodId=${encodeURIComponent(periodId)}`)

export const listKpiMetrics = (token: string) => read<KpiMetric[]>(token, "/metrics")
export const listKpiPeriods = (token: string) => read<KpiPeriodRow[]>(token, "/periods")
export const createKpiPeriod = (token: string, input: KpiPeriodInput) => send<KpiPeriodRow>(token, "/periods", "POST", input)
export const updateKpiPeriod = (token: string, id: string, input: KpiPeriodInput) =>
  send<KpiPeriodRow>(token, `/periods/${id}`, "PATCH", input)
export const deleteKpiPeriod = (token: string, id: string) => send<void>(token, `/periods/${id}`, "DELETE")

export const listScorecards = (token: string, periodId: string) =>
  read<KpiScorecardRow[]>(token, `/scorecards?periodId=${encodeURIComponent(periodId)}`)
export const createScorecard = (token: string, input: { periodId: string; employeeId: string }) =>
  send<KpiScorecard>(token, "/scorecards", "POST", input)
export const saveScorecardLines = (
  token: string,
  id: string,
  input: { revision: number; reason: string | null; lines: KpiLineInput[] }
) => send<KpiScorecard>(token, `/scorecards/${id}/lines`, "PUT", input)

/** The target on the Sales overview, for the dates of this scorecard. HR only. */
export interface KpiSalesTarget {
  /** Null when Sales has no target for these dates. */
  suggested: string | null
  years: Array<{ year: number; from: string; to: string; yearlyTarget: string | null; amount: string | null }>
  /** Sales changed its target after HR last saved the KPIs. */
  changed: { before: string | null; now: string | null } | null
}
export const getKpiSalesTarget = (token: string, id: string) => read<KpiSalesTarget>(token, `/scorecards/${id}/sales-target`)
/** HR saw the change, and leaves the KPI target as it is. */
export const keepKpiTarget = (token: string, id: string, now: string | null) =>
  send<void>(token, `/scorecards/${id}/sales-target/keep`, "POST", { now })

export const startScorecard = (token: string, id: string, revision: number) =>
  send<KpiScorecard>(token, `/scorecards/${id}/start`, "POST", { revision })
export const deleteScorecard = (token: string, id: string) => send<void>(token, `/scorecards/${id}`, "DELETE")
