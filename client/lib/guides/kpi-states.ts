/** Which steps of the KPI guides can be shown now, read from the data that the page already has. */

import type { KpiReviews, KpiScorecardResult, KpiScorecardRow } from "@/lib/api/kpi"
import { canAddTo } from "@/lib/kpi"
import { UI } from "./guides"
import type { StepStates, Words } from "./run"

type Row = Pick<KpiScorecardRow, "status" | "totalMarks" | "rating" | "waitingCount" | "employee">

const isFull = (card: { totalMarks: string }) => Number(card.totalMarks) === 100

/** Keeps only the steps that have a reason to wait. */
const only = (states: Record<string, Words | "hide" | false>): StepStates =>
  Object.fromEntries(Object.entries(states).filter(([, state]) => state)) as StepStates

export const listStates = (hasPeriod: boolean, rows: readonly Row[]): StepStates =>
  only({
    person: !hasPeriod && UI.noPeriod,
    kpis: !rows.some((row) => row.status === "DRAFT") && UI.noDraft,
    start: !rows.some((row) => row.status === "DRAFT" && isFull(row)) && UI.noFullDraft,
    check: !rows.some((row) => row.waitingCount > 0) && UI.noResult,
    again: !rows.some((row) => row.rating) && UI.noFinal,
  })

export function listFacts(hasPeriod: boolean, rows: readonly Row[]): string[] {
  const facts = { period: hasPeriod, person: rows.length > 0, kpis: rows.some(isFull), start: rows.some((row) => row.status === "ACTIVE") }
  return Object.entries(facts).filter(([, isTrue]) => isTrue).map(([step]) => step)
}

const isOwn = (row: Row, code: string | null | undefined) => !!code && row.employee.employeeCode === code

/** Rows that HR can work on. Nobody works on their own scorecard. */
export const othersOf = <T extends Row>(rows: readonly T[], code: string | null | undefined) => rows.filter((row) => !isOwn(row, code))

export function rowPlaces(row: Row, code: string | null | undefined): string {
  if (isOwn(row, code)) return ""
  const isDraft = row.status === "DRAFT"
  return [isDraft && "draft-row", isDraft && isFull(row) && "ready-row", row.waitingCount > 0 && "waiting-row", row.rating && "final-row"]
    .filter(Boolean)
    .join(" ")
}

/** On one person's scorecard. The steps of the list page wait. */
export function cardStates(card: KpiScorecardResult, isSuperAdmin: boolean): StepStates {
  const isDraft = card.status === "DRAFT"
  return only({
    period: UI.noPeriod,
    person: UI.noPeriod,
    kpis: !isDraft && UI.noDraft,
    start: !(isDraft && isFull(card)) && UI.noFullDraft,
    check: !(card.canDecide && card.lines.some((line) => line.result.waitingCount > 0)) && UI.noResult,
    again: !(card.final && isSuperAdmin) && UI.noFinal,
  })
}

export function myStates(card: KpiScorecardResult, reviews: KpiReviews | undefined): StepStates {
  const counted = card.lines.filter((line) => line.metricKey)
  const byHand = card.lines.filter((line) => !line.metricKey)
  const waitsForAnswer = (review: { agreed: boolean | null } | null) => review !== null && review.agreed === null
  const canAnswer = !!reviews?.canReply && [...reviews.months.map((month) => month.latest), reviews.final.saved].some(waitsForAnswer)
  return only({
    proof: counted.length === 0 ? "hide" : !counted.some((line) => line.result.evidenceCount) && UI.nothingCounted,
    add: byHand.length === 0 ? "hide" : !byHand.some((line) => canAddTo(card, line)) && UI.nothingToAdd,
    reply: !canAnswer && UI.nothingToAnswer,
  })
}

export const teamStates = (people: number): StepStates => only({ team: people === 0 && UI.noTeam, open: people === 0 && UI.noTeam })
