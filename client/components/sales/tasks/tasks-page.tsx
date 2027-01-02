"use client"

/**
 * `/sales/tasks`: a day plan (owner, 2027-01-02). Late first, then today, this
 * week and later. A line at the top logs finished work, and the Logs tab shows
 * one week of it. A Sales Manager or Sales Admin also sees who is behind.
 */

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { RiAddLine, RiArrowDownSLine, RiFlagLine, RiFolder3Line, RiHandbagLine, RiTaskLine } from "@remixicon/react"

import { listTasks } from "@/lib/api/sales/tasks"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { ListTasksQuery, SalesTaskStatus, SalesTaskSummary, TaskDueFilter } from "@/lib/api/types"
import { todayIso } from "@/lib/quotes"
import { salesRoleFlags } from "@/lib/sales-role"
import { cn } from "@/lib/utils"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { CountChips, CountTabs, useListParams } from "@/components/sales/shared/list-controls"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { LogsPanel } from "@/components/sales/tasks/logs-panel"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { DAY_GROUP_LABEL, groupTasks, lateByPerson, type DayGroup, type PersonLoad } from "./day-plan"
import { QuickLog } from "./quick-log"
import { TaskFormDialog } from "./task-dialogs"
import { TaskRow } from "./task-row"

const DUE_LABEL: Record<TaskDueFilter, string> = {
  overdue: "Only late tasks",
  today: "Only tasks for today",
  now: "Only late tasks and tasks for today",
  week: "Only tasks for this week",
}
const STATUS_LABEL: Record<SalesTaskStatus, string> = { PENDING: "To do", DONE: "Done", CANCELLED: "Cancelled" }
const STATUSES = Object.keys(STATUS_LABEL) as SalesTaskStatus[]
/** The server sends this many at most, the soonest first. */
const SERVER_LIMIT = 500
const GROUP_ROWS = 25

type Only = "high" | "takeout" | "project"
const KEEP: Record<Only, (t: SalesTaskSummary) => boolean> = {
  high: (t) => t.priority === "HIGH",
  takeout: (t) => t.origin === "FUNNEL_MEETING" || t.origin === "TAKE_OUT",
  project: (t) => t.origin === "PROJECT",
}

