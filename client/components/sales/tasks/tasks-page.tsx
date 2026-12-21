"use client"

/**
 * `/sales/tasks`: one list of follow-up tasks, filterable by status, by when
 * it is due, and by where it came from (revision §24.13).
 */

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
  RiAddLine,
  RiAlertLine,
  RiArrowRightLine,
  RiFilterOffLine,
  RiFolder3Line,
  RiTaskLine,
  RiTimeLine,
} from "@remixicon/react"

import { listTasks } from "@/lib/api/sales/tasks"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type { ListTasksQuery, SalesTaskOrigin, SalesTaskStatus, SalesTaskSummary, TaskDueFilter } from "@/lib/api/types"
import type { TableCell } from "@/components/dashboard/types"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelTable, RowActions, TONE } from "@/components/dashboard/record-kit"
import { taskStats } from "@/components/sales/shared/sales-stats"
import { sized } from "@/components/sales/shared/sized-cell"
import { SalesStatRow, type SalesStat } from "@/components/sales/shared/stat-row"
import { Tag } from "@/components/dashboard/tag"
import { taskActions } from "@/components/sales/shared/plan-panels"
import { LogsPanel } from "@/components/sales/tasks/logs-panel"
import { TaskFormDialog, TaskStatusDialog, useTaskStatus } from "@/components/sales/tasks/task-dialogs"
import { TASK_TYPE_LABEL } from "@/components/sales/shared/task-types"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import {
  TASK_ORIGIN_LABEL,
  TASK_PRIORITY_LABEL,
  TASK_PRIORITY_TONE,
  TASK_STATUS_LABEL,
  TASK_STATUS_TONE,
  onDay,
} from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { salesRoleFlags } from "@/lib/sales-role"

const DUE_LABEL: Record<TaskDueFilter, string> = {
  overdue: "Overdue",
  today: "Due today",
  now: "Due today or overdue",
  week: "Due this week",
}
const STATUSES = Object.keys(TASK_STATUS_LABEL) as SalesTaskStatus[]
const DUES = Object.keys(DUE_LABEL) as TaskDueFilter[]
const ORIGINS = Object.keys(TASK_ORIGIN_LABEL) as SalesTaskOrigin[]
/** A select's "any", since an empty value reads as nothing chosen at all. */
const ANY = "any"

const TOGGLE_ON = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const TOGGLE_OFF =
  "h-9 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"

