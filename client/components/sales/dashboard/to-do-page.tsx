"use client"

import Link from "next/link"
import {
  RiArrowRightLine,
  RiCalendarEventLine,
  RiFilter3Line,
  RiHourglassLine,
  RiUserSearchLine,
  RiUserUnfollowLine,
  RiZzzLine,
  type RemixiconComponentType,
} from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { TONE } from "@/components/dashboard/record-kit"
import { tones } from "@/components/dashboard/types"
import { PartState, PersonPicker, stagger, useOverviewPart } from "@/components/sales/dashboard/overview-shared"
import { MEETING_ICON, MINUTES_ICON, TASK_ICON } from "@/components/sales/shared/sales-shared"
import type { SalesActionRow } from "@/lib/api/types"

/** One picture per action row, keyed by the row's own `key`. Unknown keys get none. */
const ACTION_ICON: Record<string, RemixiconComponentType> = {
  meetings: MEETING_ICON,
  tasks: TASK_ICON,
  minutes: MINUTES_ICON,
  // The two rows that had no picture: last week's reports, and funnels not reviewed.
  funnel: RiFilter3Line,
  closing: RiCalendarEventLine,
  unverified: RiUserSearchLine,
  quiet: RiZzzLine,
  stuck: RiHourglassLine,
  removals: RiUserUnfollowLine,
}

/**
 * Where a row leads, narrowed to whoever the page is about. The row's own
 * link may or may not carry a query already, so the join is worked out
 * rather than assumed. Meetings and tasks have no per-person filter, so an
 * admin looking at one person reaches the whole list.
 */
function actionHref(row: SalesActionRow, scope: "me" | "employee" | "all", employeeId: string | null): string {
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

function ActionRows({ rows, scope, employeeId }: { rows: SalesActionRow[]; scope: "me" | "employee" | "all"; employeeId: string | null }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {rows.map((row, i) => (
        <Link
          key={row.key}
          href={actionHref(row, scope, employeeId)}
          style={stagger(i)}
          className="rise-in group flex items-center justify-between gap-3 rounded-md border border-line bg-surface px-4 py-3 transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-card motion-reduce:animate-none motion-reduce:transition-none motion-reduce:hover:translate-y-0"
        >
          <div className="flex min-w-0 items-center gap-3">
            {ACTION_ICON[row.key]
              ? (() => {
                  const Icon = ACTION_ICON[row.key]
                  // The server already chose this row's tone from its count;
                  // the icon wears it, so a row needing attention shows it.
                  return (
                    <span
                      className="flex size-8 shrink-0 items-center justify-center rounded-md"
                      style={{ background: tones[row.tone].bg, color: tones[row.tone].color }}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                  )
                })()
              : null}
            <div className="min-w-0">
              <div className="text-body-sm font-semibold">{row.label}</div>
              <div className={`mt-0.5 text-caption ${TONE.muted}`}>{row.detail}</div>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="text-title-sm font-bold tabular-nums" style={{ color: tones[row.tone].color }}>
              {row.count}
            </span>
            <RiArrowRightLine
              className="size-3.5 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transition-none motion-reduce:group-hover:translate-x-0"
              aria-hidden
            />
          </div>
        </Link>
      ))}
    </div>
  )
}

export function ToDoPage() {
  const query = useOverviewPart("actions")
  return (
    <>
      <PageHeader
        kicker="Sales"
        title="What needs doing"
        sub="Press a line to open the list behind the number."
        aside={<PersonPicker />}
      />
      <PartState query={query}>
        {({ actions, scope, employeeId }) => <ActionRows rows={actions} scope={scope} employeeId={employeeId} />}
      </PartState>
    </>
  )
}
