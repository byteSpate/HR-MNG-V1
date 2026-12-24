"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine } from "@remixicon/react"

import { cancelProjectTask, deleteProjectTask, listProjectTasks } from "@/lib/api/sales/projects"
import { changeTaskStatus } from "@/lib/api/sales/tasks"
import { planWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectSummary, SalesTaskSummary } from "@/lib/api/types"
import { dayText } from "@/lib/day"
import { afterMilestoneText, openFirst } from "@/lib/project-plan"
import { ConfirmDeleteDialog, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ProjectStatusTab } from "@/components/sales/projects/project-status-tab"
import { AddManyTasksDialog, AddTaskForm, CancelTaskDialog, EditTaskDialog } from "@/components/sales/projects/project-task-forms"
import { Panel, PanelHeading, RetryNote } from "@/components/sales/shared/panel"
import { TASK_STATUS_LABEL } from "@/components/sales/shared/sales-shared"
import { projectTaskChoices } from "@/components/sales/shared/task-choices"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"

const STATUS_TONE = { PENDING: "neutral", DONE: "green", CANCELLED: "neutral" } as const
const SMALL = "h-8 gap-1 text-caption font-bold"
/** The key of the add form that is not inside a milestone. */
const NO_MILESTONE = "none"

/**
 * The work on a Project (spec §2.1, and the owner's list of 2026-12-24). A
 * Project Task is a `SalesTask`, so it also shows on the person's own Tasks and
 * Logs page and carries the same reminder.
 *
 * With `onSaved` this is the software Plan: tasks sit under their milestone.
 * Without it, one list, and each task names its milestone.
 */
