"use client"

/**
 * One task or log, with everything its person may do to it: finish, move, edit,
 * cancel, open again, delete and undo (owner, 2027-01-02). Every Sales page that
 * shows a task uses this row, so a task works the same everywhere. The server
 * decides who may do what; another person's row only shows.
 */

import { useState } from "react"
import Link from "next/link"
import { useMutation } from "@tanstack/react-query"
import { RiCheckLine } from "@remixicon/react"
import { toast } from "sonner"

import { changeTaskStatus, deleteTask, restoreTask, updateTask } from "@/lib/api/sales/tasks"
import type { ChangeTaskStatusBody, SalesTaskSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { todayIso } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { InlineBox, RowMenu, type MenuChoice } from "@/components/sales/shared/inline-box"
import { usePlanRefresh } from "@/components/sales/meetings/meeting-dialogs"
import { onDay } from "@/components/sales/shared/sales-shared"
import { generalTaskChoices } from "@/components/sales/shared/task-choices"
import { TASK_TYPE_LABEL } from "@/components/sales/shared/task-types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { addDays, dueWords } from "./day-plan"
import { TaskFormDialog } from "./task-dialogs"

const SMALL = "h-8 px-3 text-caption font-bold"
const LINK = "font-semibold text-ink-soft hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center"

/** Runs one change, refreshes every page that shows the task, then says what happened. */
function useTaskChange(task: SalesTaskSummary) {
  const { accessToken } = useSession()
  const refresh = usePlanRefresh()
  return useMutation({
    mutationFn: ({ run }: { run: (token: string) => Promise<unknown>; said: string; undo?: (token: string) => Promise<unknown> }) => run(accessToken!),
    onSuccess: (_result, { said, undo }) => {
      refresh()
      toast.success(said, {
        description: task.title,
        ...(undo
          ? { action: { label: "Undo", onClick: () => void undo(accessToken!).then(refresh, (err) => toast.error(toMessage(err))) } }
          : {}),
      })
    },
  })
}

type Ask = "done" | "cancel" | "delete" | null

export function TaskRow({ task, showPerson = false, showAccount = true, showOpportunity = true }: {
  task: SalesTaskSummary
  showPerson?: boolean
  /** Off on the account's own page. */
  showAccount?: boolean
  /** Off on the Opportunity's own page. */
  showOpportunity?: boolean
}) {
  const today = todayIso()
  const change = useTaskChange(task)
  const [ask, setAsk] = useState<Ask>(null)
  const [isEditing, setEditing] = useState(false)
  const open = (next: Ask) => {
    change.reset()
    setAsk(next)
  }

  const isPending = task.status === "PENDING"
  const isDone = task.status === "DONE"
  const isTakeOut = task.origin === "FUNNEL_MEETING" || task.origin === "TAKE_OUT"
  const may = generalTaskChoices(task)
  const move = (dueOn: string, words: string) =>
    change.mutate({ run: (t) => updateTask(t, task.id, { dueOn }), said: `Moved to ${words}.`, undo: (t) => updateTask(t, task.id, { dueOn: task.dueOn }) })

  const choices: MenuChoice[] = !task.canManage
    ? []
    : [
        { label: "Edit", onSelect: () => setEditing(true) },
        ...(isPending
          ? [
              { label: "Move to tomorrow", onSelect: () => move(addDays(today, 1), "tomorrow") },
              { label: "Move to next week", onSelect: () => move(addDays(today, 7), "next week") },
            ]
          : may.reopen
            ? [{ label: "Open again", onSelect: () => change.mutate({ run: (t) => changeTaskStatus(t, task.id, { status: "PENDING" }), said: "Open again." }) }]
            : []),
        ...(isPending && may.cancel ? [{ label: "Cancel task", danger: true, onSelect: () => open("cancel") }] : []),
        ...(task.canDelete ? [{ label: "Delete", danger: true, onSelect: () => open("delete") }] : []),
      ]

  const finish = (body: Extract<ChangeTaskStatusBody, { status: "DONE" }>) =>
    change.mutate(
      {
        run: (t) => changeTaskStatus(t, task.id, body),
        said: body.next ? "Done. The next one is planned." : "Done.",
        ...(body.next ? {} : { undo: (t: string) => changeTaskStatus(t, task.id, { status: "PENDING" }) }),
      },
      { onSuccess: () => setAsk(null) }
    )

  return (
    <li className="px-4 py-3 sm:px-5">
      <div className="flex items-start gap-3">
        {task.canManage && isPending ? (
          <button
            type="button"
            aria-label={`Mark done: ${task.title}`}
            aria-expanded={ask === "done"}
            disabled={change.isPending}
            onClick={() => open(ask === "done" ? null : "done")}
            className="group relative mt-0.5 flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border-2 border-line-strong text-transparent transition-colors duration-150 hover:border-action hover:text-action focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:after:absolute pointer-coarse:after:-inset-4 pointer-coarse:after:content-['']"
          >
            <RiCheckLine className="size-3.5" aria-hidden />
          </button>
        ) : (
          <span className={cn("mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full", isDone ? "bg-success-tint text-success" : "bg-surface-sunken text-ink-muted")}>
            {isDone ? <RiCheckLine className="size-3.5" aria-hidden /> : <span className="size-1.5 rounded-full bg-ink-faint" aria-hidden />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("min-w-0 text-body-sm font-semibold [overflow-wrap:anywhere]", task.status === "CANCELLED" && "text-ink-muted line-through")}>{task.title}</span>
            {task.priority === "HIGH" && isPending ? <Tag label="High" tone="red" /> : null}
            {isTakeOut ? <Tag label="Take-out" tone="yellow" /> : null}
            {task.isNextStep && isPending ? <Tag label="Next step" tone="neutral" /> : null}
            {task.status === "CANCELLED" ? <Tag label="Cancelled" tone="neutral" /> : null}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-ink-muted">
            <span className={cn("font-semibold tabular-nums", isPending && (task.overdue ? "text-danger" : task.dueOn === today ? "text-warning" : ""))}>
              {isDone ? `Done ${onDay(task.doneOn)}` : task.status === "CANCELLED" ? `Was due ${onDay(task.dueOn)}` : dueWords(task.dueOn, today)}
            </span>
            {showPerson ? <span>{task.assignedToName}</span> : null}
            {showAccount && task.salesAccountId ? <Link href={`/sales/accounts/${task.salesAccountId}`} className={LINK}>{task.salesAccountName}</Link> : null}
            {showOpportunity && task.opportunityId ? <Link href={`/sales/opportunities/${task.opportunityId}`} className={LINK}>{task.opportunityName}</Link> : null}
            {task.type !== "OTHER" ? <span>{TASK_TYPE_LABEL[task.type]}</span> : null}
            {task.givenByName ? <span>From {task.givenByName}</span> : null}
          </div>
          {task.detail ? <p className="mt-1 text-caption leading-relaxed whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]">{task.detail}</p> : null}
          {task.outcome ? <p className="mt-1 text-caption leading-relaxed whitespace-pre-line text-ink-soft [overflow-wrap:anywhere]"><span className="font-semibold">What came of it: </span>{task.outcome}</p> : null}
          {task.cancelReason ? <p className="mt-1 text-caption text-ink-soft [overflow-wrap:anywhere]"><span className="font-semibold">Why: </span>{task.cancelReason}</p> : null}
        </div>
        <RowMenu label={`More for ${task.title}`} choices={choices} />
      </div>

      {change.isError && !ask ? <div className="mt-2"><FormError>{toMessage(change.error)}</FormError></div> : null}
      {ask ? (
        <div className="mt-3 sm:pl-8">
          {ask === "done" ? (
            <DoneBox task={task} today={today} pending={change.isPending} error={change.isError ? toMessage(change.error) : null} onBack={() => setAsk(null)} onDone={finish} />
          ) : (
            <EndBox
              task={task}
              ask={ask}
              pending={change.isPending}
              error={change.isError ? toMessage(change.error) : null}
              onBack={() => setAsk(null)}
              onYes={(reason) =>
                change.mutate(
                  ask === "delete"
                    ? { run: (t) => deleteTask(t, task.id), said: "Deleted.", undo: (t) => restoreTask(t, task.id) }
                    : { run: (t) => changeTaskStatus(t, task.id, { status: "CANCELLED", reason }), said: "Cancelled.", undo: (t) => changeTaskStatus(t, task.id, { status: "PENDING" }) },
                  { onSuccess: () => setAsk(null) }
                )
              }
            />
          )}
        </div>
      ) : null}
      {task.canManage ? <TaskFormDialog open={isEditing} onOpenChange={setEditing} task={task} /> : null}
    </li>
  )
}

const NEXT_CHOICES = [
  { value: "none", label: "No" },
  { value: "1", label: "Tomorrow" },
  { value: "3", label: "In 3 days" },
  { value: "7", label: "Next week" },
] as const

/** "No", or the day of the job after this one, and what it is. */
export function NextOne({ label, title, when, onTitle, onWhen }: { label: string; title: string; when: string; onTitle: (v: string) => void; onWhen: (v: string) => void }) {
  return (
    <div className="grid gap-2">
      <Field label={label}>
        <ChoiceChips label={label} choices={NEXT_CHOICES} value={when as (typeof NEXT_CHOICES)[number]["value"]} onChange={onWhen} />
      </Field>
      {when !== "none" ? <Input aria-label="What is the next task?" maxLength={180} value={title} onChange={(e) => onTitle(e.target.value)} placeholder="What is the next task?" /> : null}
    </div>
  )
}

function DoneBox({ task, today, pending, error, onBack, onDone }: {
  task: SalesTaskSummary
  today: string
  pending: boolean
  error: string | null
  onBack: () => void
  onDone: (body: Extract<ChangeTaskStatusBody, { status: "DONE" }>) => void
}) {
  const [outcome, setOutcome] = useState("")
  const [doneOn, setDoneOn] = useState(today)
  const [when, setWhen] = useState("none")
  const [next, setNext] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const save = () => {
    if (!doneOn || doneOn > today) return setProblem("Choose today or an earlier day.")
    if (when !== "none" && next.trim().length < 2) return setProblem("Write what the next task is, or choose No.")
    setProblem(null)
    onDone({
      status: "DONE", doneOn,
      ...(outcome.trim() ? { outcome: outcome.trim() } : {}),
      ...(when === "none" ? {} : { next: { title: next.trim(), dueOn: addDays(today, Number(when)) } }),
    })
  }
  return (
    <InlineBox
      title="Mark it done"
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onBack} className={SMALL}>Back</Button>
          <Button type="button" disabled={pending} onClick={save} className={cn(SMALL, FILL.action)}>{pending ? "Saving…" : "Done"}</Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="What came of it?" htmlFor={`outcome-${task.id}`} hint="Optional.">
          <Textarea id={`outcome-${task.id}`} rows={2} maxLength={2000} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="They want the price split by year" />
        </Field>
        <Field label="Day done">
          <DayChips id={`done-${task.id}`} label="Day done" today={today} direction="back" value={doneOn} onChange={setDoneOn} />
        </Field>
        <NextOne label={task.isNextStep ? "Plan the next step?" : "Plan the next one?"} title={next} when={when} onTitle={setNext} onWhen={setWhen} />
        {problem || error ? <FormError>{problem ?? error}</FormError> : null}
      </div>
    </InlineBox>
  )
}

function EndBox({ task, ask, pending, error, onBack, onYes }: {
  task: SalesTaskSummary
  ask: "cancel" | "delete"
  pending: boolean
  error: string | null
  onBack: () => void
  onYes: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const isDelete = ask === "delete"
  const isLog = task.status === "DONE"
  const text = isDelete
    ? isLog
      ? "It leaves your log. If your KPI counted it, it no longer does."
      : "Only for a task added by mistake. If the plan changed, use Cancel task, so the reason is kept."
    : `It stays in the history with your reason.${task.whyNotDelete ? ` ${task.whyNotDelete}` : ""}`
  return (
    <InlineBox
      tone="danger"
      title={isDelete ? (isLog ? "Delete this log?" : "Delete this task?") : "Cancel this task?"}
      description={text}
      footer={
        <>
          <Button type="button" variant="outline" disabled={pending} onClick={onBack} className={SMALL}>Keep it</Button>
          <Button
            type="button"
            disabled={pending}
            onClick={() => (!isDelete && reason.trim().length < 2 ? setProblem("Write why it is cancelled.") : onYes(reason.trim()))}
            className={cn(SMALL, FILL.danger)}
          >
            {pending ? "Saving…" : isDelete ? "Delete" : "Cancel task"}
          </Button>
        </>
      }
    >
      {isDelete ? null : (
        <Field label="Why is it cancelled?" htmlFor={`reason-${task.id}`}>
          <Input id={`reason-${task.id}`} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      )}
      {problem || error ? <div className="mt-2"><FormError>{problem ?? error}</FormError></div> : null}
    </InlineBox>
  )
}
