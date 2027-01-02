import type { StageDateRow } from "@/lib/api/types"

/**
 * Small rules for the date boxes on an Opportunity (owner, 2026-12-20). The
 * server checks all of it again; this only stops a date it would refuse.
 * Dates are YYYY-MM-DD text, which compares in date order.
 */

/**
 * The first day a new move may have: the day of the stage it leaves. An
 * Opportunity with only its opening Technical stage has no limit, because the
 * server may move that one back. A sales stage has no opening one, so its only
 * stage still sets the limit. Undefined means no limit.
 */
export function earliestMove(kind: "TECHNICAL" | "SALES", rows: StageDateRow[]): string | undefined {
  const current = rows.find((r) => r.isCurrent)
  if (!current?.reachedOn) return undefined
  return kind === "TECHNICAL" && rows.length === 1 ? undefined : current.reachedOn
}

export const quarterOf = (day: string) => `Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1} ${day.slice(0, 4)}`

/** Said only when the Won date puts the sale in another quarter than today's. */
export function quarterNote(wonOn: string, today: string): string | null {
  return wonOn && quarterOf(wonOn) !== quarterOf(today) ? `This sale will count in ${quarterOf(wonOn)}.` : null
}

export function startNote(wonOn: string, goLive: string): string | null {
  return wonOn && wonOn < goLive ? "This is before the app started, so money cannot be recorded on this sale." : null
}