export function TasksPage({ initialDue, initialMine, initialTab = "tasks" }: {
  initialDue: TaskDueFilter | null
  initialMine: boolean | null
  initialTab?: "tasks" | "logs"
}) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken
  const { isLead, isSeller } = salesRoleFlags(user)
  // For looks only: the server refuses it either way.
  const { can } = useSalesPermissions()
  const address = useListParams()

  const [tab, setTabState] = useState(initialTab)
  const setTab = (next: "tasks" | "logs") => {
    setTabState(next)
    address.set({ tab: next === "logs" ? "logs" : null })
  }
  const [status, setStatus] = useState<SalesTaskStatus>("PENDING")
  const [due, setDue] = useState(initialDue)
  const [only, setOnly] = useState<Only | null>(null)
  const [mineChoice, setMine] = useState(initialMine)
  const mine = mineChoice ?? !isLead
  const [personId, setPersonId] = useState<string | null>(null)
  const [isCreating, setCreating] = useState(false)
  const search = useSearch()
  const today = todayIso()

  const filters: ListTasksQuery = useMemo(
    () => ({ status, ...(due && status === "PENDING" ? { due } : {}), ...(mine ? { mine: true } : {}), ...(search.q ? { q: search.q } : {}) }),
    [status, due, mine, search.q]
  )
  const query = useQuery({
    queryKey: salesKeys.tasks(filters as Record<string, unknown>),
    queryFn: () => listTasks(accessToken!, filters),
    enabled: isAuthed,
    // Keeps the rows, and the search box, on screen while a new search loads.
    placeholderData: (previous) => previous,
  })
  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const people = useMemo(() => (isLead && !mine && status === "PENDING" ? lateByPerson(items, today) : []), [isLead, mine, status, items, today])
  const ofPerson = personId ? items.filter((t) => t.assignedToEmployeeId === personId) : items
  const shown = only ? ofPerson.filter(KEEP[only]) : ofPerson
  const isFiltered = Boolean(only || personId || due || search.q)
  const clear = () => {
    setOnly(null)
    setPersonId(null)
    setDue(null)
    search.clear()
    address.set({ due: null })
  }
  const canAdd = can("task.create")

  return (
    <>
      <PageHeader kicker="Sales" title="Tasks and Logs" sub={isLead && !mine ? "What the team has to do, and what they did." : "What you have to do, and what you did."} />
      <div className="space-y-4">
        {isSeller && canAdd ? <QuickLog /> : null}
        {tab === "tasks" && people.length > 1 ? <WhoNeedsHelp people={people} value={personId} onChange={setPersonId} /> : null}

        <section className="overflow-hidden rounded-md border border-line bg-surface">
          <CountTabs
            label="Tasks or Logs"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "tasks", label: "Tasks", count: undefined },
              { value: "logs", label: "Logs", count: undefined },
            ]}
          />
          {tab === "logs" ? (
            <LogsPanel isLead={isLead} canAdd={canAdd} />
          ) : sessionStatus === "loading" || query.isPending ? (
            <div className="space-y-3 p-4 sm:px-5" aria-label="Loading tasks">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            </div>
          ) : query.isError ? (
            <div className="grid justify-items-start gap-3 p-4 sm:px-5">
              <PanelAlert>{toMessage(query.error)}</PanelAlert>
              <Button type="button" variant="outline" onClick={() => void query.refetch()} className="text-caption font-bold">Try again</Button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
                <SearchBox value={search.typed} onChange={search.setTyped} label="Search tasks" placeholder="Title, account or Opportunity" />
                <Select value={status} onValueChange={(v) => v && setStatus(v as SalesTaskStatus)}>
                  <SelectTrigger aria-label="Which tasks" className="min-w-28 flex-1 sm:flex-none">
                    <SelectValue>{() => STATUS_LABEL[status]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>{STATUSES.map((s) => <SelectItem key={s} value={s}>{STATUS_LABEL[s]}</SelectItem>)}</SelectContent>
                </Select>
                {isLead ? (
                  <Button type="button" variant="outline" aria-pressed={mine} onClick={() => { setMine(!mine); setPersonId(null) }} className={cn("text-caption font-bold", mine && "border-action bg-action-soft text-action-ink")}>
                    Only mine
                  </Button>
                ) : null}
                {canAdd ? (
                  <Button type="button" variant="outline" onClick={() => setCreating(true)} className="gap-1 text-caption font-bold md:ml-auto">
                    <RiAddLine className="size-4" aria-hidden />
                    Add a future task
                  </Button>
                ) : null}
              </div>
              <CountChips
                title="Show only"
                value={only}
                onChange={setOnly}
                chips={[
                  { value: "high", label: "High priority", icon: RiFlagLine, count: ofPerson.filter(KEEP.high).length },
                  { value: "takeout", label: "Take-outs", icon: RiHandbagLine, count: ofPerson.filter(KEEP.takeout).length },
                  { value: "project", label: "From a Project", icon: RiFolder3Line, count: ofPerson.filter(KEEP.project).length },
                ]}
              >
                {isFiltered ? <Button type="button" variant="link" onClick={clear} className="h-8 p-0 text-caption font-bold">Clear</Button> : null}
              </CountChips>
              {due && status === "PENDING" ? <p className="border-b border-line px-4 py-2 text-caption text-ink-muted sm:px-5">{DUE_LABEL[due]}. Press Clear to see all.</p> : null}

              {shown.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                  <RiTaskLine className="size-6 text-ink-muted" aria-hidden />
                  <p className="text-body-sm font-bold">{isFiltered ? "No task matches" : status === "PENDING" ? "Nothing to do" : `No ${STATUS_LABEL[status].toLowerCase()} tasks`}</p>
                  <p className="max-w-[48ch] text-caption leading-relaxed text-ink-muted">
                    {isFiltered ? "Change the search, or press Clear." : "A task is one thing to do by a day, like calling back or sending a quote."}
                  </p>
                </div>
              ) : status === "PENDING" ? (
                groupTasks(shown, today).filter((g) => g.tasks.length > 0).map((g) => <Group key={g.key} group={g.key} tasks={g.tasks} showPerson={!mine && !personId} />)
              ) : (
                <Rows tasks={status === "DONE" ? [...shown].sort((a, b) => (b.doneOn ?? "").localeCompare(a.doneOn ?? "")) : shown} showPerson={!mine && !personId} />
              )}
              {items.length >= SERVER_LIMIT ? <p className="border-t border-line px-4 py-3 text-caption text-ink-muted sm:px-5">Only the first {SERVER_LIMIT} tasks are here. Search to find the others.</p> : null}
            </>
          )}
        </section>
      </div>
      <TaskFormDialog open={isCreating} onOpenChange={setCreating} />
    </>
  )
}

