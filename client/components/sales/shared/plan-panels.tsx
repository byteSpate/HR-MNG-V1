"use client"

/**
 * The Meetings and Tasks panels on an account page and a deal page, and the
 * rows the two list pages share with them. They sit in the left column, the
 * side you act on (revision §23, page layout).
 */

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import {
  RiArrowGoBackLine,
  RiArrowRightLine,
  RiCheckLine,
  RiCloseLine,
  RiErrorWarningLine,
  RiRefreshLine,
} from "@remixicon/react"

import { listMeetings } from "@/lib/api/sales/meetings"
import { listTasks } from "@/lib/api/sales/tasks"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type { SalesMeetingSummary } from "@/lib/api/types"
import { Tag } from "@/components/dashboard/tag"
import { PanelAlert, RowActions, toMessage, type RowAction } from "@/components/dashboard/record-kit"
import { CountTabs } from "@/components/sales/shared/list-controls"
import {
  MeetingFormDialog,
  MeetingStatusDialog,
  useMeetingStatus,
  useStartMinutes,
} from "@/components/sales/meetings/meeting-dialogs"
import { TaskFormDialog } from "@/components/sales/tasks/task-dialogs"
import { TaskRow } from "@/components/sales/tasks/task-row"
import {
  MEETING_ICON,
  MEETING_MODE_LABEL,
  MINUTES_ICON,
  minutesLine,
  MEETING_STATUS_LABEL,
  MEETING_STATUS_TONE,
  meetingWhen,
} from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/** How many rows a panel shows before pointing at the full list. */
const PANEL_ROWS = 6

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5">{children}</div>
}

function PanelHeading({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div data-panel-title className="text-body-sm font-bold">{title}</div>
      {action}
    </div>
  )
}

const ADD_BUTTON = "h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"

function PanelLoading({ title }: { title: string }) {
  return (
    <Panel>
      <PanelHeading title={title} />
      <div className="space-y-3">
        <Skeleton className="h-3.5 w-3/4" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
    </Panel>
  )
}

function PanelBroken({ title, onRetry }: { title: string; onRetry: () => void }) {
  return (
    <Panel>
      <PanelHeading title={title} />
      <div className="flex flex-col items-center gap-2 py-4 text-center">
        <span className="flex size-8 items-center justify-center rounded-md bg-danger-tint text-danger">
          <RiErrorWarningLine className="size-4" aria-hidden />
        </span>
        <div className="text-caption font-semibold text-ink-muted">This could not be loaded</div>
        <Button
          onClick={onRetry}
          className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
        >
          <RiRefreshLine className="size-3.5" aria-hidden />
          Retry
        </Button>
      </div>
    </Panel>
  )
}

/* -------------------------------------------------------------------------- */
/* Meetings                                                                    */
/* -------------------------------------------------------------------------- */

/** What a row can do, decided by the meeting's own state and `canManage`. */
export function meetingActions(
  meeting: SalesMeetingSummary,
  handlers: {
    onEdit: () => void
    onComplete: () => void
    onCancel: () => void
    onPutBack: () => void
    /** Offered on a completed meeting with no minutes yet (§25.3, §25.26). */
    onWriteMinutes?: () => void
  }
): RowAction[] {
  if (!meeting.canManage) return []
  if (meeting.status === "SCHEDULED") {
    return [
      { kind: "custom", label: "Completed", icon: <RiCheckLine className="size-3.5" aria-hidden />, onClick: handlers.onComplete },
      { kind: "custom", label: "Cancel", icon: <RiCloseLine className="size-3.5" aria-hidden />, onClick: handlers.onCancel },
      { kind: "edit", label: "Edit", onClick: handlers.onEdit },
    ]
  }
  if (meeting.status === "CANCELLED") {
    return [
      {
        kind: "custom",
        label: "Put back on",
        icon: <RiArrowGoBackLine className="size-3.5" aria-hidden />,
        onClick: handlers.onPutBack,
      },
      { kind: "edit", label: "Edit", onClick: handlers.onEdit },
    ]
  }
  // Completed is final; a later correction goes in its notes. It is also the
  // only state minutes are written for (§25.3).
  return [
    ...(meeting.minutes === null && handlers.onWriteMinutes
      ? [
          {
            kind: "custom" as const,
            label: "Write the minutes",
            icon: <MINUTES_ICON className="size-3.5" aria-hidden />,
            onClick: handlers.onWriteMinutes,
          },
        ]
      : []),
    { kind: "edit", label: "Edit notes", onClick: handlers.onEdit },
  ]
}

