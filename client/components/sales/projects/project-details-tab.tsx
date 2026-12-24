"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { updateProject } from "@/lib/api/sales/projects"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type { ProjectSummary } from "@/lib/api/types"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { dayText } from "@/lib/day"
import { TeamButton, useAccountPeople } from "@/components/sales/projects/project-team"
import { taka } from "@/components/sales/shared/sales-shared"
import { PRIORITY_LABEL } from "@/components/sales/projects/project-shared"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const PRIORITIES = ["LOW", "NORMAL", "HIGH"] as const

interface Draft {
  name: string
  managerEmployeeId: string
  startOn: string
  dueOn: string
  nextRenewalOn: string
  priority: (typeof PRIORITIES)[number]
  budget: string
}

function draftOf(p: ProjectSummary): Draft {
  return {
    name: p.name,
    managerEmployeeId: p.manager.employeeId,
    startOn: p.startOn ?? "",
    dueOn: p.dueOn ?? "",
    nextRenewalOn: p.nextRenewalOn ?? "",
    priority: p.priority,
    budget: p.budget ?? "",
  }
}

/**
 * The Project's own details and money (spec §1.7). Read-only unless the viewer
 * can manage the Project, and only the fields that actually changed are sent,
 * so History records the change rather than the form.
 */