/** A long list opens in parts, and always says how many are left. */
function Rows({ tasks, showPerson }: { tasks: SalesTaskSummary[]; showPerson: boolean }) {
  const [limit, setLimit] = useState(GROUP_ROWS)
  const left = tasks.length - limit
  return (
    <>
      <ul className="divide-y divide-line">
        {tasks.slice(0, limit).map((task) => <TaskRow key={task.id} task={task} showPerson={showPerson} />)}
      </ul>
      {left > 0 ? (
        <div className="border-t border-line px-4 py-2 sm:px-5">
          <Button type="button" variant="link" onClick={() => setLimit((n) => n + GROUP_ROWS)} className="h-8 p-0 text-caption font-bold">
            Show {Math.min(left, GROUP_ROWS)} more. {left} not shown
          </Button>
        </div>
      ) : null}
    </>
  )
}

function Group({ group, tasks, showPerson }: { group: DayGroup; tasks: SalesTaskSummary[]; showPerson: boolean }) {
  const [isOpen, setOpen] = useState(true)
  return (
    <div className="border-b border-line last:border-b-0">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setOpen(!isOpen)}
        className="flex min-h-9 w-full cursor-pointer items-center gap-2 bg-surface-subtle px-4 text-left text-body-sm focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none focus-visible:ring-inset sm:px-5 pointer-coarse:min-h-11"
      >
        <span className={cn("font-bold", group === "late" && "text-danger")}>{DAY_GROUP_LABEL[group]}</span>
        <span className="text-caption font-semibold text-ink-muted tabular-nums">{tasks.length}</span>
        <RiArrowDownSLine className={cn("ml-auto size-4 text-ink-muted transition-transform duration-150 motion-reduce:transition-none", isOpen && "rotate-180")} aria-hidden />
      </button>
      {isOpen ? <Rows tasks={tasks} showPerson={showPerson} /> : null}
    </div>
  )
}

/** Each person with their late count, the most late first. Press one to see only their tasks. */
function WhoNeedsHelp({ people, value, onChange }: { people: PersonLoad[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <section aria-label="Who needs help" className="rounded-md border border-line bg-surface p-4 sm:px-5">
      <p className="mb-2 text-body-sm font-bold">Who needs help</p>
      <div className="grid gap-2 sm:flex sm:flex-wrap">
        {people.map((p) => {
          const on = p.id === value
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? null : p.id)}
              className={cn(
                "flex min-h-9 cursor-pointer items-center justify-between gap-3 rounded-md border px-3 text-left text-caption font-semibold transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:min-h-11",
                on ? "border-action bg-action text-on-dark" : "border-line bg-surface hover:border-line-strong"
              )}
            >
              <span className="min-w-0 [overflow-wrap:anywhere]">{p.name}</span>
              <span className={cn("shrink-0 tabular-nums", on ? "" : p.late > 0 ? "text-danger" : "text-ink-muted")}>{p.late > 0 ? `${p.late} late` : `${p.open} to do`}</span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