export function TasksPage({
  initialDue,
  initialMine,
  initialTab = "tasks",
}: {
  initialDue: TaskDueFilter | null
  initialMine: boolean | null
  initialTab?: "tasks" | "logs"
}) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const router = useRouter()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken
  const isSalesAdmin = salesRoleFlags(user).isLead
  // A Sales Admin can switch creating Tasks off for Sales Users. For looks
  // only: the server refuses it either way.
  const { can } = useSalesPermissions()

  // Open tasks by default. A due filter from the overview already means
  // pending, so it starts on any status instead.
  const [status, setStatus] = useState<SalesTaskStatus | "">(initialDue ? "" : "PENDING")
  const [due, setDue] = useState<TaskDueFilter | "">(initialDue ?? "")
  const [origin, setOrigin] = useState<SalesTaskOrigin | "">("")
  const [mineChoice, setMine] = useState<boolean | null>(initialMine)
  const mine = mineChoice ?? !isSalesAdmin
  // Two tabs (owner, 2026-11-02): the tasks as before, and Logs for work that has no account.
  // The open one is in the address, so it can be linked and survives a refresh.
  const [tab, setTabState] = useState<"tasks" | "logs">(initialTab)
  const setTab = (next: "tasks" | "logs") => {
    setTabState(next)
    const url = new URL(window.location.href)
    if (next === "logs") url.searchParams.set("tab", "logs")
    else url.searchParams.delete("tab")
    window.history.replaceState(null, "", url)
  }
  const [createOpen, setCreateOpen] = useState(false)
  const [editing, setEditing] = useState<SalesTaskSummary | null>(null)
  const [ending, setEnding] = useState<{ task: SalesTaskSummary; action: "DONE" | "CANCELLED" } | null>(null)
  const reopen = useTaskStatus()
  const search = useSearch()

  const filters: ListTasksQuery = useMemo(
    () => ({
      ...(status ? { status } : {}),
      ...(due ? { due } : {}),
      ...(origin ? { origin } : {}),
      ...(mine ? { mine: true } : {}),
      ...(search.q ? { q: search.q } : {}),
    }),
    [status, due, origin, mine, search.q]
  )
  const query = useQuery({
    queryKey: salesKeys.tasks(filters as Record<string, unknown>),
    queryFn: () => listTasks(accessToken!, filters),
    enabled: isAuthed,
    // Keeps the rows, and the search box, on screen while a new search loads.
    placeholderData: (previous) => previous,
  })

  const isLoading = sessionStatus === "loading" || query.isPending
  const isFiltered = Boolean(status !== "PENDING" || due || origin || search.q)

  // Counted from the rows on this list, so a tile always agrees with the table.
  // The server sends at most 500, and says so here rather than pretend.
  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const stats = useMemo<SalesStat[]>(() => {
    const c = taskStats(items, new Date().toLocaleDateString("en-CA"))
    const scope = items.length >= 500 ? "In the first 500 loaded" : "On this list"
    return [
      { label: "Pending", value: String(c.pending), sub: scope, icon: RiTimeLine },
      { label: "Overdue", value: String(c.overdue), sub: c.overdue > 0 ? "Past their due date" : "Nothing is late", icon: RiAlertLine },
      { label: "Project tasks", value: String(c.fromProject), sub: "Pending, given on a Project", icon: RiFolder3Line },
    ]
  }, [items])

  const rows: TableCell[][] = items.map((task) => ([
    {
      node: (
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="tabular-nums">{onDay(task.dueOn)}</span>
          {task.overdue ? <Tag label="Overdue" tone="red" /> : null}
        </span>
      ),
    },
    {
      node: (
        <span className="block min-w-0">
          <span className="block truncate font-semibold">{task.title}</span>
          {task.detail || task.opportunitySerial || task.meetingTitle || task.givenByName || task.type !== "OTHER" ? (
            <span className={`block truncate text-caption ${TONE.muted}`}>
              {[
                task.givenByName ? `Take-out from ${task.givenByName}${task.givenOn ? `, ${onDay(task.givenOn)}` : ""}` : null,
                task.type !== "OTHER" ? TASK_TYPE_LABEL[task.type] : null,
                task.opportunitySerial,
                task.meetingTitle,
                task.detail,
              ].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      node: task.salesAccountId ? (
        <Link href={`/sales/accounts/${task.salesAccountId}`} className="block truncate hover:underline pointer-coarse:py-3">
          {task.salesAccountName}
        </Link>
      ) : (
        <span className={TONE.muted}>No account</span>
      ),
    },
    { tag: TASK_PRIORITY_LABEL[task.priority], tone: TASK_PRIORITY_TONE[task.priority] },
    { tag: TASK_STATUS_LABEL[task.status], tone: TASK_STATUS_TONE[task.status] },
    { node: <span className="block truncate">{task.assignedToName}</span> },
    {
      node: (
        <RowActions
          actions={taskActions(task, {
            onDone: () => setEnding({ task, action: "DONE" }),
            onCancel: () => setEnding({ task, action: "CANCELLED" }),
            onEdit: () => setEditing(task),
            onReopen: () => reopen.mutate({ id: task.id, body: { status: "PENDING" } }),
          })}
        />
      ),
    },
  ] as TableCell[]).map(sized))

  const clearFilters = () => {
    setStatus("PENDING")
    setDue("")
    setOrigin("")
    search.clear()
    if (initialDue) router.replace("/sales/tasks")
  }

  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Tasks and Logs"
        sub="Work still to do. Next steps from meetings and Opportunities come here by themselves. To record work you have done, press I did this."
      />

      <div role="tablist" aria-label="Tasks or Logs" className="mb-3 flex flex-wrap gap-2">
        <Button type="button" role="tab" aria-selected={tab === "tasks"} onClick={() => setTab("tasks")} className={tab === "tasks" ? TOGGLE_ON : TOGGLE_OFF}>
          Tasks
        </Button>
        <Button type="button" role="tab" aria-selected={tab === "logs"} onClick={() => setTab("logs")} className={tab === "logs" ? TOGGLE_ON : TOGGLE_OFF}>
          Logs
        </Button>
        {tab === "tasks" && can("task.create") ? (
          <Button type="button" variant="ghost" onClick={() => setCreateOpen(true)} className="ml-auto h-9 gap-1 px-2 text-caption font-semibold">
            <RiAddLine className="size-4" aria-hidden />
            Add a future task
          </Button>
        ) : null}
      </div>

      {tab === "logs" ? (
        <LogsPanel isSalesAdmin={isSalesAdmin} />
      ) : (
      <>
      <SalesStatRow stats={stats} isLoading={isLoading} isError={query.isError} />

      {/* Hidden while loading: a filter beside a skeleton reads as an answer
          about a list nobody has counted yet. */}
      {!isLoading && !query.isError ? (
        <section className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface p-3 sm:p-4">
          <SearchBox value={search.typed} onChange={search.setTyped} label="Search tasks" placeholder="Title, account or Opportunity" />
          <Select value={status || ANY} onValueChange={(v) => setStatus(!v || v === ANY ? "" : (v as SalesTaskStatus))}>
            <SelectTrigger aria-label="Task status" className="h-9 w-auto min-w-[9rem]">
              <SelectValue>
                {(v: string | null) => (v && v !== ANY ? TASK_STATUS_LABEL[v as SalesTaskStatus] : "Any status")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any status</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {TASK_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={due || ANY} onValueChange={(v) => setDue(!v || v === ANY ? "" : (v as TaskDueFilter))}>
            <SelectTrigger aria-label="When it is due" className="h-9 w-auto min-w-[11rem]">
              <SelectValue>
                {(v: string | null) => (v && v !== ANY ? DUE_LABEL[v as TaskDueFilter] : "Any due date")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any due date</SelectItem>
              {DUES.map((d) => (
                <SelectItem key={d} value={d}>
                  {DUE_LABEL[d]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={origin || ANY} onValueChange={(v) => setOrigin(!v || v === ANY ? "" : (v as SalesTaskOrigin))}>
            <SelectTrigger aria-label="Where it came from" className="h-9 w-auto min-w-[9rem]">
              <SelectValue>
                {(v: string | null) => (v && v !== ANY ? TASK_ORIGIN_LABEL[v as SalesTaskOrigin] : "Any origin")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any origin</SelectItem>
              {ORIGINS.map((o) => (
                <SelectItem key={o} value={o}>
                  {TASK_ORIGIN_LABEL[o]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Button type="button" aria-pressed={mine} onClick={() => setMine(!mine)} className={mine ? TOGGLE_ON : TOGGLE_OFF}>
            Mine only
          </Button>

          {isFiltered ? (
            <Button
              type="button"
              variant="link"
              onClick={clearFilters}
              className="h-9 gap-1.5 p-0 text-caption font-bold text-ink-muted"
            >
              <RiFilterOffLine className="size-3.5" aria-hidden />
              Clear
            </Button>
          ) : null}
        </section>
      ) : null}

      <PanelTable
        title="Follow-ups"
        emptyIcon={RiTaskLine}
        cols="auto minmax(0,1.6fr) minmax(0,1fr) auto auto minmax(0,0.8fr) auto"
        headers={["Due", "Task", "Account", "Priority", "Status", "Owner", ""]}
        rows={rows}
        isLoading={isLoading}
        isError={query.isError}
        onRetry={() => query.refetch()}
        emptyTitle={isFiltered ? "Nothing matches" : "No open tasks"}
        emptyBody={
          isFiltered
            ? "No task matches the search and every filter at once. Change the search or clear a filter."
            : "A task is one thing to do by a date, like calling back or sending a quote. Make one here, from an account, or from an Opportunity's next step."
        }
        emptyAction={isFiltered ? "Clear filters" : can("task.create") ? "New task" : undefined}
        emptyActionIcon={isFiltered ? <RiArrowRightLine className="size-4" aria-hidden /> : undefined}
        // With no "New task" action (the switch is off) this is never called.
        onEmptyAction={isFiltered ? clearFilters : can("task.create") ? () => setCreateOpen(true) : () => {}}
      />

      </>
      )}

      <TaskFormDialog open={createOpen} onOpenChange={setCreateOpen} />
      <TaskFormDialog
        open={!!editing}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        task={editing ?? undefined}
      />
      <TaskStatusDialog task={ending?.task ?? null} action={ending?.action ?? null} onClose={() => setEnding(null)} />
    </>
  )
}
