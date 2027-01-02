"use client"

/**
 * The window for a task or a log, new or saved (owner, 2027-01-02). Everything
 * a person may change is in it: the account, the Opportunity, the meeting, the
 * day, and what came of a finished task. Finishing, moving, cancelling and
 * deleting are on the row itself (task-row.tsx).
 *
 * A task is always the maker's own, so there is no "for whom" field.
 */

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { listOpportunities } from "@/lib/api/sales/opportunities"
import { listMeetings } from "@/lib/api/sales/meetings"
import { createTask, logDoneTask, updateTask } from "@/lib/api/sales/tasks"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound, useDraftState, useRestoredDraft } from "@/lib/drafts"
import { todayIso } from "@/lib/quotes"
import { DraftNotice } from "@/components/dashboard/draft-notice"
import type { SalesTaskPriority, SalesTaskSummary } from "@/lib/api/types"
import { DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { AppDialogBody, AppDialogFooter, AppDialogForm, AppDialogFrame, AppDialogHeader, AppDialogRoot } from "@/components/ds/app-dialog"
import { RetryNote } from "@/components/sales/shared/panel"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { AccountPicker, usePlanRefresh } from "@/components/sales/meetings/meeting-dialogs"
import { TASK_PRIORITY_LABEL, meetingWhen } from "@/components/sales/shared/sales-shared"
import { TASK_TYPE_LABEL, TASK_TYPES } from "@/components/sales/shared/task-types"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { changedTaskBody, EMPTY_TASK, fieldsOf, newLogBody, newTaskBody, taskProblem, type TaskFields } from "./task-fields"

export const TYPE_CHOICES = TASK_TYPES.map((value) => ({ value, label: TASK_TYPE_LABEL[value] }))
const PRIORITY_CHOICES = (["LOW", "NORMAL", "HIGH"] as SalesTaskPriority[]).map((value) => ({ value, label: TASK_PRIORITY_LABEL[value] }))
/** A select's "none", since an empty value reads as nothing chosen at all. */
const NONE = "none"

interface Start {
  title?: string
  dueOn?: string
}

export function TaskFormDialog({ open, onOpenChange, kind = "task", accountId, opportunityId, meetingId, task, start }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** For a new one: work to do, or work already done. A saved one knows by itself. */
  kind?: "task" | "log"
  /** Filled in when opened from an account or an Opportunity. */
  accountId?: string
  opportunityId?: string
  meetingId?: string
  /** Present when editing. */
  task?: SalesTaskSummary
  start?: Start
}) {
  const isLog = task ? task.status === "DONE" : kind === "log"
  // Only new work keeps a draft. An edit starts from what is saved.
  const draftKey = task ? null : `task-new:${[kind, accountId, opportunityId, meetingId, start?.title, start?.dueOn].join("|")}`
  const draft = useDraftRound(draftKey ?? "")
  return (
    <AppDialogRoot open={open} onOpenChange={onOpenChange}>
      <AppDialogFrame>
        <AppDialogHeader title={task ? (isLog ? "Edit finished work" : "Edit task") : isLog ? "I did this" : "New task"} />
        {open ? (
          <TaskForm
            key={draft.round}
            draftKey={draftKey}
            onStartAgain={draft.startAgain}
            isLog={isLog}
            task={task}
            initial={
              task
                ? fieldsOf(task)
                : {
                    ...EMPTY_TASK,
                    title: start?.title ?? "", day: start?.dueOn ?? (isLog ? todayIso() : ""),
                    accountId: accountId ?? "", opportunityId: opportunityId ?? "", meetingId: meetingId ?? "",
                  }
            }
            onDone={() => onOpenChange(false)}
          />
        ) : null}
      </AppDialogFrame>
    </AppDialogRoot>
  )
}

