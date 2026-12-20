/**
 * The funnel's name column. It was headed "Project Name" on the team's sheet,
 * but a Project is now its own record (ADR 0005), and the funnel lists an
 * Opportunity only after its quotation or proposal has been sent.
 */
export const FUNNEL_NAME_HEADING = "Opportunity name"

export const FUNNEL_NAME_HELP =
  "The name of the Opportunity. The funnel lists an Opportunity only after its quotation or proposal has been sent."

/** Days to the closing date, in plain words (owner, 2026-10-13). */
export function daysLeftText(days: number | null): string {
  if (days === null) return "No date"
  if (days === 0) return "Today"
  if (days < 0) return `Overdue ${-days} ${-days === 1 ? "day" : "days"}`
  return `${days} ${days === 1 ? "day" : "days"}`
}

/** The strip's Coverage tile. Missing facts are words, never 0×. */
export function coverageText(s: { coverage: string | null; targetMet: boolean; target: string | null }): string {
  if (s.targetMet) return "Target met"
  if (s.target === null) return "No target set"
  if (s.coverage === null) return "No open quotes"
  return `${s.coverage}×`
}