export function ProjectDetailsTab({ project, onSaved }: { project: ProjectSummary; onSaved: (p: ProjectSummary) => void }) {
  const { accessToken } = useSession()
  // A Sales Admin can switch editing a Project off for Sales Users. For looks
  // only: the server refuses it either way.
  const { can } = useSalesPermissions()
  const mayEdit = project.canManage && can("project.edit")
  const [draft, setDraft] = useState<Draft>(() => draftOf(project))
  const [error, setError] = useState<string | null>(null)

  // The Project Manager can only be somebody on the account: the account's
  // Owner plus its collaborators, exactly the pool the Team is drawn from.
  const { people } = useAccountPeople(project.salesAccount.id)

  const save = useMutation({
    mutationFn: () => {
      const body: Record<string, unknown> = {}
      const start = draftOf(project)
      if (draft.name.trim() !== start.name) body.name = draft.name.trim()
      if (draft.managerEmployeeId !== start.managerEmployeeId) body.managerEmployeeId = draft.managerEmployeeId
      if (draft.startOn !== start.startOn) body.startOn = draft.startOn || null
      if (draft.dueOn !== start.dueOn) body.dueOn = draft.dueOn || null
      if (draft.nextRenewalOn !== start.nextRenewalOn) body.nextRenewalOn = draft.nextRenewalOn || null
      if (draft.priority !== start.priority) body.priority = draft.priority
      const budget = draft.budget.trim()
      if (budget !== start.budget) body.budget = budget === "" ? null : budget
      return updateProject(accessToken!, project.id, body as never)
    },
    onSuccess: (p) => { setError(null); onSaved(p) },
    onError: (err) => setError(toMessage(err)),
  })

  const changed = draft.name.trim() !== project.name
    || draft.managerEmployeeId !== project.manager.employeeId
    || draft.startOn !== (project.startOn ?? "")
    || draft.dueOn !== (project.dueOn ?? "")
    || draft.nextRenewalOn !== (project.nextRenewalOn ?? "")
    || draft.priority !== project.priority
    || draft.budget.trim() !== (project.budget ?? "")

  return (
    <div className="grid gap-4">
      <Panel>
        <PanelHeading title="Plan" />
        {error ? <PanelAlert>{error}</PanelAlert> : null}

        {mayEdit ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name" htmlFor="prj-name">
              <Input id="prj-name" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </Field>
            <Field label="Project Manager" htmlFor="prj-manager" help="The account's Owner or a collaborator.">
              <select
                id="prj-manager"
                value={draft.managerEmployeeId}
                onChange={(e) => setDraft({ ...draft, managerEmployeeId: e.target.value })}
                className="h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                {people.map((p) => (
                  <option key={p.id} value={p.id}>{p.fullName}</option>
                ))}
              </select>
            </Field>
            <Field label="Start date" htmlFor="prj-start">
              <Input id="prj-start" type="date" value={draft.startOn} onChange={(e) => setDraft({ ...draft, startOn: e.target.value })} />
            </Field>
            <Field label="Our target date" htmlFor="prj-due" help="Our own plan. The date promised to the client is on the Overview.">
              <Input id="prj-due" type="date" value={draft.dueOn} onChange={(e) => setDraft({ ...draft, dueOn: e.target.value })} />
            </Field>
            <Field label="Next renewal" htmlFor="prj-renewal" hint="Optional." help="Only for projects that are subscription only.">
              <Input id="prj-renewal" type="date" value={draft.nextRenewalOn} onChange={(e) => setDraft({ ...draft, nextRenewalOn: e.target.value })} />
            </Field>
            <Field label="Priority" htmlFor="prj-priority">
              <select
                id="prj-priority"
                value={draft.priority}
                onChange={(e) => setDraft({ ...draft, priority: e.target.value as Draft["priority"] })}
                className="h-9 w-full rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"
              >
                {PRIORITIES.map((p) => (
                  <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>
                ))}
              </select>
            </Field>
            <Field label="Budget" htmlFor="prj-budget" help="Leave it empty for no budget. It is never read as zero.">
              <Input id="prj-budget" value={draft.budget} onChange={(e) => setDraft({ ...draft, budget: e.target.value })} placeholder="No budget" />
            </Field>
            <div className="sm:col-span-2">
              <Button
                type="button"
                disabled={!changed || save.isPending}
                onClick={() => save.mutate()}
                className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
              >
                {save.isPending ? "Saving…" : "Save"}
              </Button>
            </div>
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-body-sm sm:grid-cols-3">
            <div><dt className={TONE.muted}>Name</dt><dd>{project.name}</dd></div>
            <div><dt className={TONE.muted}>Project Manager</dt><dd>{project.manager.fullName}</dd></div>
            <div><dt className={TONE.muted}>Start date</dt><dd>{dayText(project.startOn)}</dd></div>
            <div><dt className={TONE.muted}>Our target date</dt><dd>{dayText(project.dueOn)}</dd></div>
            <div><dt className={TONE.muted}>Next renewal</dt><dd>{dayText(project.nextRenewalOn)}</dd></div>
            <div><dt className={TONE.muted}>Priority</dt><dd>{PRIORITY_LABEL[project.priority]}</dd></div>
          </dl>
        )}

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1.5 text-body-sm sm:grid-cols-4">
          <div><dt className={TONE.muted}>Budget</dt><dd>{project.budget ? taka(project.budget) : "No budget"}</dd></div>
          <div><dt className={TONE.muted}>Value</dt><dd>{project.value ? taka(project.value) : "No value yet"}</dd></div>
          <div><dt className={TONE.muted}>Planned cost</dt><dd>{project.plannedCost ? taka(project.plannedCost) : "Not known"}</dd></div>
          {project.canSeeCost ? (
            <div><dt className={TONE.muted}>Spent so far</dt><dd>{project.spentSoFar ? taka(project.spentSoFar) : "Not known"}</dd></div>
          ) : null}
        </dl>
        <p className={`mt-1 text-caption ${TONE.muted}`}>
          Planned cost is each product&apos;s total price minus its margin. It shows &quot;Not known&quot; if a product has no
          price or no margin.
        </p>
      </Panel>

      <Panel>
        <PanelHeading
          title="Project Team"
          action={
            mayEdit ? <TeamButton project={project} onSaved={onSaved} label="Edit team" /> : null
          }
        />
        {project.team.length === 0 ? (
          <p className={`text-caption ${TONE.muted}`}>No one is on the team yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {project.team.map((m) => (
              <li key={m.employeeId} className="flex flex-wrap items-center gap-2 py-2">
                <span className="text-body-sm font-semibold">{m.fullName}</span>
                {!m.onAccount ? (
                  <span className="text-caption font-semibold text-warning">No longer on this account</span>
                ) : null}
                <span className={`text-caption ${TONE.muted}`}>{m.responsibility ?? "No responsibility noted"}</span>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  )
}