export function MeetingRow({
  meeting,
  actions,
  showAccount = false,
  delayMs = 0,
}: {
  meeting: SalesMeetingSummary
  actions: RowAction[]
  showAccount?: boolean
  delayMs?: number
}) {
  const ours = meeting.attendees.filter((a) => a.side === "OURS").map((a) => a.name)
  const theirs = meeting.attendees.filter((a) => a.side === "THEIRS").map((a) => a.name)
  return (
    <li
      className="rise-in border-b border-surface-sunken py-3 last:border-b-0 motion-reduce:animate-none"
      style={{ animationDelay: `${delayMs}ms` }}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-hover text-ink-body">
            <MEETING_ICON className="size-3" aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="truncate text-body-sm font-semibold text-ink-body">{meeting.title}</div>
            <div className="mt-0.5 text-caption text-ink-muted">
              {[meetingWhen(meeting.scheduledAt), MEETING_MODE_LABEL[meeting.mode], meeting.location]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {showAccount ? (
              <div className="mt-0.5 text-caption">
                <Link
                  href={`/sales/accounts/${meeting.salesAccountId}`}
                  className="font-semibold text-ink-soft hover:underline pointer-coarse:inline-block pointer-coarse:py-3"
                >
                  {meeting.salesAccountName}
                </Link>
                {meeting.opportunitySerial ? (
                  <>
                    {" · "}
                    <Link href={`/sales/opportunities/${meeting.opportunityId}`} className="text-ink-muted hover:underline">
                      {meeting.opportunitySerial}
                    </Link>
                  </>
                ) : null}
              </div>
            ) : null}
            {ours.length > 0 || theirs.length > 0 ? (
              <div className="mt-1 text-caption text-ink-soft">
                {[ours.length > 0 ? `Us: ${ours.join(", ")}` : null, theirs.length > 0 ? `Them: ${theirs.join(", ")}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </div>
            ) : null}
            {meeting.status === "CANCELLED" && meeting.cancelReason ? (
              <div className="mt-1 text-caption text-ink-muted">Cancelled: {meeting.cancelReason}</div>
            ) : null}
            {meeting.outcome ? (
              <div className="mt-1.5 rounded-md bg-surface-subtle px-2 py-2 text-caption leading-relaxed whitespace-pre-wrap text-ink-soft">
                {meeting.outcome}
              </div>
            ) : null}
            {meeting.minutes ? (
              <div className="mt-1.5 flex items-center gap-1.5 text-caption">
                <MINUTES_ICON className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
                {meeting.canManage ? (
                  <Link
                    href={`/sales/meetings/minutes/${meeting.minutes.id}`}
                    className="font-semibold text-ink-soft hover:underline pointer-coarse:inline-block pointer-coarse:py-3"
                  >
                    {minutesLine(meeting.minutes)}
                  </Link>
                ) : (
                  // Somebody who only sees the account learns that the minutes
                  // exist, not what they say (§25.27).
                  <span className="font-semibold text-ink-muted">{minutesLine(meeting.minutes)}</span>
                )}
              </div>
            ) : null}
          </div>
        </div>
        <Tag label={MEETING_STATUS_LABEL[meeting.status]} tone={MEETING_STATUS_TONE[meeting.status]} />
      </div>
      {actions.length > 0 ? (
        <div className="mt-1.5">
          <RowActions actions={actions} />
        </div>
      ) : null}
    </li>
  )
}

/** Scheduled meetings from today on, soonest first; then the rest, newest first. */
function inPanelOrder(items: SalesMeetingSummary[]): SalesMeetingSummary[] {
  const startOfToday = new Date()
  startOfToday.setHours(0, 0, 0, 0)
  const ahead = items
    .filter((m) => m.status === "SCHEDULED" && new Date(m.scheduledAt) >= startOfToday)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
  const behind = items
    .filter((m) => !ahead.includes(m))
    .sort((a, b) => b.scheduledAt.localeCompare(a.scheduledAt))
  return [...ahead, ...behind]
}

export function MeetingsPanel({
  accountId,
  opportunityId,
  canManage,
}: {
  accountId: string
  /** When set, only the meetings about this deal. */
  opportunityId?: string
  canManage: boolean
}) {
  // A Sales Admin can switch creating Meetings off for Sales Users. For looks
  // only: the server refuses it either way.
  const { can } = useSalesPermissions()
  const { accessToken } = useSession()
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [editing, setEditing] = useState<SalesMeetingSummary | null>(null)
  const [ending, setEnding] = useState<{ meeting: SalesMeetingSummary; action: "COMPLETED" | "CANCELLED" } | null>(null)
  const putBack = useMeetingStatus()
  const startMinutes = useStartMinutes()

  const filters = opportunityId ? { opportunityId } : { salesAccountId: accountId }
  const query = useQuery({
    queryKey: salesKeys.meetings(filters),
    queryFn: () => listMeetings(accessToken!, filters),
    enabled: !!accessToken,
  })

  if (query.isPending) return <PanelLoading title="Meetings" />
  if (query.isError) return <PanelBroken title="Meetings" onRetry={() => query.refetch()} />

  const meetings = inPanelOrder(query.data.items)
  const shown = meetings.slice(0, PANEL_ROWS)

  return (
    <Panel>
      <PanelHeading
        title="Meetings"
        action={
          canManage && can("meeting.create") ? (
            <Button onClick={() => setScheduleOpen(true)} className={ADD_BUTTON}>
              Schedule
            </Button>
          ) : undefined
        }
      />
      {startMinutes.error ? (
        <div className="mb-3">
          <PanelAlert>{toMessage(startMinutes.error)}</PanelAlert>
        </div>
      ) : null}
      {meetings.length === 0 ? (
        <p className="text-caption leading-relaxed text-ink-muted">
          {opportunityId
            ? "No meetings about this Opportunity yet."
            : "No meetings on this account yet. A visit, a meeting at our office or an online call goes here, with who comes from both sides."}
        </p>
      ) : (
        <ul>
          {shown.map((meeting, i) => (
            <MeetingRow
              key={meeting.id}
              meeting={meeting}
              delayMs={Math.min(i, 6) * 40}
              actions={meetingActions(meeting, {
                onEdit: () => setEditing(meeting),
                onComplete: () => setEnding({ meeting, action: "COMPLETED" }),
                onCancel: () => setEnding({ meeting, action: "CANCELLED" }),
                onPutBack: () => putBack.mutate({ id: meeting.id, body: { status: "SCHEDULED" } }),
                onWriteMinutes: () => startMinutes.mutate(meeting.id),
              })}
            />
          ))}
        </ul>
      )}
      {meetings.length > shown.length ? (
        <Link
          href="/sales/meetings"
          className="mt-2 inline-flex items-center gap-1 text-caption font-bold text-ink-muted hover:underline"
        >
          {`Showing ${shown.length} of ${meetings.length}. All meetings`}
          <RiArrowRightLine className="size-3.5" aria-hidden />
        </Link>
      ) : null}

      <MeetingFormDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        accountId={accountId}
        opportunityId={opportunityId}
      />
      <MeetingFormDialog
        open={!!editing}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        meeting={editing ?? undefined}
      />
      <MeetingStatusDialog
        meeting={ending?.meeting ?? null}
        action={ending?.action ?? null}
        onClose={() => setEnding(null)}
      />
    </Panel>
  )
}

/* -------------------------------------------------------------------------- */
/* Tasks                                                                       */
/* -------------------------------------------------------------------------- */

type PanelView = "PENDING" | "DONE" | "CANCELLED"
const PANEL_EMPTY: Record<PanelView, string> = {
  PENDING: "Nothing to do here. A task is one thing to do by a day, like calling back or sending a quote. It comes in your daily email.",
  DONE: "Nothing done yet. Press I did this to add work you have done.",
  CANCELLED: "No cancelled tasks.",
}

/** Work to do, and work done, with every action (owner, 2027-01-02). */
export function TasksPanel({
  accountId,
  opportunityId,
  canManage,
}: {
  accountId: string
  /** When set, only the tasks about this Opportunity. */
  opportunityId?: string
  canManage: boolean
}) {
  const { accessToken } = useSession()
  // A Sales Admin can switch creating Tasks off for Sales Users. For looks
  // only: the server refuses it either way.
  const { can } = useSalesPermissions()
  const [adding, setAdding] = useState<"task" | "log" | null>(null)
  const [lastKind, setLastKind] = useState<"task" | "log">("task")
  const [view, setView] = useState<PanelView>("PENDING")
  const [showAll, setShowAll] = useState(false)

  const filters = opportunityId ? { opportunityId } : { salesAccountId: accountId }
  const query = useQuery({
    queryKey: salesKeys.tasks(filters),
    queryFn: () => listTasks(accessToken!, filters),
    enabled: !!accessToken && canManage,
  })

  // Tasks are for the people who work the account (§24.20). Said rather than
  // shown as an empty list, which would read as "nothing to do here".
  if (!canManage) {
    return (
      <Panel>
        <PanelHeading title="Tasks and logs" />
        <p className="text-caption leading-relaxed text-ink-muted">
          Tasks and logs here are open only to the people who work this account, to Sales Managers, and to Sales Admins.
        </p>
      </Panel>
    )
  }
  if (query.isPending) return <PanelLoading title="Tasks and logs" />
  if (query.isError) return <PanelBroken title="Tasks and logs" onRetry={() => query.refetch()} />

  const of = (status: PanelView) => query.data.items.filter((t) => t.status === status)
  const done = of("DONE").sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? ""))
  const rows = view === "DONE" ? done : of(view)
  const shown = showAll ? rows : rows.slice(0, PANEL_ROWS)
  const add = (kind: "task" | "log") => {
    setLastKind(kind)
    setAdding(kind)
  }

  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
        <div data-panel-title className="text-body-sm font-bold">Tasks and logs</div>
        {can("task.create") ? (
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => add("log")} className="h-8 px-3 text-caption font-bold">I did this</Button>
            <Button type="button" onClick={() => add("task")} className={ADD_BUTTON}>New task</Button>
          </div>
        ) : null}
      </div>
      <CountTabs
        label="Tasks and logs"
        value={view}
        onChange={(next) => {
          setView(next)
          setShowAll(false)
        }}
        tabs={[
          { value: "PENDING", label: "To do", count: of("PENDING").length },
          { value: "DONE", label: "Done", count: done.length },
          { value: "CANCELLED", label: "Cancelled", count: of("CANCELLED").length },
        ]}
      />
      {rows.length === 0 ? (
        <p className="px-4 py-4 text-caption leading-relaxed text-ink-muted sm:px-5">{PANEL_EMPTY[view]}</p>
      ) : (
        <ul className="divide-y divide-line">
          {shown.map((task) => <TaskRow key={task.id} task={task} showPerson={!task.canManage} showAccount={false} showOpportunity={!opportunityId} />)}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 sm:px-5">
        {rows.length > PANEL_ROWS ? (
          <Button type="button" variant="link" onClick={() => setShowAll((v) => !v)} className="h-8 p-0 text-caption font-bold">
            {showAll ? "Show fewer" : `Show all ${rows.length}`}
          </Button>
        ) : null}
        {/* Scoped to the viewer's own tasks, so "All my tasks" stays true for a
            Sales Admin, whose /sales/tasks opens on the whole team. */}
        <Link href="/sales/tasks?mine=true" className="inline-flex min-h-8 items-center gap-1 text-caption font-bold text-ink-muted hover:underline pointer-coarse:min-h-11">
          All my tasks
          <RiArrowRightLine className="size-3.5" aria-hidden />
        </Link>
      </div>
      <TaskFormDialog key={lastKind} open={adding !== null} onOpenChange={(open) => (open ? undefined : setAdding(null))} kind={lastKind} accountId={accountId} opportunityId={opportunityId} />
    </div>
  )
}
