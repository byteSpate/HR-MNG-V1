"use client"

import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { tones } from "@/components/dashboard/types"
import type { Tone } from "@/components/dashboard/types"
import { Text } from "@/components/ds/text"
import { FOCUS, MoreLink } from "@/components/sales/dashboard/charts"
import { PartState, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { Skeleton } from "@/components/ui/skeleton"
import { TaskRow } from "@/components/sales/tasks/task-row"
import { listTasks } from "@/lib/api/sales/tasks"
import { listSalesWork } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesWorkKey, SalesWorkList } from "@/lib/api/types"
import { lakh } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

/** The number of a line. The server chose the tone. */
export function CountBadge({ count, tone }: { count: number; tone: Tone }) {
  return (
    <span
      className="flex h-7 min-w-10 shrink-0 items-center justify-center rounded-sm px-2 text-body font-bold tabular-nums"
      style={{ background: tones[tone].bg, color: tones[tone].color }}
    >
      {count}
    </span>
  )
}

/** Dates with no time are kept at midnight UTC. Real moments are read in office time. */
const dayOf = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone })
const plainDay = (iso: string) => dayOf(iso, "UTC")
const officeDay = (iso: string) => dayOf(iso, "Asia/Dhaka")
const officeTime = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Dhaka" })

const WHEN: Record<SalesWorkKey, (iso: string) => string> = {
  closing: (iso) => `closes ${plainDay(iso)}`,
  tasks: (iso) => `due ${plainDay(iso)}`,
  quiet: (iso) => `last activity ${officeDay(iso)}`,
  stuck: (iso) => `same stage since ${officeDay(iso)}`,
  meetings: (iso) => `${officeDay(iso)}, ${officeTime(iso)}`,
  minutes: (iso) => `held ${officeDay(iso)}`,
  unverified: () => "",
}

export const canList = (key: string): key is SalesWorkKey => key in WHEN

function detailOf(key: SalesWorkKey, row: SalesWorkList["rows"][number], showWho: boolean): string {
  return [
    row.account,
    row.amount === undefined ? null : row.amount === null ? "no price yet" : lakh(row.amount),
    row.on ? WHEN[key](row.on) : null,
    showWho ? row.who : null,
  ].filter(Boolean).join(", ")
}

/** The records behind one line, read only when the line is opened. */
export function WorkList({ workKey, fullHref }: { workKey: SalesWorkKey; fullHref: string }) {
  const { accessToken, isReady, employeeId } = useOverviewScope()
  const query = useQuery({
    queryKey: salesKeys.work(workKey, employeeId),
    queryFn: () => listSalesWork(accessToken!, workKey, employeeId),
    enabled: isReady,
  })
  // The reader's own tasks can be finished or changed right here.
  const own = workKey === "tasks"
  const filters = { due: "now" as const, mine: true }
  const tasks = useQuery({ queryKey: salesKeys.tasks(filters), queryFn: () => listTasks(accessToken!, filters), enabled: isReady && own })
  const mine = new Map((own ? (tasks.data?.items ?? []) : []).map((t) => [t.id, t]))
  return (
    <div className="mb-3 rounded-md bg-surface-subtle px-4 py-2">
      <PartState query={query} loading={<Skeleton className="h-20 w-full" />}>
        {({ rows, total }) => (
          <>
            {rows.length === 0 ? <Text variant="muted" className="py-2">Nothing here now.</Text> : null}
            <ul className="divide-y divide-line">
              {rows.map((row) => {
                const task = mine.get(row.id)
                return task ? <div key={row.id} className="-mx-4 sm:-mx-5"><TaskRow task={task} showPerson={employeeId === "all"} /></div> : (
                <li key={row.id}>
                  <Link
                    href={`/sales${row.href}`}
                    className={cn("flex flex-wrap justify-between gap-x-4 rounded-sm py-2 text-body-sm hover:underline pointer-coarse:min-h-11 pointer-coarse:items-center", FOCUS)}
                  >
                    <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{row.title}</span>
                    <span className="min-w-0 text-ink-soft">{detailOf(workKey, row, employeeId === "all")}</span>
                  </Link>
                </li>
                )
              })}
            </ul>
            <div className="py-1">
              <MoreLink href={fullHref}>
                {total > rows.length ? `Showing ${rows.length} of ${total}. Open the full list` : "Open the full list"}
              </MoreLink>
            </div>
          </>
        )}
      </PartState>
    </div>
  )
}