export function ProjectTasksTab({ project, onSaved }: { project: ProjectSummary; onSaved?: (project: ProjectSummary) => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState<string | null>(null)
  const [addingMany, setAddingMany] = useState(false)
  const [editing, setEditing] = useState<SalesTaskSummary | null>(null)
  const [cancelling, setCancelling] = useState<SalesTaskSummary | null>(null)
  const [deleting, setDeleting] = useState<SalesTaskSummary | null>(null)
  const [showCancelled, setShowCancelled] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const tasks = useQuery({
    queryKey: salesKeys.projectTasks(project.id),
    queryFn: () => listProjectTasks(accessToken!, project.id),
    enabled: !!accessToken,
  })
  const mayAdd = project.canManage || project.canTick

  const refresh = async () => {
    // The numbers on the Overview move with the tasks, and the person's own
    // Tasks and Logs page and its badges move with them too.
    await queryClient.invalidateQueries({ queryKey: salesKeys.project(project.id) })
    for (const queryKey of planWriteKeys()) void queryClient.invalidateQueries({ queryKey })
  }
  const saved = async () => { setError(null); setCancelling(null); setDeleting(null); await refresh() }

  const done = useMutation({
    mutationFn: (task: SalesTaskSummary) => changeTaskStatus(accessToken!, task.id, { status: "DONE" }),
    onSuccess: saved,
    onError: (err) => setError(toMessage(err)),
  })
  const cancel = useMutation({
    mutationFn: ({ task, reason }: { task: SalesTaskSummary; reason: string }) => cancelProjectTask(accessToken!, task.id, reason),
    onSuccess: saved,
  })
  const remove = useMutation({
    mutationFn: (task: SalesTaskSummary) => deleteProjectTask(accessToken!, task.id),
    onSuccess: saved,
    onError: (err) => { setDeleting(null); setError(toMessage(err)) },
  })

  const all = tasks.data ?? []
  const cancelledCount = all.filter((t) => t.status === "CANCELLED").length
  const visible = openFirst(showCancelled ? all : all.filter((t) => t.status !== "CANCELLED"))
  const link = "h-auto p-0 text-caption font-bold underline pointer-coarse:py-2"

  const item = (task: SalesTaskSummary) => {
    const choices = projectTaskChoices(task, project.canManage)
    const milestone = project.milestones.find((m) => m.id === task.milestoneId)
    const moduleName = project.lines.find((l) => l.id === task.moduleId)?.product
    const late = task.status === "PENDING" ? afterMilestoneText(task.dueOn, milestone) : null
    return (
      <li key={task.id} className="grid gap-1 py-2.5">
        <div className="flex items-start justify-between gap-3">
          <span className={`min-w-0 text-body-sm font-semibold [overflow-wrap:anywhere] ${task.status === "CANCELLED" ? TONE.muted : ""}`}>{task.title}</span>
          <span className="shrink-0"><Tag label={TASK_STATUS_LABEL[task.status]} tone={STATUS_TONE[task.status]} /></span>
        </div>
        <div className={`text-caption [overflow-wrap:anywhere] ${TONE.muted}`}>
          {task.assignedToName} · <span className={task.overdue ? "font-semibold text-danger" : undefined}>Due {dayText(task.dueOn)}{task.overdue ? " (late)" : ""}</span>
          {!onSaved && milestone ? ` · ${milestone.title}` : ""}
          {moduleName ? ` · Module: ${moduleName}` : ""}
        </div>
        {late ? <div className="text-caption font-semibold text-warning">{late}</div> : null}
        {task.cancelReason ? <div className={`text-caption [overflow-wrap:anywhere] ${TONE.muted}`}>Cancelled: {task.cancelReason}</div> : null}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {choices.done ? <Button type="button" variant="link" disabled={done.isPending} onClick={() => done.mutate(task)} className={link}>Mark done</Button> : null}
          {choices.edit ? <Button type="button" variant="link" onClick={() => setEditing(task)} className={link}>Edit</Button> : null}
          {choices.cancel ? <Button type="button" variant="link" onClick={() => { cancel.reset(); setCancelling(task) }} className={`${link} text-ink-muted`}>Cancel</Button> : null}
          {choices.remove ? <Button type="button" variant="link" onClick={() => setDeleting(task)} className={`${link} text-danger`}>Delete</Button> : null}
        </div>
      </li>
    )
  }

  /** One list with its own add form, so a new task lands where the person is looking. */
  const section = (group: SalesTaskSummary[], milestoneId: string | null, empty: string) => {
    const key = milestoneId ?? NO_MILESTONE
    return (
      <div>
        {group.length > 0 ? <ul className="divide-y divide-line">{group.map(item)}</ul> : (
          <p className={`text-caption ${TONE.muted}`}>{empty}</p>
        )}
        {!mayAdd ? null : adding === key ? (
          <AddTaskForm project={project} milestoneId={milestoneId ?? undefined} onAdded={refresh} onClose={() => setAdding(null)} />
        ) : (
          <Button type="button" variant="outline" onClick={() => setAdding(key)} className={`mt-2 ${SMALL}`}>
            <RiAddLine className="size-3.5" aria-hidden /> Add task
          </Button>
        )}
      </div>
    )
  }

  const loading = (
    <div className="grid gap-2" aria-busy><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></div>
  )
  const loose = visible.filter((t) => !onSaved || !t.milestoneId)

  return (
    <div className="grid min-w-0 gap-4">
      {tasks.isSuccess && (mayAdd || cancelledCount > 0) ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {cancelledCount > 0 ? (
            <label className="flex items-center gap-2 text-body-sm">
              <Checkbox checked={showCancelled} onCheckedChange={(v) => setShowCancelled(v === true)} />
              Show cancelled ({cancelledCount})
            </label>
          ) : <span />}
          {mayAdd ? (
            <Button type="button" variant="outline" onClick={() => setAddingMany(true)} className={SMALL}>
              <RiAddLine className="size-3.5" aria-hidden /> Add many tasks
            </Button>
          ) : null}
        </div>
      ) : null}
      {error ? <PanelAlert>{error}</PanelAlert> : null}
      {tasks.isError ? (
        <Panel><RetryNote onRetry={() => tasks.refetch()}>The tasks did not load.</RetryNote></Panel>
      ) : null}

      {onSaved ? (
        <ProjectStatusTab
          project={project}
          onSaved={onSaved}
          renderTasks={(id) => tasks.isPending ? loading : tasks.isError ? null
            : section(visible.filter((t) => t.milestoneId === id), id, "No tasks in this milestone yet.")}
        />
      ) : null}
      {tasks.isError ? null : (
        <Panel>
          <PanelHeading title={onSaved ? "Other tasks" : "Tasks"} />
          {tasks.isPending ? loading : section(loose, null,
            onSaved ? "No tasks outside a milestone." : "No tasks yet. Add what needs to be done, who does it, and by when.")}
        </Panel>
      )}

      {addingMany ? <AddManyTasksDialog project={project} onClose={() => setAddingMany(false)} onAdded={refresh} /> : null}
      {editing ? <EditTaskDialog key={editing.id} project={project} task={editing} onClose={() => setEditing(null)} onSaved={saved} /> : null}
      {cancelling ? (
        <CancelTaskDialog
          pending={cancel.isPending}
          error={cancel.isError ? toMessage(cancel.error) : null}
          onCancel={() => setCancelling(null)}
          onConfirm={(reason) => cancel.mutate({ task: cancelling, reason })}
        />
      ) : null}
      <ConfirmDeleteDialog
        open={deleting !== null}
        what="this task"
        detail={deleting ? `${deleting.title}. Activity keeps its name and who deleted it.` : null}
        pending={remove.isPending}
        onCancel={() => setDeleting(null)}
        onConfirm={() => deleting && remove.mutate(deleting)}
      />
    </div>
  )
}
