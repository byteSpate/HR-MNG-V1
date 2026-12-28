"use client"

import { useState } from "react"
import Link from "next/link"

import { FirstPages } from "@/components/guide/start-here"
import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import {
  Bar, ChartCard, ChartNote, FOCUS, FORECAST_FILL, Legend, MoreLink, Segments, TargetBar,
} from "@/components/sales/dashboard/charts"
import { useOverviewPerson } from "@/components/sales/dashboard/overview-person"
import { PartState, PersonPicker, useOverviewPart, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { CountBadge } from "@/components/sales/dashboard/work-list"
import { FORECASTS } from "@/components/sales/shared/forecast"
import { Skeleton } from "@/components/ui/skeleton"
import type { SalesCharts, SalesMonthWon, SalesTargetQuarter } from "@/lib/api/types"
import { gapText, lakh, lakhNumber, opportunities, shareOf, workToDo } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]

const noPrice = (count: number) =>
  count === 0
    ? ""
    : count === 1
      ? "1 won Opportunity has no price yet, so it is not in the total."
      : `${count} won Opportunities have no price yet, so they are not in the total.`

function QuarterBar({ q }: { q: SalesTargetQuarter }) {
  const isUpcoming = q.phase === "upcoming"
  const won = Number(q.valueWon)
  const share = q.share === null ? null : Number(q.share)
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex flex-wrap justify-between gap-x-2 text-body-sm">
        <span className="font-semibold">Q{q.quarter}</span>
        <span className="tabular-nums">{isUpcoming ? <span className="text-ink-muted">Not started</span> : lakh(q.valueWon)}</span>
      </div>
      {share !== null ? (
        <Bar share={isUpcoming ? 0 : shareOf(won, share)} fill={q.phase === "current" ? "bg-info" : "bg-chart-early"} />
      ) : null}
      <Text variant="caption" className="text-ink-muted">
        {share === null ? "No target" : `Plan ${lakh(share)}${!isUpcoming && won >= share ? ", reached" : ""}`}
      </Text>
    </div>
  )
}

function YearCard({ year, quarters, calendarYear }: Pick<SalesCharts, "year" | "quarters"> & { calendarYear: number }) {
  const current = quarters.find((q) => q.phase === "current")
  const hasTarget = year.target !== null && year.percent !== null
  const hasCarried = current?.carried !== null && Number(current?.carried) > 0
  return (
    <ChartCard title="Won this year, against the yearly target" className="lg:col-span-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-heading text-display font-bold tabular-nums">{lakh(year.won)}</span>
          <span className="text-lead text-ink-muted">
            {hasTarget ? `of ${lakh(year.target!)}` : `${opportunities(year.dealsWon)} won in ${calendarYear}`}
          </span>
        </p>
        {hasTarget ? (
          <p className="flex items-baseline gap-x-2">
            <span className="font-heading text-heading font-bold tabular-nums">{year.percent}%</span>
            <span className="text-body-sm text-ink-muted">{gapText(year.won, year.target!)}</span>
          </p>
        ) : null}
      </div>
      {hasTarget ? (
        <Bar share={shareOf(Number(year.won), Number(year.target))} fill="bg-info" className="h-4" />
      ) : (
        <Text variant="muted">No yearly target is set yet, so there is nothing to compare with.</Text>
      )}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {quarters.map((q) => <QuarterBar key={q.quarter} q={q} />)}
      </div>
      <div className="mt-auto space-y-2 border-t border-line pt-3">
        {current?.target || year.unpricedWonCount > 0 ? (
          <p className="max-w-[68ch] text-body-sm text-ink-soft">
            {current?.target
              ? `This quarter${hasCarried ? ", with the missed amounts added" : ""}: ${lakh(current.valueWon)} of ${lakh(current.target)}, so ${gapText(current.valueWon, current.target)}. `
              : ""}
            {noPrice(year.unpricedWonCount)}
          </p>
        ) : null}
        <MoreLink href="/sales/overview/targets">See all targets</MoreLink>
      </div>
    </ChartCard>
  )
}

