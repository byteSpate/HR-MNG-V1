"use client"

import { useState } from "react"

import { FORECASTS, FORECAST_HELP, FORECAST_LABEL } from "@/components/sales/shared/forecast"
import { taka } from "@/components/sales/shared/sales-shared"
import type { ForecastKey, ForecastTotals } from "@/lib/api/types"
import { cn } from "@/lib/utils"

/**
 * One green for each forecast group, deeper as the sale gets surer, and grey
 * for "nobody said". The Sales stage meter on an Opportunity uses the same
 * ones, so the two screens explain each other.
 */
export const FORECAST_FILL: Record<ForecastKey, string> = {
  PIPELINE: "bg-success-line",
  BEST_CASE: "bg-success-bright",
  COMMIT: "bg-action-hover",
  NOT_SET: "bg-line-strong",
}

/** Whole percent. The parts are shares of one total, so a tiny part says "under 1%", never 0%. */
function share(value: number, total: number): string {
  if (total <= 0 || value <= 0) return ""
  const percent = (value * 100) / total
  return percent < 1 ? "under 1%" : `${Math.round(percent)}%`
}

/**
 * The ongoing value, split into its four forecast groups (owner, 2026-12-31).
 * The four add up to the ongoing value, so one bar shows it, and shows how
 * much still has no sales stage. Pressing a group filters the list.
 */
export function ForecastBar({ totals, value, onChange }: { totals: ForecastTotals; value: ForecastKey | null; onChange: (next: ForecastKey | null) => void }) {
  const amount = (key: ForecastKey) => Number(totals[key].value ?? 0)
  const total = FORECASTS.reduce((sum, key) => sum + amount(key), 0)
  // On a phone the numbers are on request: the list comes first.
  const [isOpen, setOpen] = useState(false)
  const toggle = (key: ForecastKey) => onChange(value === key ? null : key)

  return (
    <div role="group" aria-label="Forecast" className="border-b border-line px-4 py-4 sm:px-5">
      <div className="mb-2 flex items-center justify-between gap-3 text-caption font-bold text-ink">
        Forecast
        <button type="button" aria-expanded={isOpen || !!value} onClick={() => { setOpen(!isOpen && !value); if (value) onChange(null) }} className="inline-flex min-h-11 cursor-pointer items-center text-action-ink underline underline-offset-2 focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none md:hidden">
          {isOpen || value ? "Hide the numbers" : "See the numbers"}
        </button>
      </div>
      {total > 0 ? (
        <div aria-hidden className="flex h-2 gap-0.5 overflow-hidden rounded-full">
          {FORECASTS.filter((key) => amount(key) > 0).map((key) => (
            <span
              key={key}
              className={cn("min-w-1 transition-opacity duration-150", FORECAST_FILL[key], value && value !== key ? "opacity-35" : "")}
              style={{ flexGrow: amount(key), flexBasis: 0 }}
            />
          ))}
        </div>
      ) : null}
      <div className={cn("mt-3 grid-cols-2 items-start gap-2 md:grid lg:grid-cols-4", isOpen || value ? "grid" : "hidden")}>
        {FORECASTS.map((key) => {
          const group = totals[key]
          const on = value === key
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(key)}
              className={cn(
                "min-w-0 cursor-pointer rounded-md px-2 py-2 text-left transition-[background-color,opacity] duration-150 hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
                on ? "bg-action-soft hover:bg-action-soft" : "",
                value && !on ? "opacity-60" : ""
              )}
            >
              <span className="flex items-center gap-1.5 text-caption font-semibold text-ink">
                <span aria-hidden className={cn("size-2 shrink-0 rounded-sm", FORECAST_FILL[key])} />
                {FORECAST_LABEL[key]}
                <span className="font-normal text-ink-muted tabular-nums">{share(amount(key), total)}</span>
              </span>
              <span className="mt-0.5 block text-lead font-bold tabular-nums [overflow-wrap:anywhere]">
                {group.count === 0 ? "None" : group.value === null ? "No prices yet" : taka(group.value)}
              </span>
              <span className="block text-caption text-ink-muted">
                {group.count > 0 ? `${group.count} ${group.count === 1 ? "Opportunity" : "Opportunities"}${group.unpricedCount > 0 && group.value !== null ? `, ${group.unpricedCount} with no price` : ""}. ` : ""}
                {FORECAST_HELP[key]}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
