"use client"

/**
 * The forecast on the Funnel and the Opportunities page (owner, 2026-12-20).
 * The server reads each Opportunity's group from its sales stage; this file only
 * names the groups, so the two pages cannot word them differently.
 */

import { PanelAlert, TONE } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { Tone } from "@/components/dashboard/types"
import { taka } from "@/components/sales/shared/sales-shared"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { ForecastKey, ForecastTotals } from "@/lib/api/types"
import { cn } from "@/lib/utils"

export const FORECASTS: ForecastKey[] = ["PIPELINE", "BEST_CASE", "COMMIT", "NOT_SET"]

export const FORECAST_LABEL: Record<ForecastKey, string> = {
  PIPELINE: "Pipeline",
  BEST_CASE: "Best Case",
  COMMIT: "Commit",
  NOT_SET: "Not set",
}

/** Which sales stages a group holds, in the words on the stage list. */
export const FORECAST_HELP: Record<ForecastKey, string> = {
  PIPELINE: "Sales stages 1 to 4",
  BEST_CASE: "Sales stages 5 to 7",
  COMMIT: "Sales stages 8 to 10",
  NOT_SET: "No sales stage yet",
}

const FORECAST_TONE: Record<ForecastKey, Tone> = {
  PIPELINE: "neutral",
  BEST_CASE: "yellow",
  COMMIT: "green",
  NOT_SET: "neutral",
}

/** A closed Opportunity has no forecast: its status says what happened. */
export function ForecastTag({ forecast }: { forecast: ForecastKey | null }) {
  if (forecast === null) return <span className={TONE.muted}>-</span>
  if (forecast === "NOT_SET") return <span className={cn("whitespace-nowrap", TONE.muted)}>{FORECAST_LABEL.NOT_SET}</span>
  return <Tag label={FORECAST_LABEL[forecast]} tone={FORECAST_TONE[forecast]} />
}

const ANY = "ANY"

export function ForecastSelect({
  value,
  onChange,
  className,
}: {
  value: ForecastKey | undefined
  onChange: (next: ForecastKey | undefined) => void
  className?: string
}) {
  return (
    <Select value={value ?? ANY} onValueChange={(next) => onChange(!next || next === ANY ? undefined : (next as ForecastKey))}>
      <SelectTrigger aria-label="Forecast" className={className}>
        <SelectValue>{() => (value ? FORECAST_LABEL[value] : "Any forecast")}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ANY}>Any forecast</SelectItem>
        {FORECASTS.map((key) => (
          <SelectItem key={key} value={key}>
            {FORECAST_LABEL[key]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * Each group's total over the whole filtered view. Absent totals mean a new view
 * is loading: the old figures beside new filters would read as their answer.
 */
export function ForecastTotalsRow({ totals, error }: { totals: ForecastTotals | undefined; error?: string | null }) {
  if (error) return <PanelAlert>{error}</PanelAlert>
  return (
    <dl aria-label="Forecast totals" aria-busy={!totals} className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line lg:grid-cols-4">
      {FORECASTS.map((key) => {
        const group = totals?.[key]
        return (
          <div key={key} className="min-w-0 bg-surface px-4 py-3">
            <dt className="flex flex-wrap items-baseline justify-between gap-x-2 text-caption font-bold text-ink">
              {FORECAST_LABEL[key]}
              <span className={cn("font-normal", TONE.muted)}>{FORECAST_HELP[key]}</span>
            </dt>
            <dd className="mt-1 min-h-6">
              {!group ? null : group.value === null ? (
                <span className={cn("text-body-sm", TONE.muted)}>{group.count === 0 ? "None" : "No prices yet"}</span>
              ) : (
                <span className="text-body font-semibold tabular-nums [overflow-wrap:anywhere]">{taka(group.value)}</span>
              )}
            </dd>
            <dd className={cn("min-h-4 text-caption", TONE.muted)}>
              {group && group.count > 0
                ? `${group.count} ${group.count === 1 ? "Opportunity" : "Opportunities"}${group.unpricedCount > 0 ? `, ${group.unpricedCount} with no price` : ""}`
                : null}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}
