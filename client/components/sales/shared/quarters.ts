/**
 * The quarters a person can pick on the Funnel and the Opportunities page
 * (owner, 2026-12-20): every one of this year and the next two, because many
 * Opportunities are planned that far ahead. Calendar quarters, as Targets use.
 */

export interface QuarterChoice {
  value: string
  label: string
}

/** "No quarter filter". Never sent to the server. */
export const ALL_QUARTERS = "ALL"
export const NO_CLOSING_DATE = "NONE"
const YEARS_AHEAD = 2

/** "2026-Q4": the form the server reads. */
export function currentQuarter(now: Date): string {
  return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`
}

export function quarterChoices(now: Date): QuarterChoice[] {
  const current = currentQuarter(now)
  return Array.from({ length: YEARS_AHEAD + 1 }, (_, i) => now.getFullYear() + i).flatMap((year) =>
    [1, 2, 3, 4].map((quarter) => {
      const value = `${year}-Q${quarter}`
      const label = `Q${quarter} ${year}`
      return { value, label: value === current ? `This quarter (${label})` : label }
    })
  )
}

export function quarterFilterChoices(now: Date): QuarterChoice[] {
  return [
    { value: ALL_QUARTERS, label: "All quarters" },
    { value: NO_CLOSING_DATE, label: "No closing date" },
    ...quarterChoices(now),
  ]
}
