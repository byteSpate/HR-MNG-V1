"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { RiArrowDownSLine, RiArrowUpSLine } from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import { ChartCard, FOCUS, FORECAST_FILL, Legend, Segments, TargetBar } from "@/components/sales/dashboard/charts"
import { useOverviewPerson } from "@/components/sales/dashboard/overview-person"
import { PartState, stagger, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { Skeleton } from "@/components/ui/skeleton"
import { getSalesDashboardPart } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { ForecastKey, SalesTeamRow } from "@/lib/api/types"
import { lakh, lakhNumber, opportunities, plural } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

function QuarterCard({ team, quarter }: { team: SalesTeamRow[]; quarter: number }) {
  const max = Math.max(...team.flatMap((row) => [Number(row.valueWon), Number(row.target ?? 0)])) * 1.05
  return (
    <ChartCard title={`Q${quarter} against target`} sub="The target includes what the person missed before" className="lg:col-span-6">
      <Legend items={[{ fill: "bg-info", label: "Won" }, { fill: "bg-ink", label: "Line: target" }]} />
      <ul className="space-y-4">
        {team.map((row) => (
          <li key={row.employeeId} className="space-y-2">
            <div className="flex flex-wrap justify-between gap-x-3 text-body-sm">
              <span className="font-semibold">{row.employeeName}</span>
              <span className="tabular-nums">
                <strong className="font-bold">{lakh(row.valueWon)}</strong>{" "}
                <span className="text-ink-muted">{row.target === null ? "won, no target" : `of ${lakh(row.target)}`}</span>
              </span>
            </div>
            <TargetBar won={Number(row.valueWon)} target={row.target === null ? null : Number(row.target)} max={max} />
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}

/** The surest money first, so the dark end always starts at the same place. */
const SUREST_FIRST: ForecastKey[] = ["COMMIT", "BEST_CASE", "PIPELINE", "NOT_SET"]

function OpenMoney({ team }: { team: SalesTeamRow[] }) {
  const openOf = (row: SalesTeamRow) => Object.values(row.forecast).reduce((n, group) => n + Number(group.value ?? 0), 0)
  const max = Math.max(...team.map(openOf))
  const hasNoStage = team.some((row) => row.forecast.NOT_SET.value !== null)
  const keys = SUREST_FIRST.filter((key) => key !== "NOT_SET" || hasNoStage)
  return (
    <ChartCard title="Money still open, each person" sub="How sure we are, in lakh taka" className="lg:col-span-6">
      <Legend items={keys.map((key) => ({ fill: FORECAST_FILL[key].fill, label: FORECAST_FILL[key].label }))} />
      <ul className="space-y-4">
        {team.map((row) => {
          const unpriced = Object.values(row.forecast).reduce((n, group) => n + group.unpricedCount, 0)
          const open = openOf(row)
          return (
            <li key={row.employeeId} className="space-y-2">
              <div className="flex flex-wrap justify-between gap-x-3 text-body-sm">
                <span className="font-semibold">{row.employeeName}</span>
                <span className="tabular-nums">
                  {unpriced > 0 ? <span className="text-ink-muted">{unpriced} with no price yet </span> : null}
                  <strong className="font-bold">{open > 0 ? lakh(open) : row.ongoing > 0 ? "" : "Nothing open"}</strong>
                </span>
              </div>
              {open > 0 ? (
                <Segments
                  total={max}
                  parts={keys.map((key) => ({
                    value: Number(row.forecast[key].value ?? 0),
                    text: lakhNumber(row.forecast[key].value ?? 0),
                    fill: FORECAST_FILL[key].fill,
                    label: FORECAST_FILL[key].label,
                  }))}
                />
              ) : null}
            </li>
          )
        })}
      </ul>
    </ChartCard>
  )
}

const COLUMNS = [
  { key: "employeeName", label: "Person" },
  { key: "yearlyTarget", label: "Yearly target" },
  { key: "yearWon", label: "Won this year" },
  { key: "yearPercent", label: "Reached" },
  { key: "yearDealsWon", label: "Opportunities won" },
  { key: "ongoing", label: "Open now" },
] as const satisfies { key: keyof SalesTeamRow; label: string }[]
type SortKey = (typeof COLUMNS)[number]["key"]

const showOf = (row: SalesTeamRow): Record<SortKey, string> => ({
  employeeName: row.employeeName,
  yearlyTarget: row.yearlyTarget === null ? "Not set" : lakh(row.yearlyTarget, 5),
  yearWon: lakh(row.yearWon, 5),
  yearPercent: row.yearPercent === null ? "—" : `${row.yearPercent}%`,
  yearDealsWon: String(row.yearDealsWon),
  ongoing: String(row.ongoing),
})

/** Somebody with no target goes last whichever way the column is sorted. */
function sortTeam(team: SalesTeamRow[], key: SortKey, direction: 1 | -1): SalesTeamRow[] {
  return [...team].sort((a, b) => {
    const [x, y] = [a[key], b[key]]
    if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0)
    return direction * (key === "employeeName" ? String(x).localeCompare(String(y)) : Number(x) - Number(y))
  })
}

function SeeMore({ name, onPress }: { name: string; onPress: () => void }) {
  return (
    <button
      type="button"
      onClick={onPress}
      aria-label={`See more about ${name}`}
      className={cn("inline-flex min-h-7 items-center rounded-sm px-1 text-body-sm font-semibold whitespace-nowrap hover:underline pointer-coarse:min-h-11", FOCUS)}
    >
      See more<span aria-hidden className="ml-1">→</span>
    </button>
  )
}

function TeamTable({ team, onSee }: { team: SalesTeamRow[]; onSee: (employeeId: string) => void }) {
  const [sort, setSort] = useState<{ key: SortKey; direction: 1 | -1 }>({ key: "yearPercent", direction: -1 })
  const rows = sortTeam(team, sort.key, sort.direction)
  const sortBy = (key: SortKey) =>
    setSort({ key, direction: key === sort.key ? (sort.direction === 1 ? -1 : 1) : key === "employeeName" ? 1 : -1 })
  const cell = "px-4 py-3 text-right tabular-nums first:text-left"
  return (
    <div className="rounded-md border border-line bg-surface">
      <ul className="divide-y divide-line lg:hidden">
        {rows.map((row) => {
          const show = showOf(row)
          return (
            <li key={row.employeeId} className="space-y-1 px-4 py-3">
              <div className="flex items-center justify-between gap-3">
                <span className="text-body font-bold">{row.employeeName}</span>
                <SeeMore name={row.employeeName} onPress={() => onSee(row.employeeId)} />
              </div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-body-sm">
                {COLUMNS.slice(1).map(({ key, label }) => (
                  <div key={key} className="contents">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="text-right font-medium tabular-nums">{show[key]}</dd>
                  </div>
                ))}
              </dl>
            </li>
          )
        })}
      </ul>
      <table className="hidden w-full border-collapse text-body-sm lg:table">
        <thead>
          <tr className="border-b border-line text-caption text-ink-muted">
            {COLUMNS.map(({ key, label }) => {
              const isActive = key === sort.key
              const Arrow = isActive && sort.direction === 1 ? RiArrowUpSLine : RiArrowDownSLine
              return (
                <th
                  key={key}
                  scope="col"
                  aria-sort={isActive ? (sort.direction === 1 ? "ascending" : "descending") : "none"}
                  className={cn(cell, "font-semibold")}
                >
                  <button
                    type="button"
                    onClick={() => sortBy(key)}
                    className={cn("inline-flex min-h-6 items-center gap-0.5 rounded-sm hover:text-ink pointer-coarse:min-h-11", isActive && "text-ink", FOCUS)}
                  >
                    {label}
                    <Arrow className={cn("size-3.5", !isActive && "opacity-30")} aria-hidden />
                  </button>
                </th>
              )
            })}
            <th scope="col" className={cn(cell, "font-semibold")}>Details</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => {
            const show = showOf(row)
            return (
              <tr key={row.employeeId} className="rise-in border-b border-line align-top last:border-b-0 motion-reduce:animate-none" style={stagger(i)}>
                {COLUMNS.map(({ key }) =>
                  key === "employeeName" ? (
                    <th key={key} scope="row" className={cn(cell, "font-semibold")}>{show[key]}</th>
                  ) : (
                    <td key={key} className={cn(cell, key === "yearPercent" && "font-semibold", row[key] === null && "text-ink-muted")}>
                      {show[key]}
                      {key === "yearWon" && row.yearUnpricedWon > 0 ? (
                        <span className="block text-caption text-ink-muted">{row.yearUnpricedWon} with no price yet</span>
                      ) : null}
                    </td>
                  )
                )}
                <td className={cell}><SeeMore name={row.employeeName} onPress={() => onSee(row.employeeId)} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

export function TeamPage() {
  const { accessToken, isReady } = useOverviewScope()
  const { choose } = useOverviewPerson()
  const router = useRouter()
  // Always everybody, whoever the picker on the other pages shows.
  const query = useQuery({
    queryKey: salesKeys.dashboard("team", "all"),
    queryFn: () => getSalesDashboardPart(accessToken!, "team", "all"),
    enabled: isReady,
  })
  const { data } = query
  return (
    <>
      <PageHeader
        kicker={data ? `Sales · Q${data.quarter} ${data.calendarYear}` : "Sales"}
        title="Team"
        sub={
          data
            ? `Each person's results. Since the start: ${opportunities(data.totals.opportunities)}, and work done on ${plural(data.totals.accountsWorkedOn, "account")}.`
            : "Each person's results."
        }
      />
      <PartState
        query={query}
        loading={
          <div className="grid gap-4 lg:grid-cols-2">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        }
      >
        {({ team, quarter }) =>
          team.length === 0 ? (
            <div className="rounded-md border border-line bg-surface px-4 py-4">
              <Text variant="muted">Nobody has access to the Sales Hub yet.</Text>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid gap-4 lg:grid-cols-12">
                <QuarterCard team={team} quarter={quarter} />
                <OpenMoney team={team} />
              </div>
              <TeamTable team={team} onSee={(id) => { choose(id); router.push("/sales") }} />
            </div>
          )
        }
      </PartState>
    </>
  )
}
