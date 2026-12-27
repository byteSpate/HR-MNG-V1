"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { RiArrowDownSLine, RiCheckLine } from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import { Bar, ChartCard, FOCUS } from "@/components/sales/dashboard/charts"
import { useOverviewPerson } from "@/components/sales/dashboard/overview-person"
import { PartState, PersonPicker, useOverviewPart, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { canList, CountBadge, WorkList } from "@/components/sales/dashboard/work-list"
import { Skeleton } from "@/components/ui/skeleton"
import { getSalesWorkload } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesActionRow, SalesDashboardHead, SalesWorkloadRow } from "@/lib/api/types"
import { shareOf, workToDo } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

/**
 * Where a row leads, narrowed to whoever the page is about. The row's own
 * link may or may not carry a query already, so the join is worked out
 * rather than assumed. Meetings and tasks have no per-person filter, so an
 * admin looking at one person reaches the whole list.
 */
function actionHref(row: SalesActionRow, scope: SalesDashboardHead["scope"], employeeId: string | null): string {
  const join = row.href.includes("?") ? "&" : "?"
  if (scope === "all") return `/sales${row.href}`
  if (row.key === "meetings" || row.key === "tasks" || row.key === "minutes") {
    return scope === "me" ? `/sales${row.href}${join}mine=true` : `/sales${row.href}`
  }
  if (row.href.startsWith("/opportunities")) {
    return `/sales${row.href}${join}${scope === "me" ? "mine=true" : `ownerEmployeeId=${employeeId}`}`
  }
  return `/sales${row.href}${join}ownerEmployeeId=${employeeId}`
}

const LINE = `flex min-h-14 w-full items-center gap-3 rounded-sm py-2 text-left hover:bg-surface-subtle ${FOCUS}`

/** One line. It opens the records in place, or goes to its page when they cannot be listed here. */
function WorkLine({ row, href, isOpen, onToggle }: { row: SalesActionRow; href: string; isOpen: boolean; onToggle: () => void }) {
  const words = (
    <>
      <CountBadge count={row.count} tone={row.tone} />
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold">{row.label}</span>
        <span className="block text-body-sm text-ink-muted">{row.detail}</span>
      </span>
    </>
  )
  if (!canList(row.key)) {
    return (
      <Link href={href} className={LINE}>
        {words}
        <span aria-hidden className="w-5 text-center text-ink-muted">→</span>
      </Link>
    )
  }
  return (
    <>
      <button type="button" onClick={onToggle} aria-expanded={isOpen} className={LINE}>
        {words}
        <RiArrowDownSLine
          className={cn("size-5 shrink-0 text-ink-muted transition-transform motion-reduce:transition-none", isOpen && "rotate-180")}
          aria-hidden
        />
      </button>
      {isOpen ? <WorkList workKey={row.key} fullHref={href} /> : null}
    </>
  )
}

const WORK = [
  ["closing", "closing soon"],
  ["tasks", "due or late tasks"],
  ["quiet", "quiet"],
  ["stuck", "stuck"],
  ["unverified", "with no verified contact"],
] as const satisfies [keyof SalesWorkloadRow, string][]

const workOf = (row: SalesWorkloadRow) => WORK.reduce((n, [key]) => n + row[key], 0)

function WorkloadCard() {
  const { accessToken, isReady } = useOverviewScope()
  const { choose } = useOverviewPerson()
  const query = useQuery({
    queryKey: salesKeys.workload(),
    queryFn: () => getSalesWorkload(accessToken!),
    enabled: isReady,
  })
  return (
    <ChartCard title="Work for each person" sub="Opportunities, tasks and accounts that need work. Press a name to see only that person">
      <PartState query={query} loading={<Skeleton className="h-40 w-full" />}>
        {(rows) => {
          const people = [...rows].sort((a, b) => workOf(b) - workOf(a))
          const max = Math.max(...people.map(workOf), 1)
          return (
            <ul className="space-y-1">
              {people.map((row) => (
                <li key={row.employeeId}>
                  <button
                    type="button"
                    onClick={() => choose(row.employeeId)}
                    className={cn("-mx-2 block w-[calc(100%+1rem)] space-y-1.5 rounded-md px-2 py-2 text-left hover:bg-surface-subtle", FOCUS)}
                  >
                    <span className="flex justify-between gap-3 text-body-sm">
                      <span className="font-semibold">{row.employeeName}</span>
                      <span className="font-bold tabular-nums">{workOf(row)}</span>
                    </span>
                    <Bar share={shareOf(workOf(row), max)} fill="bg-info" track={false} />
                    <span className="block text-caption text-ink-muted">
                      {WORK.filter(([key]) => row[key] > 0).map(([key, words]) => `${row[key]} ${words}`).join(", ") || "Nothing waiting"}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        }}
      </PartState>
    </ChartCard>
  )
}

/** `initialOpen` is the line somebody pressed on the Overview. */
export function ToDoPage({ initialOpen }: { initialOpen?: string }) {
  const query = useOverviewPart("actions")
  const [open, setOpen] = useState<string | null>(initialOpen ?? null)
  return (
    <>
      <PageHeader
        kicker="Sales"
        title="What needs doing"
        sub="Press a line to see the list behind the number."
        aside={<PersonPicker />}
      />
      <PartState query={query}>
        {({ actions, scope, employeeId }) => {
          const { todo, clear } = workToDo(actions)
          return (
            <div className="grid items-start gap-4 lg:grid-cols-12">
              <ChartCard title="Do these first" sub="The most urgent is at the top" className="lg:col-span-7">
                {todo.length === 0 ? (
                  <Text variant="muted">Nothing needs doing now.</Text>
                ) : (
                  <ul className="divide-y divide-line border-t border-line">
                    {todo.map((row) => (
                      <li key={row.key}>
                        <WorkLine
                          row={row}
                          href={actionHref(row, scope, employeeId)}
                          isOpen={open === row.key}
                          onToggle={() => setOpen(open === row.key ? null : row.key)}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </ChartCard>
              <div className="grid gap-4 lg:col-span-5">
                {scope === "all" ? <WorkloadCard /> : null}
                {clear.length > 0 ? (
                  <ChartCard title="All clear" sub="Nothing to do here now">
                    <ul className="space-y-2">
                      {clear.map((row) => (
                        <li key={row.key} className="flex gap-2 text-body-sm text-ink-soft">
                          <RiCheckLine className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                          {row.label}
                        </li>
                      ))}
                    </ul>
                  </ChartCard>
                ) : null}
              </div>
            </div>
          )
        }}
      </PartState>
    </>
  )
}