function TaskForm({ draftKey, onStartAgain, isLog, task, initial, onDone }: {
  draftKey: string | null
  onStartAgain: () => void
  isLog: boolean
  task?: SalesTaskSummary
  initial: TaskFields
  onDone: () => void
}) {
  const { accessToken } = useSession()
  const refresh = usePlanRefresh()
  const restored = useRestoredDraft(draftKey)
  const [fields, setFields] = useDraftState<TaskFields>(draftKey, "fields", initial)
  const [error, setError] = useState<string | null>(null)
  const set = (change: Partial<TaskFields>) => setFields((f) => ({ ...f, ...change }))
  const today = todayIso()

  const mutation = useMutation({
    mutationFn: async () => {
      if (!task) return isLog ? logDoneTask(accessToken!, newLogBody(fields)) : createTask(accessToken!, newTaskBody(fields))
      const body = changedTaskBody(task, fields)
      return body ? updateTask(accessToken!, task.id, body) : task
    },
    onSuccess: () => {
      if (draftKey) clearDraft(draftKey)
      refresh()
      onDone()
    },
    onError: (err) => setError(toMessage(err)),
  })

  function submit() {
    setError(null)
    const problem = taskProblem(fields, isLog ? "log" : "task", today)
    if (problem) {
      document.getElementById(`task-${problem.field}`)?.focus()
      return setError(problem.text)
    }
    mutation.mutate()
  }

  return (
    <AppDialogForm onSubmit={submit}>
      <AppDialogBody>
        <div className="grid gap-4">
          {restored ? <DraftNotice onStartAgain={onStartAgain} /> : null}
          <Field label={isLog ? "What did you do?" : "What is the task?"} htmlFor="task-title">
            <Input id="task-title" value={fields.title} maxLength={180} onChange={(e) => set({ title: e.target.value })} placeholder={isLog ? "Sent the BOQ to the customer" : "Call the IT head about the price"} />
          </Field>
          <Field
            label={isLog ? "Which day did you do it?" : "Due"}
            help={isLog ? "It decides which day of your log it is on." : "It is in your daily email that day, and every day after until it is done."}
          >
            <DayChips id="task-day" label={isLog ? "Day done" : "Due"} today={today} direction={isLog ? "back" : "ahead"} value={fields.day} onChange={(day) => set({ day })} />
          </Field>
          <Field label="Type">
            <ChoiceChips label="Type" choices={TYPE_CHOICES} value={fields.type} onChange={(type) => set({ type })} />
          </Field>
          {isLog ? null : (
            <Field label="Priority">
              <ChoiceChips label="Priority" choices={PRIORITY_CHOICES} value={fields.priority} onChange={(priority) => set({ priority })} />
            </Field>
          )}
          <WorkLinks fields={fields} set={set} isFixed={task?.origin === "PROJECT"} />
          <Field label="Details" htmlFor="task-detail" hint="Optional.">
            <Textarea id="task-detail" value={fields.detail} maxLength={2000} onChange={(e) => set({ detail: e.target.value })} placeholder="Who you spoke to, what was agreed" />
          </Field>
          {task?.status === "DONE" ? (
            <Field label="What came of it?" htmlFor="task-outcome" hint="Optional.">
              <Textarea id="task-outcome" value={fields.outcome} maxLength={2000} onChange={(e) => set({ outcome: e.target.value })} />
            </Field>
          ) : null}
          {error ? <FormError>{error}</FormError> : null}
        </div>
      </AppDialogBody>
      <AppDialogFooter>
        <DialogActions
          pending={mutation.isPending}
          submitLabel={task ? "Save" : isLog ? "Save to log" : "Add the task"}
          disabled={false}
          onCancel={() => {
            // Cancel throws the draft away. A click outside keeps it.
            if (draftKey) clearDraft(draftKey)
            onDone()
          }}
          onSubmit={submit}
        />
      </AppDialogFooter>
    </AppDialogForm>
  )
}

/** Account, then its Opportunities and meetings. Changing the account takes the other two off. */
export function WorkLinks({ fields, set, isFixed = false }: { fields: TaskFields; set: (change: Partial<TaskFields>) => void; isFixed?: boolean }) {
  const { accessToken } = useSession()
  const { accountId, opportunityId, meetingId } = fields
  const enabled = !!accessToken && !!accountId && !isFixed
  const opportunities = useQuery({
    queryKey: salesKeys.opportunities({ salesAccountId: accountId }),
    queryFn: () => listOpportunities(accessToken!, { salesAccountId: accountId }),
    enabled,
  })
  const meetings = useQuery({
    queryKey: salesKeys.meetings({ salesAccountId: accountId }),
    queryFn: () => listMeetings(accessToken!, { salesAccountId: accountId }),
    enabled,
  })
  if (isFixed) return <p className="text-caption text-ink-muted">This task belongs to a Project, so its account and Opportunity stay the same.</p>
  return (
    <>
      <Field label="Account" htmlFor="task-account" hint="Optional." help="Leave it empty for work that is not about an account, like learning or office work.">
        <AccountPicker id="task-account" noneLabel="No account" value={accountId} onChange={(id) => set({ accountId: id, opportunityId: "", meetingId: "" })} />
      </Field>
      {accountId ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <LinkSelect
            id="task-opportunity" label="Opportunity" none="Not about one Opportunity" failed="The Opportunities could not be loaded."
            query={opportunities} value={opportunityId} onChange={(id) => set({ opportunityId: id })}
            items={(opportunities.data?.items ?? []).map((o) => ({ id: o.id, label: o.name }))}
          />
          <LinkSelect
            id="task-meeting" label="Meeting" none="Not from a meeting" failed="The meetings could not be loaded."
            query={meetings} value={meetingId} onChange={(id) => set({ meetingId: id })}
            items={(meetings.data?.items ?? []).map((m) => ({ id: m.id, label: `${m.title}, ${meetingWhen(m.scheduledAt)}` }))}
          />
        </div>
      ) : null}
    </>
  )
}

function LinkSelect({ id, label, none, failed, query, value, onChange, items }: {
  id: string
  label: string
  none: string
  failed: string
  query: { isPending: boolean; isError: boolean; refetch: () => unknown }
  value: string
  onChange: (id: string) => void
  items: { id: string; label: string }[]
}) {
  return (
    <div className="min-w-0">
      <Field label={label} htmlFor={id} hint={query.isPending ? "Loading…" : "Optional."}>
        <Select disabled={query.isPending} value={value || NONE} onValueChange={(v) => onChange(!v || v === NONE ? "" : v)}>
          <SelectTrigger id={id} className="w-full min-w-0">
            <SelectValue>{(v: string | null) => <span className="truncate">{items.find((i) => i.id === v)?.label ?? none}</span>}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NONE}>{none}</SelectItem>
            {items.map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
          </SelectContent>
        </Select>
        {query.isError ? <RetryNote onRetry={() => void query.refetch()}>{failed}</RetryNote> : null}
      </Field>
    </div>
  )
}
