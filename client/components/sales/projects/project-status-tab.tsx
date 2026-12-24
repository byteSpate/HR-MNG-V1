"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { RiAddLine } from "@remixicon/react"

import { addMilestone, changeProjectStatus, listProjectTasks, removeMilestone, updateMilestone } from "@/lib/api/sales/projects"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type { ProjectStatus, ProjectSummary } from "@/lib/api/types"
import {
  ConfirmDeleteDialog, ConfirmDialog, DialogActions, Field, FormError, PanelAlert, TONE, toMessage,
} from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { ProjectActivityPanel } from "@/components/sales/projects/project-activity-panel"
import type { Tone } from "@/components/dashboard/types"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import {
  PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, PROJECT_STATUSES, REASON_NEEDED,
} from "@/components/sales/projects/project-shared"
import { ModuleSelect } from "@/components/sales/projects/project-task-forms"
import { salesKeys } from "@/lib/api/sales/keys"
import { dayOfMoment, dayText } from "@/lib/day"
import { daysBetween } from "@/lib/project-plan"
import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

/**
 * The Project's own status, and the milestones that make it progress
 * (spec §1.7). A status with a reason behind it asks for one first, and
 * Completing warns about the milestones still open rather than refusing.
 */
export function ProjectStatusTab({ project, onSaved, renderTasks }: { renderTasks?: (id: string) => React.ReactNode;  project: ProjectSummary; onSaved: (p: ProjectSummary) => void }) {
  // A Sales Admin can switch editing a Project and its Milestones off for Sales
  // Users. The Project's own Status has no switch. For looks only: the server
  // refuses it either way.
  const { can } = useSalesPermissions()
  const mayEditMilestones = project.canManage && can("project.edit")
  const { accessToken } = useSession()
  const [chosen, setChosen] = useState<ProjectStatus>(project.status)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [milestoneError, setMilestoneError] = useState<string | null>(null)
  const [newTitle, setNewTitle] = useState("")
  const [newDueOn, setNewDueOn] = useState("")
  const [removing, setRemoving] = useState<string | null>(null)
  const [editing, setEditing] = useState<ProjectSummary["milestones"][number] | null>(null)

  const open = project.milestones.filter((m) => m.doneAt === null).length
  const needsReason = REASON_NEEDED[chosen]
  const health: { label: string; tone: Tone } | null =
    project.health === "ON_TRACK"
      ? { label: "On track", tone: "green" }
      : project.health === "AT_RISK"
        ? { label: "At risk", tone: "yellow" }
        : project.health === "LATE"
          ? { label: "Late", tone: "red" }
          : null

  const saveStatus = useMutation({
    mutationFn: () => changeProjectStatus(accessToken!, project.id, { status: chosen, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: (p) => { setError(null); setReason(""); setConfirming(false); onSaved(p) },
    onError: (err) => { setConfirming(false); setError(toMessage(err)) },
  })

  const add = useMutation({
    mutationFn: () => addMilestone(accessToken!, project.id, { title: newTitle.trim(), dueOn: newDueOn || null }),
    onSuccess: (p) => { setMilestoneError(null); setNewTitle(""); setNewDueOn(""); onSaved(p) },
    onError: (err) => setMilestoneError(toMessage(err)),
  })

  const toggle = useMutation({
    mutationFn: ({ id, done }: { id: string; done: boolean }) => updateMilestone(accessToken!, id, { done }),
    onSuccess: (p) => { setMilestoneError(null); onSaved(p) },
    onError: (err) => setMilestoneError(toMessage(err)),
  })

  const moduleName = (id: string | null) => {
    const line = project.lines.find((l) => l.id === id)
    return line ? ` · Module: ${line.product}` : ""
  }

  const remove = useMutation({
    mutationFn: (id: string) => removeMilestone(accessToken!, id),
    onSuccess: (p) => { setRemoving(null); setMilestoneError(null); onSaved(p) },
    onError: (err) => { setRemoving(null); setMilestoneError(toMessage(err)) },
  })

  const submitStatus = () => {
    // Completing with milestones still open is allowed, but never silently.
    if (chosen === "COMPLETED" && open > 0) setConfirming(true)
    else saveStatus.mutate()
  }

  return (
    <div className="grid gap-4">
      {!renderTasks && <>
      {/* How it is going (spec §2.3), above the status, because it is the
          thing a Project Manager opens this tab to find out. */}
      <Panel>
        <PanelHeading title="How it is going" />
        <div className="flex flex-wrap items-center gap-2">
          {health ? <Tag label={health.label} tone={health.tone} /> : null}
          {project.healthReason ? <span className="text-body-sm font-semibold">{project.healthReason}</span> : null}
          <span className={project.progress ? "text-body-sm" : "text-body-sm text-ink-muted"}>
            {project.progress
              ? `${project.progress.done} of ${project.progress.total} tasks done (${project.progress.percent}%)`
              : "No tasks yet"}
          </span>
        </div>

        {project.people.length > 0 ? (
          <div className="mt-3 overflow-x-auto contain-inline-size">
            <table className="w-full min-w-[22rem] border-collapse text-left">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-1.5 pr-3 text-caption font-semibold text-ink-muted">Person</th>
                  <th className="py-1.5 pr-3 text-caption font-semibold text-ink-muted">Open tasks</th>
                  <th className="py-1.5 pr-3 text-caption font-semibold text-ink-muted">Late tasks</th>
                </tr>
              </thead>
              <tbody>
                {project.people.map((person) => (
                  <tr key={person.employeeId} className="border-b border-surface-sunken last:border-b-0">
                    <td className="py-1.5 pr-3 text-body-sm">{person.fullName}</td>
                    <td className="py-1.5 pr-3 text-body-sm">{person.open}</td>
                    <td className={`py-1.5 pr-3 text-body-sm ${person.late > 0 ? "text-danger" : ""}`}>
                      {person.late}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}

        <p className={`mt-3 text-caption ${TONE.muted}`}>
          At risk means a task is due in the next 3 days. Late means a task date or our target date has passed.
        </p>
      </Panel>

      <Panel>
        <PanelHeading title="Status" />
        {error ? <PanelAlert>{error}</PanelAlert> : null}

        <div className="flex flex-wrap items-center gap-2">
          <Tag label={PROJECT_STATUS_LABEL[project.status]} tone={PROJECT_STATUS_TONE[project.status]} />
          {project.statusReason ? <span className="text-caption text-ink-muted">{project.statusReason}</span> : null}
          {project.completedAt ? (
            <span className={`text-caption ${TONE.muted}`}>
              Completed on {dayOfMoment(project.completedAt)}
            </span>
          ) : null}
        </div>

        {project.canManage ? (
          <div className="mt-3 grid gap-2 sm:max-w-md">
            <Field label="Status" htmlFor="prj-status">
              <select
                id="prj-status"
                value={chosen}
                onChange={(e) => { setChosen(e.target.value as ProjectStatus); setError(null) }}
                className="h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                {PROJECT_STATUSES.map((s) => (
                  <option key={s} value={s}>{PROJECT_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </Field>
            {needsReason ? (
              <Field label="Reason" htmlFor="prj-reason" help={needsReason}>
                <Input id="prj-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            ) : null}
            <div>
              <Button
                type="button"
                disabled={(!!needsReason && !reason.trim()) || saveStatus.isPending}
                onClick={submitStatus}
                className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
              >
                {saveStatus.isPending ? "Saving…" : "Save status"}
              </Button>
            </div>
          </div>
        ) : null}
      </Panel>

      </>}
      {(renderTasks || project.opportunity.track !== "SOFTWARE_DEVELOPMENT") && <Panel>
        <PanelHeading title="Milestones" />
        {milestoneError ? <PanelAlert>{milestoneError}</PanelAlert> : null}

        {project.milestones.length === 0 ? (
          <p className={`text-caption ${TONE.muted}`}>No milestones yet. Add the main steps of the work, with a target date.</p>
        ) : (
          <ol className="divide-y divide-line">
            {project.milestones.map((m) => (
              <li key={m.id} className="flex flex-wrap items-center gap-2 py-2.5">
                {mayEditMilestones ? (
                  <Checkbox
                    aria-label={`${m.title} reached`}
                    checked={m.doneAt !== null}
                    disabled={toggle.isPending}
                    onCheckedChange={(v) => toggle.mutate({ id: m.id, done: v === true })}
                  />
                ) : null}
                <span className={`min-w-0 basis-4/5 text-body-sm [overflow-wrap:anywhere] sm:basis-auto ${m.doneAt ? TONE.muted : "font-semibold"}`}>{m.title}</span>
                <span className={`text-caption ${TONE.muted}`}>{dayText(m.dueOn, "No date")}{moduleName(m.moduleId)}</span>
                {mayEditMilestones ? (
                  <span className="ml-auto flex items-center gap-1">
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => { setMilestoneError(null); setEditing(m) }}
                      className="h-auto p-0 text-caption font-bold text-ink-muted"
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="link"
                      onClick={() => setRemoving(m.id)}
                      className="h-auto p-0 text-caption font-bold text-danger"
                    >
                      Remove
                    </Button>
                  </span>
                ) : null}
                {renderTasks && <div className="w-full min-w-0 border-l-2 border-line pl-3">{renderTasks(m.id)}</div>}
              </li>
            ))}
          </ol>
        )}

        {mayEditMilestones ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto] sm:items-end">
            <Field label="Milestone" htmlFor="ms-title">
              <Input id="ms-title" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Delivery" />
            </Field>
            <Field label="Target date" htmlFor="ms-due">
              <Input id="ms-due" type="date" value={newDueOn} onChange={(e) => setNewDueOn(e.target.value)} />
            </Field>
            <Button
              type="button"
              variant="outline"
              disabled={!newTitle.trim() || add.isPending}
              onClick={() => add.mutate()}
              className="h-9 text-caption font-bold"
            >
              <RiAddLine className="size-4" aria-hidden /> Add milestone
            </Button>
          </div>
        ) : null}
      </Panel>}

      {project.opportunity.track !== "SOFTWARE_DEVELOPMENT" && <Panel>
        <PanelHeading title="Activity" />
        <ProjectActivityPanel projectId={project.id} />
      </Panel>}

      <ConfirmDialog
        open={confirming}
        title="Complete this Project?"
        body={
          [
            open > 0 ? `${open} milestone${open === 1 ? " is" : "s are"} not ticked` : "",
            project.openTaskCount > 0
              ? `${project.openTaskCount} task${project.openTaskCount === 1 ? " is" : "s are"} still open`
              : "",
          ]
            .filter(Boolean)
            .join(" and ") + "."
        }
        confirmLabel="Complete"
        pending={saveStatus.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() => saveStatus.mutate()}
      />

      <ConfirmDeleteDialog
        open={removing !== null}
        what="this milestone"
        pending={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      />

      {editing ? (
        <EditMilestone
          key={editing.id}
          project={project}
          milestone={editing}
          onClose={() => setEditing(null)}
          onSaved={(p) => { setEditing(null); onSaved(p) }}
        />
      ) : null}
    </div>
  )
}

/** A dialog, because a form under the list opens out of sight and Edit looks broken. */
function EditMilestone({
  project, milestone, onClose, onSaved,
}: {
  project: ProjectSummary
  milestone: ProjectSummary["milestones"][number]
  onClose: () => void
  onSaved: (p: ProjectSummary) => void
}) {
  const { accessToken } = useSession()
  const start = { title: milestone.title, dueOn: milestone.dueOn?.slice(0, 10) ?? "", moduleId: milestone.moduleId ?? "" }
  const [draft, setDraft] = useState(start)
  const [moveTasks, setMoveTasks] = useState(false)
  const tasks = useQuery({
    queryKey: salesKeys.projectTasks(project.id),
    queryFn: () => listProjectTasks(accessToken!, project.id),
    enabled: !!accessToken,
  })
  const open = (tasks.data ?? []).filter((t) => t.milestoneId === milestone.id && t.status === "PENDING")
  // Without an old date there is no number of days to move them by.
  const days = start.dueOn && draft.dueOn ? daysBetween(start.dueOn, draft.dueOn) : 0
  const canMove = days !== 0 && open.length > 0
  const move = canMove && moveTasks
  const left = draft.dueOn && !move ? open.filter((t) => t.dueOn > draft.dueOn).length : 0
  const taskWord = (n: number) => `${n} open ${n === 1 ? "task" : "tasks"}`

  const save = useMutation({
    mutationFn: () => updateMilestone(accessToken!, milestone.id, {
      title: draft.title.trim(),
      dueOn: draft.dueOn || null,
      ...(draft.moduleId !== start.moduleId ? { moduleId: draft.moduleId || null } : {}),
      ...(move ? { moveTasks: true } : {}),
    }),
    onSuccess: onSaved,
  })

  return (
    <AppDialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      title="Edit milestone"
      footer={
        <DialogActions pending={save.isPending} disabled={!draft.title.trim()} submitLabel="Save milestone" onCancel={onClose} onSubmit={() => save.mutate()} />
      }
    >
      <div className="grid gap-3">
        <Field label="Milestone" htmlFor="ms-edit-title">
          <Input id="ms-edit-title" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        </Field>
        <Field label="Target date" htmlFor="ms-edit-due">
          <Input id="ms-edit-due" type="date" value={draft.dueOn} onChange={(e) => setDraft({ ...draft, dueOn: e.target.value })} />
        </Field>
        {canMove ? (
          <label className="flex items-start gap-2 rounded-md border border-line bg-surface-subtle px-3 py-2 text-body-sm">
            <Checkbox checked={moveTasks} onCheckedChange={(v) => setMoveTasks(v === true)} />
            <span>
              Also move its {taskWord(open.length)} {Math.abs(days)} {Math.abs(days) === 1 ? "day" : "days"} {days > 0 ? "later" : "earlier"}
            </span>
          </label>
        ) : null}
        {left > 0 ? (
          <p role="status" className="text-caption font-semibold text-warning">
            {taskWord(left)} {left === 1 ? "is" : "are"} due after this date.
          </p>
        ) : null}
        {project.opportunity.track === "SOFTWARE_DEVELOPMENT" && project.lines.length > 0 ? (
          <Field label="Module" htmlFor="ms-edit-module" hint="Optional. The tasks in this milestone then count for the module.">
            <ModuleSelect project={project} id="ms-edit-module" value={draft.moduleId} onChange={(moduleId) => setDraft({ ...draft, moduleId })} />
          </Field>
        ) : null}
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
