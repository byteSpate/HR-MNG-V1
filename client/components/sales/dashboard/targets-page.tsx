"use client"

import { useState } from "react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import { ChartCard, Legend } from "@/components/sales/dashboard/charts"
import { PartState, PersonPicker, useOverviewPart, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { QuarterTable } from "@/components/sales/dashboard/quarter-table"
import { TargetEditor } from "@/components/sales/dashboard/target-editor"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { DashboardStat, SalesDashboardParts, SalesTargetQuarter } from "@/lib/api/types"
import { lakh, lakhNumber } from "@/lib/sales-overview"

type TargetRow = SalesDashboardParts["targets"]["targets"][number]

/** What was asked for beside what was won. The part missed before sits on top of the plan. */
function TargetChart({ quarters }: { quarters: SalesTargetQuarter[] }) {
  const max = Math.max(...quarters.flatMap((q) => [Number(q.target ?? 0), Number(q.valueWon)]))
  const hasCarried = quarters.some((q) => Number(q.carried ?? 0) > 0)
  /** 11rem is the room left under the number in a 13rem chart. */
  const height = (amount: number) => ({ height: `calc(11rem * ${amount / max})` })
  return (
    <ChartCard title="Target and won, each quarter" sub="In lakh taka" className="lg:col-span-8">
      <Legend
        items={[
          { fill: "bg-ink-faint", label: "Plan" },
          ...(hasCarried ? [{ fill: "bg-chart-carried", label: "Missed before, added here" }] : []),
          { fill: "bg-info", label: "Won" },
        ]}
      />
      {max === 0 ? (
        <Text variant="muted">No target is set and nothing is won yet.</Text>
      ) : (
        <div>
          <div className="grid h-52 grid-cols-4 gap-2 border-b border-line-strong sm:gap-6">
            {quarters.map((q) => {
              const target = q.target === null ? null : Number(q.target)
              const carried = Number(q.carried ?? 0)
              const won = Number(q.valueWon)
              return (
                <div
                  key={q.quarter}
                  role="img"
                  aria-label={`Q${q.quarter}: ${target === null ? "no target" : `target ${lakh(target)}`}, ${q.phase === "upcoming" ? "not started" : `won ${lakh(won)}`}`}
                  className="flex min-w-0 items-end justify-center gap-1 text-caption font-semibold tabular-nums"
                >
                  {target !== null ? (
                    <span className="flex w-2/5 max-w-12 flex-col items-center">
                      {lakhNumber(target)}
                      {carried > 0 ? <span className="w-full rounded-t-sm bg-chart-carried" style={height(carried)} /> : null}
                      <span className={`w-full bg-ink-faint ${carried > 0 ? "" : "rounded-t-sm"}`} style={height(target - carried)} />
                    </span>
                  ) : null}
                  {q.phase !== "upcoming" ? (
                    <span className="flex w-2/5 max-w-12 flex-col items-center">
                      {lakhNumber(won)}
                      <span className="w-full rounded-t-sm bg-info" style={height(won)} />
                    </span>
                  ) : null}
                </div>
              )
            })}
          </div>
          <div aria-hidden className="mt-1 grid grid-cols-4 gap-2 text-center text-body-sm font-semibold sm:gap-6">
            {quarters.map((q) => <span key={q.quarter}>Q{q.quarter}</span>)}
          </div>
        </div>
      )}
    </ChartCard>
  )
}

function YearlyTargets({ rows, calendarYear, mayChange, onChange }: {
  rows: TargetRow[]
  calendarYear: number
  mayChange: (row: TargetRow) => boolean
  onChange: (row: TargetRow) => void
}) {
  return (
    <ChartCard title="Yearly target" sub={`For ${calendarYear}. It is split over the quarters it covers`} className="lg:col-span-4">
      <ul className="divide-y divide-line border-t border-line">
        {rows.map((row) => (
          <li key={row.employeeId} className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 py-2 text-body-sm">
            <span className="min-w-0 flex-1 font-semibold">{row.employeeName}</span>
            <span className={row.yearlyTarget === null ? "text-ink-muted" : "tabular-nums"}>
              {row.yearlyTarget === null ? "Not set" : lakh(row.yearlyTarget, 5)}
            </span>
            {mayChange(row) ? (
              <Button
                variant="outline"
                className="h-7 px-3 text-body-sm"
                aria-label={`${row.yearlyTarget === null ? "Set" : "Change"} the target of ${row.employeeName}`}
                onClick={() => onChange(row)}
              >
                {row.yearlyTarget === null ? "Set" : "Change"}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}

/** Profit on the products of the won Opportunities. The server says what it could not count. */
function MarginCard({ margin }: { margin: DashboardStat[] }) {
  return (
    <ChartCard title="Margin" sub="Profit on the products of the Opportunities won">
      <dl className="grid gap-4 sm:grid-cols-2">
        {margin.map((stat, i) => (
          <div key={stat.label}>
            <dt className="text-body-sm text-ink-muted">{i === 0 ? "This quarter" : "This year"}</dt>
            <dd>
              <span className="block font-heading text-title font-bold tabular-nums">{stat.value}</span>
              <span className="block text-caption text-ink-muted">{stat.sub}</span>
            </dd>
          </div>
        ))}
      </dl>
    </ChartCard>
  )
}

export function TargetsPage() {
  const { isAdmin, canSetTarget } = useOverviewScope()
  const query = useOverviewPart("targets")
  const { data } = query
  const [editing, setEditing] = useState<TargetRow | null>(null)
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <PageHeader
        kicker={data ? `Sales · ${data.calendarYear}` : "Sales"}
        title="Targets"
        sub={
          !data || data.scope === "me"
            ? "The target of each quarter, and what was won."
            : `${data.scope === "all" ? "The whole team" : data.employeeName}. The target of each quarter, and what was won.`
        }
        aside={<PersonPicker />}
      />
      <PartState
        query={query}
        loading={
          <div className="grid gap-4 lg:grid-cols-12">
            <Skeleton className="h-80 w-full lg:col-span-8" />
            <Skeleton className="h-80 w-full lg:col-span-4" />
          </div>
        }
      >
        {({ quarters, targets, margin, calendarYear }) => (
          <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-12">
              <TargetChart quarters={quarters} />
              <YearlyTargets
                rows={targets}
                calendarYear={calendarYear}
                // Hidden, not disabled: only an admin may set their own target.
                mayChange={(row) => canSetTarget && (isAdmin || !row.isYou)}
                onChange={(row) => { setEditing(row); setIsOpen(true) }}
              />
            </div>
            <QuarterTable quarters={quarters} />
            <MarginCard margin={margin} />
            {/* The figures are live, not frozen at the end of a quarter,
                because freezing them would hide a correction. */}
            <Text variant="muted" className="max-w-[68ch]">
              If a person misses a quarter, the missing amount is added to their next quarter. These numbers are counted
              live. If a Sales Admin corrects a Won Opportunity, a past quarter can change, and so can the targets after it.
            </Text>
          </div>
        )}
      </PartState>
      {editing && data ? (
        <TargetEditor
          employeeId={editing.employeeId}
          employeeName={editing.employeeName}
          calendarYear={data.calendarYear}
          open={isOpen}
          onOpenChange={setIsOpen}
        />
      ) : null}
    </>
  )
}