/** The five most urgent lines. A read of its own, which the menu has often made already. */
function WorkCard() {
  const query = useOverviewPart("actions")
  return (
    <ChartCard title="What needs doing" sub="Most urgent first" className="lg:col-span-4">
      <PartState query={query} loading={<Skeleton className="h-56 w-full" />}>
        {({ actions }) => {
          const { todo } = workToDo(actions)
          return todo.length === 0 ? (
            <Text variant="muted">Nothing needs doing now.</Text>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {todo.slice(0, 5).map((row) => (
                <li key={row.key}>
                  <Link
                    href={`/sales/overview/to-do?open=${row.key}`}
                    className={cn("flex min-h-11 items-center gap-3 rounded-sm py-2 hover:bg-surface-subtle", FOCUS)}
                  >
                    <CountBadge count={row.count} tone={row.tone} />
                    <span className="min-w-0 flex-1 text-body-sm font-medium">{row.label}</span>
                    <span aria-hidden className="text-ink-muted">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          )
        }}
      </PartState>
      <div className="mt-auto"><MoreLink href="/sales/overview/to-do">See the full list</MoreLink></div>
    </ChartCard>
  )
}

const monthTotal = (m: SalesMonthWon) => Number(m.networking) + Number(m.software)

function MonthLine({ m }: { m: SalesMonthWon }) {
  const unpriced = m.unpricedWonCount > 0 ? ` ${m.unpricedWonCount} more with no price yet.` : ""
  return (
    <p aria-live="polite" className="rounded-md bg-surface-subtle px-3 py-2 text-body-sm">
      {monthTotal(m) === 0 ? (
        `${MONTHS[m.month - 1]}: no money won.${unpriced}`
      ) : (
        <>
          <strong className="font-semibold">{MONTHS[m.month - 1]}: {lakh(monthTotal(m))}.</strong>{" "}
          Networking {lakh(m.networking)}, Software {lakh(m.software)}.{unpriced}
        </>
      )}
    </p>
  )
}

function MonthsCard({ months }: { months: SalesMonthWon[] }) {
  const last = months.findLast((m) => m.dealsWon > 0)?.month ?? 1
  const [picked, setPicked] = useState<number | null>(null)
  const month = months[(picked ?? last) - 1]
  const max = Math.max(...months.map(monthTotal))
  return (
    <ChartCard title="Won each month" sub="Value of the Opportunities won, in lakh taka" className="lg:col-span-7">
      <Legend items={[{ fill: "bg-info", label: "Networking" }, { fill: "bg-chart-software", label: "Software" }]} />
      {max === 0 ? (
        <Text variant="muted">No money won this year yet.</Text>
      ) : (
        <div>
          <div className="grid h-44 grid-cols-12 border-b border-line-strong">
            {months.map((m) => {
              const total = monthTotal(m)
              const [networking, software] = [Number(m.networking), Number(m.software)]
              return (
                <button
                  key={m.month}
                  type="button"
                  aria-pressed={m.month === month.month}
                  aria-label={`${MONTHS[m.month - 1]}: Networking ${lakh(networking)}, Software ${lakh(software)}`}
                  onClick={() => setPicked(m.month)}
                  onMouseEnter={() => setPicked(m.month)}
                  onFocus={() => setPicked(m.month)}
                  className={cn("flex min-w-0 flex-col items-center justify-end rounded-t-sm", m.month === month.month && "bg-surface-sunken", FOCUS)}
                >
                  {total > 0 ? (
                    <>
                      <span className="text-caption font-semibold tabular-nums">{lakhNumber(total)}</span>
                      {/* 8rem is the room left under the number in a 11rem chart. */}
                      <span className="flex w-3/5 max-w-7 flex-col gap-0.5" style={{ height: `calc(8rem * ${total / max})` }}>
                        {software > 0 ? <span className="rounded-t-sm bg-chart-software" style={{ flexGrow: software, flexBasis: 0 }} /> : null}
                        {networking > 0 ? (
                          <span className={cn("bg-info", software === 0 && "rounded-t-sm")} style={{ flexGrow: networking, flexBasis: 0 }} />
                        ) : null}
                      </span>
                    </>
                  ) : null}
                </button>
              )
            })}
          </div>
          <div aria-hidden className="mt-1 grid grid-cols-12 text-center text-caption text-ink-muted">
            {months.map((m) => (
              <span key={m.month}>
                <span className="sm:hidden">{MONTHS[m.month - 1][0]}</span>
                <span className="hidden sm:inline">{MONTHS[m.month - 1].slice(0, 3)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {months.some((m) => m.dealsWon > 0) ? <MonthLine m={month} /> : null}
    </ChartCard>
  )
}

function OpenMoneyCard({ forecast }: Pick<SalesCharts, "forecast">) {
  const rows = FORECASTS.filter((key) => key !== "NOT_SET" || forecast.NOT_SET.value !== null).map((key) => ({ key, ...forecast[key] }))
  const all = Object.values(forecast)
  const valueOf = (value: string | null) => Number(value ?? 0)
  const max = Math.max(...all.map((group) => valueOf(group.value)))
  const count = all.reduce((n, group) => n + group.count, 0)
  const unpriced = all.reduce((n, group) => n + group.unpricedCount, 0)
  return (
    <ChartCard title="Money still open" sub="How sure we are of each Opportunity" className="lg:col-span-5">
      {count === 0 ? (
        <Text variant="muted">There are no open Opportunities.</Text>
      ) : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-heading text-heading font-bold tabular-nums">
              {count === unpriced ? "No price yet" : lakh(all.reduce((n, group) => n + valueOf(group.value), 0))}
            </span>
            <span className="text-body-sm text-ink-muted">
              {count === unpriced ? `on ${opportunities(count)}` : `from ${opportunities(count - unpriced)} with a price`}
            </span>
          </p>
          <ul className="space-y-4">
            {rows.map(({ key, count: n, value }) => (
              <li key={key} className="space-y-1.5">
                <div className="flex flex-wrap justify-between gap-x-3 text-body-sm">
                  <span>
                    <span className="font-semibold">{FORECAST_FILL[key].label}</span>{" "}
                    <span className="text-ink-muted">{FORECAST_FILL[key].words}, {opportunities(n)}</span>
                  </span>
                  <span className="font-bold tabular-nums">{value === null ? (n > 0 ? "No price yet" : "None") : lakh(value)}</span>
                </div>
                <Bar share={shareOf(valueOf(value), max)} fill={FORECAST_FILL[key].fill} className="h-4" track={false} />
              </li>
            ))}
          </ul>
        </>
      )}
      {unpriced > 0 && count > unpriced ? (
        <ChartNote>
          {unpriced === 1 ? "1 more open Opportunity has" : `${unpriced} more open Opportunities have`} no price yet, so the full amount is higher.
        </ChartNote>
      ) : null}
    </ChartCard>
  )
}

function PeopleCard({ people }: { people: NonNullable<SalesCharts["people"]> }) {
  const { choose } = useOverviewPerson()
  const max = Math.max(...people.flatMap((row) => [Number(row.won), Number(row.target ?? 0)])) * 1.05
  return (
    <ChartCard
      title="Each person against target"
      sub="This year. Press a name to see only that person"
      link={{ href: "/sales/overview/team", label: "Full table" }}
      className="lg:col-span-7"
    >
      <Legend items={[{ fill: "bg-info", label: "Won" }, { fill: "bg-ink", label: "Line: yearly target" }]} />
      <ul className="space-y-1">
        {people.map((row) => (
          <li key={row.employeeId}>
            <button
              type="button"
              onClick={() => { choose(row.employeeId); window.scrollTo({ top: 0 }) }}
              className={cn("-mx-2 block w-[calc(100%+1rem)] space-y-2 rounded-md px-2 py-2 text-left hover:bg-surface-subtle", FOCUS)}
            >
              <span className="flex flex-wrap justify-between gap-x-3 text-body-sm">
                <span className="font-semibold">{row.employeeName}</span>
                <span className="tabular-nums">
                  {row.percent === null ? (
                    <>{lakh(row.won)} <span className="text-ink-muted">won, no target set</span></>
                  ) : (
                    <><strong className="font-bold">{row.percent}%</strong> <span className="text-ink-muted">{gapText(row.won, row.target!)}</span></>
                  )}
                </span>
              </span>
              <TargetBar won={Number(row.won)} target={row.target === null ? null : Number(row.target)} max={max} />
            </button>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}

function EndedCard({ ended, isWide }: Pick<SalesCharts, "ended"> & { isWide: boolean }) {
  const max = Math.max(...ended.map((q) => q.won + q.lost + q.cancelled))
  const total = (key: "won" | "lost" | "cancelled") => ended.reduce((n, q) => n + q[key], 0)
  return (
    <ChartCard title="How Opportunities ended" sub="Number closed in each quarter" className={isWide ? "lg:col-span-12" : "lg:col-span-5"}>
      <Legend items={[{ fill: "bg-success", label: "Won" }, { fill: "bg-chart-lost", label: "Lost" }, { fill: "bg-ink-faint", label: "Cancelled" }]} />
      <ul className="space-y-4">
        {ended.map((q) => (
          <li key={q.quarter} className="flex items-center gap-3">
            <span className="w-6 shrink-0 text-body-sm font-semibold">Q{q.quarter}</span>
            {q.won + q.lost + q.cancelled === 0 ? (
              <span className="flex h-7 items-center text-body-sm text-ink-muted">None closed</span>
            ) : (
              <Segments
                className="flex-1"
                total={max}
                parts={[
                  { value: q.won, fill: "bg-success text-on-dark", label: "won" },
                  { value: q.lost, fill: "bg-chart-lost text-ink", label: "lost" },
                  { value: q.cancelled, fill: "bg-ink-faint text-ink", label: "cancelled" },
                ]}
              />
            )}
          </li>
        ))}
      </ul>
      <ChartNote>This year: {total("won")} won, {total("lost")} lost and {total("cancelled")} cancelled.</ChartNote>
    </ChartCard>
  )
}

/** The first Overview page: are we on track, what is urgent, and where the money comes from. */
export function SummaryPage() {
  const { canTeam, isAdmin, isReady } = useOverviewScope()
  const query = useOverviewPart("charts")
  const { data } = query
  return (
    <>
      <PageHeader
        kicker={data ? `Sales · Q${data.quarter} ${data.calendarYear}` : "Sales"}
        title="Sales Overview"
        sub={
          !data
            ? "The year so far, in charts."
            : data.scope === "all"
              ? `The whole team, ${data.calendarYear}`
              : canTeam ? `${data.employeeName}, ${data.calendarYear}` : `Your own numbers, ${data.calendarYear}`
        }
        aside={<PersonPicker />}
      />
      {isReady ? (
        <FirstPages list="first-sales" hide={[...(canTeam ? [] : ["sales-team" as const]), ...(isAdmin ? [] : ["sales-payments" as const])]} />
      ) : null}
      <PartState
        query={query}
        loading={
          <div className="grid gap-4 lg:grid-cols-12">
            {["lg:col-span-8", "lg:col-span-4", "lg:col-span-7", "lg:col-span-5"].map((span) => (
              <Skeleton key={span} className={cn("h-80 w-full", span)} />
            ))}
          </div>
        }
      >
        {({ charts, calendarYear, employeeId }) => (
          <div key={employeeId ?? "all"} className="rise-in grid gap-4 motion-reduce:animate-none lg:grid-cols-12">
            <YearCard year={charts.year} quarters={charts.quarters} calendarYear={calendarYear} />
            <WorkCard />
            <MonthsCard months={charts.months} />
            <OpenMoneyCard forecast={charts.forecast} />
            {charts.people && charts.people.length > 0 ? <PeopleCard people={charts.people} /> : null}
            <EndedCard ended={charts.ended} isWide={!charts.people?.length} />
          </div>
        )}
      </PartState>
    </>
  )
}
