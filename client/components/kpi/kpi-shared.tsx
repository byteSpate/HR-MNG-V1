"use client"

import type { ReactNode } from "react"

import { PanelTable } from "@/components/dashboard/record-kit"
import type { TableCell } from "@/components/dashboard/types"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import type { KpiPeriod, KpiScorecardRow } from "@/lib/api/kpi"
import { periodLabel, plainNumber } from "@/lib/kpi"

/** Every KPI query starts with this, so one save refreshes them all. */
export const KPI_KEY = "kpi"

export function PeriodSelect({
  periods,
  value,
  onChange,
}: {
  periods: readonly KpiPeriod[]
  value: string
  onChange: (id: string) => void
}) {
  const chosen = periods.find((period) => period.id === value)
  return (
    <Select value={value} onValueChange={(next) => next && onChange(next as string)}>
      <SelectTrigger aria-label="KPI period" className="h-9 max-w-full border-line text-body-sm font-semibold">
        <SelectValue>
          {() =>
            chosen ? (
              <span className="truncate">
                {chosen.name}
                <span className="max-sm:hidden"> ({periodLabel(chosen)})</span>
              </span>
            ) : (
              "Choose a period"
            )
          }
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {periods.map((period) => (
          <SelectItem key={period.id} value={period.id}>
            {period.name} ({periodLabel(period)})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

function scoreCell(row: KpiScorecardRow): TableCell {
  if (!row.score) return { text: "Not started" }
  if (Number(row.score.measuredMarks) === 0) return { text: "No result yet" }
  return {
    text: `${plainNumber(row.score.earned)} marks`,
    sub: row.rating ?? `of ${plainNumber(row.score.measuredMarks)} that have a result`,
    weight: 700,
  }
}

export function ScorecardsTable({
  rows,
  hrefFor,
  placesFor,
  isLoading,
  isError,
  onRetry,
  emptyTitle,
  emptyBody,
}: {
  rows: readonly KpiScorecardRow[]
  hrefFor: (row: KpiScorecardRow) => string
  /** Names of a row for the in-app guide. */
  placesFor: (row: KpiScorecardRow) => string
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  emptyTitle: string
  emptyBody: string
}) {
  return (
    <PanelTable
      cols="1.5fr 1fr 0.7fr 1.2fr 0.8fr"
      headers={["Employee", "KPIs", "Status", "Score so far", "To check"]}
      rows={rows.map((row) => [
        { text: row.employee.fullName, sub: `${row.employee.employeeCode} · ${row.employee.designation}`, weight: 600 },
        { text: String(row.lineCount), sub: `${plainNumber(row.totalMarks)} of 100 marks set` },
        row.status === "DRAFT"
          ? { tag: "Draft", tone: "yellow" }
          : row.rating
            ? { tag: "Final", tone: "neutral" }
            : { tag: "Started", tone: "green" },
        scoreCell(row),
        row.waitingCount > 0 ? { tag: `${row.waitingCount} waiting`, tone: "yellow" } : { text: "None" },
      ])}
      rowHrefs={rows.map(hrefFor)}
      rowGuides={rows.map(placesFor)}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      emptyTitle={emptyTitle}
      emptyBody={emptyBody}
    />
  )
}
