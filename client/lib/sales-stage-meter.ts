import { salesStagesFor } from "@/lib/api/sales/sales-stages"
import type { ForecastKey, SalesStage, SalesTrack } from "@/lib/api/types"

/**
 * The sales stage as a meter of ten blocks in three groups (owner,
 * 2026-12-31). The groups are the server's forecast groups: a hand copy of
 * `RANGE` in `server/src/modules/sales/sales.forecast.ts`. Keep them in step.
 */
const GROUPS = [
  { forecast: "PIPELINE", from: 0, to: 4 },
  { forecast: "BEST_CASE", from: 4, to: 7 },
  { forecast: "COMMIT", from: 7, to: 10 },
] as const

export interface MeterStage {
  stage: SalesStage
  /** 1 to 10. */
  number: number
  reached: boolean
  current: boolean
}

export interface SalesStageMeter {
  /** 1 to 10, or 0 when nobody has placed it. */
  position: number
  forecast: ForecastKey
  next: SalesStage | null
  groups: { forecast: ForecastKey; range: string; stages: MeterStage[] }[]
}

export function salesStageMeter(track: SalesTrack, stage: SalesStage | null): SalesStageMeter {
  const stages = salesStagesFor(track)
  const index = stage ? stages.indexOf(stage) : -1
  return {
    position: index + 1,
    forecast: GROUPS.find((g) => index >= g.from && index < g.to)?.forecast ?? "NOT_SET",
    next: stages[index + 1] ?? null,
    groups: GROUPS.map((g) => ({
      forecast: g.forecast,
      range: `${g.from + 1} to ${g.to}`,
      stages: stages.slice(g.from, g.to).map((s, i) => ({ stage: s, number: g.from + i + 1, reached: g.from + i <= index, current: g.from + i === index })),
    })),
  }
}
