"use client"

import { useRef, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { RiCloseLine } from "@remixicon/react"

import {
  addProjectTask, addProjectTasks, readTaskFile, updateProjectTask, type NewProjectTask, type UpdateProjectTaskBody,
} from "@/lib/api/sales/projects"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectSummary, SalesTaskSummary } from "@/lib/api/types"
import { afterMilestoneText, readDay, readTaskLines } from "@/lib/project-plan"
import { AppDialog } from "@/components/ds/app-dialog"
import { DialogActions, Field, FormError, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { taskPeople } from "@/components/sales/shared/task-choices"
import { Button } from "@/components/ui/button"
import { FileUpload } from "@/components/ui/file-upload"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"

const SELECT = "h-9 w-full min-w-0 rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"
const PRIMARY = "h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
/** The server takes this many in one save. */
const MOST_TASKS = 100

/** What the form fields share. An empty string is "nothing chosen". */
interface Draft { title: string; dueOn: string; who: string; milestoneId: string; moduleId: string }

const peopleFor = (project: ProjectSummary) =>
  taskPeople(
    { employeeId: project.manager.employeeId, fullName: project.manager.fullName },
    project.team.map((m) => ({ employeeId: m.employeeId, fullName: m.fullName })),
  )
const modulesOf = (project: ProjectSummary) => (project.opportunity.track === "SOFTWARE_DEVELOPMENT" ? project.lines : [])
const lateText = (project: ProjectSummary, d: Pick<Draft, "dueOn" | "milestoneId">) =>
  afterMilestoneText(d.dueOn, project.milestones.find((m) => m.id === d.milestoneId))

/** A team member takes work for themselves: no name is sent, and the server reads who is asking. */
const bodyOf = (project: ProjectSummary, d: Draft): NewProjectTask => ({
  title: d.title.trim(),
  dueOn: d.dueOn,
  ...(d.milestoneId ? { milestoneId: d.milestoneId } : {}),
  ...(d.moduleId ? { moduleId: d.moduleId } : {}),
  ...(project.canManage ? { assigneeEmployeeId: d.who } : {}),
})

type Part = { project: ProjectSummary; id?: string; value: string; onChange: (value: string) => void; label?: string }

function WhoSelect({ project, id, value, onChange, label }: Part) {
  return (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
      {value ? null : <option value="">Choose a person</option>}
      {peopleFor(project).map((p) => <option key={p.employeeId} value={p.employeeId}>{p.fullName}</option>)}
    </select>
  )
}

function MilestoneSelect({ project, id, value, onChange, label }: Part) {
  return (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
      <option value="">No milestone</option>
      {project.milestones.map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
    </select>
  )
}

export function ModuleSelect({ project, id, value, onChange, label }: Part) {
  return (
    <select id={id} aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={SELECT}>
      <option value="">No module</option>
      {modulesOf(project).map((l) => <option key={l.id} value={l.id}>{l.product}</option>)}
    </select>
  )
}

const Warning = ({ children }: { children: React.ReactNode }) => (
  <p role="status" className="text-caption font-semibold text-warning">{children}</p>
)

/**
 * Adds one task after another. It stays open, and it keeps the person, the
 * date and the module, so a list of similar tasks is quick to type.
 */
export function AddTaskForm({
  project, milestoneId, onAdded, onClose,
}: {
  project: ProjectSummary
  /** Set inside a milestone. Left out, the person picks one. */
  milestoneId?: string
  onAdded: () => Promise<void>
  onClose: () => void
}) {
  const { accessToken } = useSession()
  const titleRef = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState<Draft>({
    title: "", dueOn: "", who: project.manager.employeeId, milestoneId: milestoneId ?? "", moduleId: "",
  })
  const [added, setAdded] = useState<string | null>(null)
  const set = (next: Partial<Draft>) => { setDraft((d) => ({ ...d, ...next })) }
  const id = (field: string) => `pt-${milestoneId ?? "any"}-${field}`

  const add = useMutation({
    mutationFn: () => addProjectTask(accessToken!, project.id, bodyOf(project, draft)),
    onSuccess: async (task) => {
      setAdded(task.title)
      set({ title: "" })
      titleRef.current?.focus()
      await onAdded()
    },
  })
  const late = lateText(project, draft)

  return (
    <form
      className="mt-3 grid items-start gap-3 rounded-md border border-line bg-surface-subtle p-3 sm:grid-cols-2 lg:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (!add.isPending && draft.title.trim().length >= 2 && draft.dueOn) add.mutate()
      }}
    >
      <div className="sm:col-span-2 lg:col-span-3">
        <Field label="What" htmlFor={id("title")}>
          <Input ref={titleRef} id={id("title")} autoFocus maxLength={180} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
      </div>
      <Field label="Due date" htmlFor={id("due")}>
        <Input id={id("due")} type="date" value={draft.dueOn} onChange={(e) => set({ dueOn: e.target.value })} />
      </Field>
      {project.canManage ? (
        <Field label="Who" htmlFor={id("who")} hint="Add people under Team on the Overview tab.">
          <WhoSelect project={project} id={id("who")} value={draft.who} onChange={(who) => set({ who })} />
        </Field>
      ) : (
        <Field label="Who" hint="You take your own work."><p className={`text-body-sm ${TONE.muted}`}>You</p></Field>
      )}
      {!milestoneId && project.milestones.length > 0 ? (
        <Field label="Milestone" htmlFor={id("milestone")}>
          <MilestoneSelect project={project} id={id("milestone")} value={draft.milestoneId} onChange={(v) => set({ milestoneId: v })} />
        </Field>
      ) : null}
      {modulesOf(project).length > 0 ? (
        <Field label="Module" htmlFor={id("module")} hint="Optional.">
          <ModuleSelect project={project} id={id("module")} value={draft.moduleId} onChange={(moduleId) => set({ moduleId })} />
        </Field>
      ) : null}
      <div className="grid gap-2 sm:col-span-2 lg:col-span-3">
        {late ? <Warning>{late}. You can still add it.</Warning> : null}
        {add.isError ? <FormError>{toMessage(add.error)}</FormError> : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={add.isPending || draft.title.trim().length < 2 || !draft.dueOn} className={PRIMARY}>
            {add.isPending ? "Saving…" : "Add task"}
          </Button>
          <Button type="button" variant="outline" onClick={onClose} className="h-8 text-caption font-bold">Close</Button>
          {added && !add.isError ? <span role="status" className="min-w-0 text-caption text-ink-muted [overflow-wrap:anywhere]">Added: {added}</span> : null}
        </div>
      </div>
    </form>
  )
}

/** Changes an open task. Only what changed is sent, so Activity names the change and not the form. */
export function EditTaskDialog({
  project, task, onClose, onSaved,
}: {
  project: ProjectSummary
  task: SalesTaskSummary
  onClose: () => void
  onSaved: () => Promise<void>
}) {
  const { accessToken } = useSession()
  const start: Draft = {
    title: task.title, dueOn: task.dueOn, who: task.assignedToEmployeeId, milestoneId: task.milestoneId ?? "", moduleId: task.moduleId ?? "",
  }
  const [draft, setDraft] = useState(start)
  const set = (next: Partial<Draft>) => setDraft((d) => ({ ...d, ...next }))
  const changes: UpdateProjectTaskBody = {
    ...(draft.title.trim() !== start.title ? { title: draft.title.trim() } : {}),
    ...(draft.dueOn !== start.dueOn ? { dueOn: draft.dueOn } : {}),
    ...(draft.who !== start.who ? { assigneeEmployeeId: draft.who } : {}),
    ...(draft.milestoneId !== start.milestoneId ? { milestoneId: draft.milestoneId || null } : {}),
    ...(draft.moduleId !== start.moduleId ? { moduleId: draft.moduleId || null } : {}),
  }
  const save = useMutation({
    mutationFn: () => updateProjectTask(accessToken!, task.id, changes),
    onSuccess: async () => { onClose(); await onSaved() },
  })
  const late = lateText(project, draft)
  // Somebody taken off the team can still hold a task, so their name must not vanish from the box.
  const known = peopleFor(project).some((p) => p.employeeId === draft.who)

  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Edit task"
      footer={
        <DialogActions
          pending={save.isPending}
          disabled={draft.title.trim().length < 2 || !draft.dueOn || Object.keys(changes).length === 0}
          submitLabel="Save task"
          onCancel={onClose}
          onSubmit={() => save.mutate()}
        />
      }
    >
      <div className="grid gap-3">
        <Field label="What" htmlFor="pt-edit-title">
          <Input id="pt-edit-title" maxLength={180} value={draft.title} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="Due date" htmlFor="pt-edit-due">
          <Input id="pt-edit-due" type="date" value={draft.dueOn} onChange={(e) => set({ dueOn: e.target.value })} />
        </Field>
        {project.canManage ? (
          <>
            <Field label="Who" htmlFor="pt-edit-who" hint={known ? undefined : `${task.assignedToName} is not on the team now. Choose another person, or leave it.`}>
              {known ? <WhoSelect project={project} id="pt-edit-who" value={draft.who} onChange={(who) => set({ who })} /> : (
                <select id="pt-edit-who" value={draft.who} onChange={(e) => set({ who: e.target.value })} className={SELECT}>
                  <option value={draft.who}>{task.assignedToName}</option>
                  {peopleFor(project).map((p) => <option key={p.employeeId} value={p.employeeId}>{p.fullName}</option>)}
                </select>
              )}
            </Field>
            {project.milestones.length > 0 ? (
              <Field label="Milestone" htmlFor="pt-edit-milestone">
                <MilestoneSelect project={project} id="pt-edit-milestone" value={draft.milestoneId} onChange={(v) => set({ milestoneId: v })} />
              </Field>
            ) : null}
            {modulesOf(project).length > 0 ? (
              <Field label="Module" htmlFor="pt-edit-module">
                <ModuleSelect project={project} id="pt-edit-module" value={draft.moduleId} onChange={(moduleId) => set({ moduleId })} />
              </Field>
            ) : null}
          </>
        ) : null}
        {late ? <Warning>{late}. You can still save it.</Warning> : null}
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}

interface Row extends Draft { key: number; problems: string[] }
const missingIn = (project: ProjectSummary, row: Row): string | null =>
  row.title.trim().length < 2 ? "Write what needs to be done."
    : !row.dueOn ? "Choose a date."
      : project.canManage && !row.who ? "Choose a person."
        : null

/**
 * Many tasks from a pasted list or a file. The person sees and fixes every row
 * before anything is saved, and the save adds all of them or none.
 */
export function AddManyTasksDialog({
  project, onClose, onAdded,
}: {
  project: ProjectSummary
  onClose: () => void
  onAdded: () => Promise<void>
}) {
  const { accessToken } = useSession()
  const [text, setText] = useState("")
  const [same, setSame] = useState({ dueOn: "", who: project.manager.employeeId, milestoneId: "", moduleId: "" })
  const [rows, setRows] = useState<Row[] | null>(null)
  const set = (next: Partial<typeof same>) => setSame((s) => ({ ...s, ...next }))

  const save = useMutation({
    mutationFn: () => addProjectTasks(accessToken!, project.id, rows!.map((r) => bodyOf(project, r))),
    onSuccess: async () => { onClose(); await onAdded() },
  })

  const checkText = () => {
    const people = new Map(peopleFor(project).map((p) => [p.fullName.trim().toLowerCase(), p.employeeId]))
    save.reset()
    setRows(readTaskLines(text).map(({ title, day, person }, key) => {
      const problems: string[] = []
      const dueOn = day ? readDay(day) : same.dueOn
      if (dueOn === null) problems.push(`"${day}" is not a date. Write it like 25/12/2026.`)
      const who = person && project.canManage ? people.get(person.toLowerCase()) : same.who
      if (who === undefined) problems.push(`${person} is not on this project's team.`)
      return { ...same, key, title: title.slice(0, 180), dueOn: dueOn ?? "", who: who ?? "", problems }
    }))
  }
  const checkFile = async (file: File) => {
    const read = await readTaskFile(accessToken!, project.id, file)
    save.reset()
    setRows(read.rows.map((r) => {
      // A value that was in the file but could not be matched stays empty, so it is not quietly replaced.
      const filled = (value: string | null, usual: string) => value ?? (r.problems.length > 0 ? "" : usual)
      return {
        key: r.rowNumber, title: r.title, problems: r.problems,
        dueOn: filled(r.dueOn, same.dueOn), who: filled(r.assigneeEmployeeId, same.who),
        milestoneId: filled(r.milestoneId, same.milestoneId), moduleId: filled(r.moduleId, same.moduleId),
      }
    }))
  }
  const change = (key: number, next: Partial<Draft>) =>
    setRows((all) => all!.map((r) => (r.key === key ? { ...r, ...next, problems: [] } : r)))

  const wrong = rows?.filter((r) => missingIn(project, r) !== null).length ?? 0
  const count = rows?.length ?? 0
  const lines = readTaskLines(text).length

  return (
    <AppDialog
      open
      size="xl"
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Add many tasks"
      description={rows ? "Check each task, then add them. If one is wrong, none are added." : "Paste a list, or choose an Excel or CSV file. You check it before anything is saved."}
      footer={rows ? (
        <>
          <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setRows(null)} className="h-auto py-2 text-caption font-bold">Back</Button>
          <Button type="button" disabled={save.isPending || count === 0 || wrong > 0 || count > MOST_TASKS} onClick={() => save.mutate()} className={`${PRIMARY} h-auto py-2`}>
            {save.isPending ? "Saving…" : `Add ${count} ${count === 1 ? "task" : "tasks"}`}
          </Button>
        </>
      ) : (
        <DialogActions pending={false} disabled={lines === 0} submitLabel="Check the list" onCancel={onClose} onSubmit={checkText} />
      )}
    >
      {rows ? (
        <div className="grid gap-3">
          {save.isError ? <PanelAlert>{toMessage(save.error)}</PanelAlert> : null}
          {count > MOST_TASKS ? <PanelAlert>You can add {MOST_TASKS} tasks at one time. Take {count - MOST_TASKS} off the list.</PanelAlert> : null}
          {wrong > 0 ? <Warning>{wrong} {wrong === 1 ? "task needs" : "tasks need"} a fix. Look for the red text.</Warning> : null}
          {count === 0 ? <p className={`text-body-sm ${TONE.muted}`}>The list is empty. Go back and add some tasks.</p> : null}
          <ul className="grid gap-2">
            {rows.map((row, i) => {
              const missing = missingIn(project, row)
              const late = lateText(project, row)
              const n = i + 1
              return (
                <li key={row.key} className="grid gap-2 rounded-md border border-line p-2.5">
                  <div className="flex items-center gap-2">
                    <span className={`w-6 shrink-0 text-caption tabular-nums ${TONE.muted}`}>{n}</span>
                    <Input aria-label={`Task ${n}`} maxLength={180} value={row.title} onChange={(e) => change(row.key, { title: e.target.value })} />
                    <Button type="button" variant="ghost" aria-label={`Take task ${n} off the list`} className="size-8 shrink-0 p-0" onClick={() => setRows(rows.filter((r) => r.key !== row.key))}>
                      <RiCloseLine className="size-4" aria-hidden />
                    </Button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 sm:pl-8 lg:grid-cols-4">
                    <Input type="date" aria-label={`Due date of task ${n}`} value={row.dueOn} onChange={(e) => change(row.key, { dueOn: e.target.value })} />
                    {project.canManage ? <WhoSelect project={project} label={`Who does task ${n}`} value={row.who} onChange={(who) => change(row.key, { who })} /> : null}
                    {project.milestones.length > 0 ? <MilestoneSelect project={project} label={`Milestone of task ${n}`} value={row.milestoneId} onChange={(v) => change(row.key, { milestoneId: v })} /> : null}
                    {modulesOf(project).length > 0 ? <ModuleSelect project={project} label={`Module of task ${n}`} value={row.moduleId} onChange={(v) => change(row.key, { moduleId: v })} /> : null}
                  </div>
                  {[...row.problems, ...(missing && row.problems.length === 0 ? [missing] : [])].map((p) => (
                    <p key={p} className="text-caption font-semibold text-danger sm:pl-8">{p}</p>
                  ))}
                  {late ? <div className="sm:pl-8"><Warning>{late}</Warning></div> : null}
                </li>
              )
            })}
          </ul>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Due date for all" htmlFor="many-due" hint="You can change it for each task later.">
              <Input id="many-due" type="date" value={same.dueOn} onChange={(e) => set({ dueOn: e.target.value })} />
            </Field>
            {project.canManage ? (
              <Field label="Who" htmlFor="many-who"><WhoSelect project={project} id="many-who" value={same.who} onChange={(who) => set({ who })} /></Field>
            ) : null}
            {project.milestones.length > 0 ? (
              <Field label="Milestone" htmlFor="many-milestone"><MilestoneSelect project={project} id="many-milestone" value={same.milestoneId} onChange={(v) => set({ milestoneId: v })} /></Field>
            ) : null}
            {modulesOf(project).length > 0 ? (
              <Field label="Module" htmlFor="many-module"><ModuleSelect project={project} id="many-module" value={same.moduleId} onChange={(v) => set({ moduleId: v })} /></Field>
            ) : null}
          </div>
          <Field
            label="Tasks, one on each line"
            htmlFor="many-text"
            hint={lines > 0 ? `${lines} ${lines === 1 ? "task" : "tasks"} on the list.` : "You can also copy three columns from Excel: task, due date, person."}
          >
            <Textarea id="many-text" className="min-h-40" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Draw the login page\nBuild the login page\nTest the login page"} />
          </Field>
          <div className="grid gap-1.5 border-t border-line pt-3">
            <div className="text-caption font-bold text-ink-body">Or use a file</div>
            <p className={`text-caption ${TONE.muted}`}>
              The first row needs a heading named Task. You can also use Due date, Person, Milestone and Module.
            </p>
            <FileUpload accept={["xlsx", "csv"]} maxBytes={5 * 1024 * 1024} label="Choose an Excel or CSV file" onSelect={checkFile} />
          </div>
        </div>
      )}
    </AppDialog>
  )
}

/** A cancel always says why, so a month later the work is not simply gone. */
export function CancelTaskDialog({
  pending, error, onCancel, onConfirm,
}: {
  pending: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (reason: string) => void
}) {
  const [reason, setReason] = useState("")
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onCancel() }}
      title="Cancel this task"
      description="The task is kept as cancelled, with the reason. To take away a task added by mistake, use Delete."
      footer={
        <>
          <Button type="button" variant="outline" onClick={onCancel} className="h-auto py-2 text-caption font-bold">Keep it</Button>
          <Button type="button" disabled={pending || reason.trim().length < 2} onClick={() => onConfirm(reason.trim())} className={`${PRIMARY} h-auto py-2`}>
            {pending ? "Cancelling…" : "Cancel the task"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label="Why" htmlFor="cancel-reason" help="A sentence is enough. It is kept in the Project's history.">
          <Input id="cancel-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {error ? <FormError>{error}</FormError> : null}
      </div>
    </AppDialog>
  )
}
