"use client"

/**
 * The Logs tab (owner, 2026-11-02; a week strip since 2027-01-02): one week of
 * finished work. The strip counts each day, so an empty day is easy to see and
 * fill. A done task counts for the day it was done, not the day it was planned.
 */

import { useMemo, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { RiArrowLeftSLine, RiArrowRightSLine, RiCalendarCheckLine, RiImageLine } from "@remixicon/react"

import { listMeetingAttendeeOptions, listMeetings } from "@/lib/api/sales/meetings"
import { salesKeys } from "@/lib/api/sales/keys"
import { listTasks } from "@/lib/api/sales/tasks"
import { useSession } from "@/lib/auth/session-context"
import type { ListMeetingsQuery, ListTasksQuery, SalesMeetingSummary, SalesTaskType } from "@/lib/api/types"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { TASK_TYPE_LABEL, TASK_TYPES } from "@/components/sales/shared/task-types"
import { DayLogPreview } from "@/components/sales/tasks/day-log-preview"
import { TaskFormDialog } from "@/components/sales/tasks/task-dialogs"
import { TaskRow } from "@/components/sales/tasks/task-row"
import { logDaySlots, shiftWeek, weekInstants, weekLabel, weekRange, weekStartOf } from "@/components/sales/tasks/logs-days"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { todayIso } from "@/lib/quotes"

/** A select's "any", since an empty value reads as nothing chosen at all. */
const ANY = "any"
const ME = "me"

/** A finished meeting. It is changed on the Meetings page. */
function MeetingLogRow({ meeting }: { meeting: SalesMeetingSummary }) {
  const about = [meeting.salesAccountName, meeting.opportunitySerial, meeting.outcome].filter(Boolean).join(" · ")
  return (
    <li className="flex items-start gap-3 px-4 py-3 sm:px-5">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-success-tint text-success"><RiCalendarCheckLine className="size-3.5" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-body-sm font-semibold [overflow-wrap:anywhere]">{meeting.title}</span>
        <span className="block text-caption text-ink-muted [overflow-wrap:anywhere]">Meeting{about ? ` · ${about}` : ""}</span>
      </span>
    </li>
  )
}

export function LogsPanel({ isLead, canAdd }: { isLead: boolean; canAdd: boolean }) {
  const { accessToken, status: sessionStatus } = useSession()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken

  const today = todayIso()
  const [weekStart, setWeekStart] = useState(() => weekStartOf(today))
  const [type, setType] = useState<SalesTaskType | "">("")
  const [person, setPerson] = useState(ME)
  const [picked, setPicked] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [previewing, setPreviewing] = useState(false)

  // Only a Sales Admin can read another person's log, so only they get the picker.
  const people = useQuery({
    queryKey: ["sales", "log-people"],
    queryFn: () => listMeetingAttendeeOptions(accessToken!),
    enabled: isAuthed && isLead,
  })

  const filters: ListTasksQuery = useMemo(
    () => ({
      status: "DONE",
      ...weekRange(weekStart),
      ...(type ? { type } : {}),
      ...(person === ME ? { mine: true } : { assignedToEmployeeId: person }),
    }),
    [weekStart, type, person]
  )
  const query = useQuery({
    queryKey: salesKeys.tasks({ ...filters, view: "logs" } as Record<string, unknown>),
    queryFn: () => listTasks(accessToken!, filters),
    enabled: isAuthed,
  })

  // Finished meetings join the log (owner, 2026-12-10), the same ones the log
  // picture shows. A meeting is not a type of task, so a type filter hides them.
  const meetingFilters: ListMeetingsQuery = useMemo(
    () => ({
      status: "COMPLETED",
      ...weekInstants(weekStart),
      ...(person === ME ? { mine: true } : { attendeeEmployeeId: person }),
    }),
    [weekStart, person]
  )
  const meetingsQuery = useQuery({
    queryKey: salesKeys.meetings({ ...meetingFilters, view: "logs" } as Record<string, unknown>),
    queryFn: () => listMeetings(accessToken!, meetingFilters),
    enabled: isAuthed && !type,
  })
  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const meetings = useMemo(() => (type ? [] : (meetingsQuery.data?.items ?? [])), [type, meetingsQuery.data])
  const slots = useMemo(() => logDaySlots(weekStart, items, meetings), [weekStart, items, meetings])
  const thisWeek = weekStartOf(today)
  const isLoading = sessionStatus === "loading" || query.isPending || (!type && meetingsQuery.isPending)
  const ownLog = person === ME

  const ready = !isLoading && !query.isError && !meetingsQuery.isError
  const countOf = (slot: (typeof slots)[number]) => slot.tasks.length + slot.meetings.length
  // The day pressed, then today, then the last day with something on it.
  const slot = slots.find((s) => s.date === picked) ?? slots.find((s) => s.date === today) ?? [...slots].reverse().find((s) => countOf(s) > 0) ?? slots[0]
  const goTo = (week: string) => {
    setWeekStart(week)
    setPicked(null)
  }

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
        <div className="flex w-full items-center justify-between gap-1 sm:w-auto">
          <Button type="button" variant="outline" size="icon" aria-label="Earlier week" onClick={() => goTo(shiftWeek(weekStart, -1))}>
            <RiArrowLeftSLine className="size-4" aria-hidden />
          </Button>
          <span className="px-1 text-center text-body-sm font-bold tabular-nums">{weekLabel(weekStart)}</span>
          <Button type="button" variant="outline" size="icon" aria-label="Later week" disabled={weekStart >= thisWeek} onClick={() => goTo(shiftWeek(weekStart, 1))}>
            <RiArrowRightSLine className="size-4" aria-hidden />
          </Button>
        </div>
        {weekStart !== thisWeek ? <Button type="button" variant="link" onClick={() => goTo(thisWeek)} className="p-0 text-caption font-bold">This week</Button> : null}
        <Select value={type || ANY} onValueChange={(v) => setType(!v || v === ANY ? "" : (v as SalesTaskType))}>
          <SelectTrigger aria-label="Type of work" className="min-w-32 flex-1 sm:flex-none">
            <SelectValue>{() => (type ? TASK_TYPE_LABEL[type] : "Any type")}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>Any type</SelectItem>
            {TASK_TYPES.map((t) => <SelectItem key={t} value={t}>{TASK_TYPE_LABEL[t]}</SelectItem>)}
          </SelectContent>
        </Select>
        {isLead && people.data ? (
          <Select value={person} onValueChange={(v) => v && setPerson(v)}>
            <SelectTrigger aria-label="Whose log" className="min-w-32 flex-1 sm:flex-none">
              <SelectValue>{() => (ownLog ? "My log" : (people.data.find((p) => p.id === person)?.fullName ?? "A person"))}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ME}>My log</SelectItem>
              {people.data.map((p) => <SelectItem key={p.id} value={p.id}>{p.fullName}</SelectItem>)}
            </SelectContent>
          </Select>
        ) : null}
        {/* Your own log only (owner, 2026-11-10): each person shows their own day. */}
        {ownLog ? (
          <Button type="button" variant="outline" onClick={() => setPreviewing(true)} className="text-caption font-bold md:ml-auto">
            <RiImageLine className="size-4" aria-hidden />
            Preview log
          </Button>
        ) : null}
      </div>

      {query.isError || meetingsQuery.isError ? (
        <div className="grid justify-items-start gap-3 p-4 sm:px-5">
          <PanelAlert>{toMessage(query.error ?? meetingsQuery.error)}</PanelAlert>
          <Button type="button" variant="outline" onClick={() => void (query.isError ? query.refetch() : meetingsQuery.refetch())} className="text-caption font-bold">Try again</Button>
        </div>
      ) : !ready ? (
        <div className="p-4 sm:px-5"><Skeleton className="h-48 w-full" /></div>
      ) : (
        <>
          <div role="group" aria-label="Days of this week" className="grid auto-cols-fr grid-flow-col gap-1 border-b border-line p-2 sm:gap-2 sm:px-5 sm:py-3">
            {slots.map((s) => {
              const count = countOf(s)
              const isFuture = s.date > today
              const on = s.date === slot.date
              return (
                <button
                  key={s.date}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${s.label} ${Number(s.date.slice(8))}, ${isFuture ? "not yet" : `${count} logged`}`}
                  onClick={() => setPicked(s.date)}
                  className={cn(
                    "flex min-h-16 min-w-0 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md border text-caption transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
                    on ? "border-action bg-action-soft text-action-ink" : "border-line hover:border-line-strong",
                    !on && (isFuture ? "text-ink-muted" : count === 0 ? "text-warning" : "text-ink")
                  )}
                >
                  <span>{s.label.slice(0, 3)} {Number(s.date.slice(8))}</span>
                  <span className="text-title-sm font-bold tabular-nums">{isFuture && count === 0 ? "-" : count}</span>
                  {s.date === today ? <span className="font-semibold">Today</span> : null}
                </button>
              )
            })}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-1 sm:px-5">
            <p className="text-body-sm font-bold">{slot.label}</p>
            {ownLog && canAdd && slot.date <= today ? (
              <Button type="button" variant="outline" onClick={() => setAdding(true)} className="h-8 px-3 text-caption font-bold">Add to this day</Button>
            ) : null}
          </div>
          {countOf(slot) === 0 ? (
            <p className="px-4 pt-1 pb-4 text-caption text-ink-muted sm:px-5">{slot.date > today ? "This day is not here yet." : type ? "No log of this type on this day." : "Nothing logged on this day."}</p>
          ) : (
            <ul className="divide-y divide-line">
              {slot.meetings.map((meeting) => <MeetingLogRow key={meeting.id} meeting={meeting} />)}
              {slot.tasks.map((task) => <TaskRow key={task.id} task={task} />)}
            </ul>
          )}
        </>
      )}
      <DayLogPreview open={previewing} onOpenChange={setPreviewing} weekStart={weekStart} today={today} />
      <TaskFormDialog open={adding} onOpenChange={setAdding} kind="log" start={{ dueOn: slot.date }} />
    </div>
  )
}
