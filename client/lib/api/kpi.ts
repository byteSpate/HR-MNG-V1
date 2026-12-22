import { apiFetch } from "./client"

export type KpiLineKind = "COUNT" | "RATE" | "DELIVERABLE"

export interface KpiMetric {
  key: string
  version: number
  title: string
  kind: KpiLineKind
  unit: string
  description: string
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
  checkpoints: KpiCheckpoint[]
}

export interface KpiLineResult {
  /** COUNTED includes a real zero. The others mean there is no number to show. */
  state: "COUNTED" | "NO_RESULT_YET" | "NOT_STARTED"
  actual: string | null
  attainmentPercent: string | null
  earned: string | null
  evidenceCount: number | null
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
  canAdd: boolean
  canDecide: boolean
  /** Won deals with no winner or no date. Sent to HR only. */
  uncountedWins: number | null
  readAt: string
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

export interface KpiEvidenceDeal {
  opportunityId: string
  serial: string
  /** YYYY-MM-DD, the day in Dhaka. */
  wonOn: string
  /** Null when the reader cannot open this deal in the Sales Hub. */
  names: { deal: string; customer: string } | null
}
export interface KpiEvidence {
  total: number
  deals: KpiEvidenceDeal[]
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

export const listTeamPeriods = (token: string) => read<KpiPeriod[]>(token, "/team/periods")
export const listTeamScorecards = (token: string, periodId: string) =>
  read<KpiScorecardRow[]>(token, `/team?periodId=${encodeURIComponent(periodId)}`)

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
export const startScorecard = (token: string, id: string, revision: number) =>
  send<KpiScorecard>(token, `/scorecards/${id}/start`, "POST", { revision })
export const deleteScorecard = (token: string, id: string) => send<void>(token, `/scorecards/${id}`, "DELETE")
