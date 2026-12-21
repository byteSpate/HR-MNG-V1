"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiBookOpenLine, RiDashboardLine, RiFileListLine, RiHistoryLine, RiCustomerServiceLine, RiTaskLine } from "@remixicon/react"
import { Field, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { Button } from "@/components/ui/button"
import { AppDialog } from "@/components/ds/app-dialog"
import { Heading } from "@/components/ds/heading"
import { Input } from "@/components/ui/input"
import { RecordTabs } from "../shared/record-tabs"
import { Panel, PanelHeading } from "../shared/panel"
import { useSalesPermissions } from "../shared/use-sales-permissions"
import { STAGE_LABEL, taka } from "../shared/sales-shared"
import { useSession } from "@/lib/auth/session-context"
import { salesKeys } from "@/lib/api/sales/keys"
import { listDocumentLinks } from "@/lib/api/sales/opportunities"
import { addChange, listChanges, updateChange, updateProject, type NewChange } from "@/lib/api/sales/projects"
import type { ProjectSummary } from "@/lib/api/types"
import { ProjectOverviewTab } from "./project-overview-tab"
import { ProjectActivityPanel } from "./project-activity-panel"
import { ProjectDetailsTab } from "./project-details-tab"
import { ProjectProductsTab } from "./project-products-tab"
import { ProjectTasksTab } from "./project-tasks-tab"
import { ProjectDailyLogTab } from "./project-daily-log-tab"
import { ProjectStatusTab } from "./project-status-tab"
import { applicationTab } from "./application-tabs"

type Props = { project: ProjectSummary; onSaved: (p: ProjectSummary) => void }

export function ApplicationActions({ project, onSaved }: Props) {
  const { can } = useSalesPermissions()
  const [dialog, setDialog] = useState<"Edit" | "Change status" | null>(null)
  if (!project.canManage) return null
  const save = (p: ProjectSummary) => {
    onSaved(p)
    setDialog(null)
  }
  return (
    <div className="ml-auto flex gap-2">
      {can("project.edit") && <Button variant="outline" onClick={() => setDialog("Edit")}>Edit</Button>}
      <Button onClick={() => setDialog("Change status")}>Change status</Button>
      <AppDialog title={dialog} size="lg" open={!!dialog} onOpenChange={(open) => { if (!open) setDialog(null) }}>
          {dialog === "Edit" && <ProjectDetailsTab project={project} onSaved={save} />}
          {dialog === "Change status" && <ProjectStatusTab project={project} onSaved={save} />}
      </AppDialog>
    </div>
  )
}

export function ApplicationTabs({ project, onSaved, initialTab }: Props & { initialTab: string | null }) {
  const overview = (
    <div className="grid gap-4">
      <ProjectOverviewTab project={project} />
      <Panel>
        <PanelHeading title="Activity" />
        <ProjectActivityPanel projectId={project.id} />
      </Panel>
    </div>
  )
  const scope = (
    <div className="grid gap-4">
      <ProjectProductsTab project={project} onSaved={onSaved} />
      <Documents id={project.opportunity.id} />
    </div>
  )
  return <RecordTabs initialTab={applicationTab(initialTab)} tabs={[
    { value: "overview", icon: RiDashboardLine, label: "Overview", content: overview },
    { value: "scope", icon: RiFileListLine, label: "Scope", content: scope },
    { value: "plan", icon: RiTaskLine, label: "Plan", content: <ProjectTasksTab project={project} onSaved={onSaved} /> },
    { value: "changes", icon: RiHistoryLine, label: "Changes", content: <Changes project={project} /> },
    { value: "daily-log", icon: RiBookOpenLine, label: "Daily Log", content: <ProjectDailyLogTab project={project} /> },
    { value: "support", icon: RiCustomerServiceLine, label: "Support", content: <Support key={project.updatedAt} project={project} onSaved={onSaved} /> },
  ]} />
}

function Documents({ id }: { id: string }) {
  const { accessToken } = useSession()
  const docs = useQuery({
    queryKey: salesKeys.opportunityDocuments(id),
    queryFn: () => listDocumentLinks(accessToken!, id),
    enabled: !!accessToken,
  })
  const links = docs.data?.filter((d) => d.kind === "GENERAL" && !d.locked && d.url) ?? []
  return (
    <Panel>
      <PanelHeading title="Documents" />
      {docs.isPending ? <p>Loading documents…</p> : docs.isError ? <PanelAlert>{toMessage(docs.error)}</PanelAlert>
        : !links.length ? <p>No documents yet.</p> : Array.from(new Set(links.map((d) => d.stage))).map((stage) => (
          <section key={stage} className="mt-3 grid gap-1 text-body-sm">
            <Heading level="card">{STAGE_LABEL[stage]}</Heading>
            {links.filter((d) => d.stage === stage).map((d) => (
              <a key={d.id} href={d.url!} rel="noreferrer" target="_blank" className="break-words underline">{d.name}</a>
            ))}
          </section>
        ))}
    </Panel>
  )
}

type Decision = { id: string; decision: "AGREED" | "REFUSED" }

function Changes({ project }: Pick<Props, "project">) {
  const { accessToken } = useSession()
  const { can } = useSalesPermissions()
  const mayEdit = project.canManage && can("project.edit")
  const client = useQueryClient()
  const [adding, setAdding] = useState(false)
  const changes = useQuery({
    queryKey: [...salesKeys.project(project.id), "changes"],
    queryFn: () => listChanges(accessToken!, project.id),
    enabled: !!accessToken,
  })
  const save = useMutation({
    mutationFn: (body: NewChange | Decision) => "id" in body
      ? updateChange(accessToken!, body.id, { decision: body.decision })
      : addChange(accessToken!, project.id, body),
    onSuccess: async (_, body) => {
      if (!("id" in body)) setAdding(false)
      await client.invalidateQueries({ queryKey: salesKeys.project(project.id) })
    },
  })
  const { agreedCost, agreedDays, waiting } = project.changes
  return (
    <Panel>
      <PanelHeading title="Changes" action={mayEdit && !adding ? <Button onClick={() => setAdding(true)}>Add</Button> : undefined} />
      <p className="text-body-sm font-semibold">{waiting} waiting · Agreed cost {agreedCost === null ? "not set" : taka(agreedCost)} · {agreedDays} extra days</p>
      <p className="mt-1 text-caption text-ink-muted">Agreed changes do not change the sale value or the finish date. Change those yourself if needed.</p>
      {save.isError && <PanelAlert>{toMessage(save.error)}</PanelAlert>}
      {adding && mayEdit && (
        <form className="my-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          const read = (key: string) => String(data.get(key) ?? "").trim()
          save.mutate({
            title: read("title"), askedOn: read("askedOn"), detail: read("detail") || null,
            extraCost: read("extraCost") || null, extraDays: read("extraDays") ? Number(read("extraDays")) : null,
          })
        }}>
          <Field label="Title" htmlFor="change-title"><Input required id="change-title" name="title" maxLength={180} /></Field>
          <Field label="Asked on" htmlFor="change-date"><Input required type="date" id="change-date" name="askedOn" /></Field>
          <Field label="Extra cost" htmlFor="change-cost"><Input type="number" min="0" step="0.01" id="change-cost" name="extraCost" /></Field>
          <Field label="Extra days" htmlFor="change-days"><Input type="number" min="0" id="change-days" name="extraDays" /></Field>
          <Field label="Details" htmlFor="change-detail"><Input id="change-detail" name="detail" maxLength={2000} /></Field>
          <div className="flex items-end gap-2">
            <Button type="submit" disabled={save.isPending}>Add change</Button>
            <Button type="button" variant="outline" onClick={() => setAdding(false)}>Cancel</Button>
          </div>
        </form>
      )}
      {changes.isPending ? <p>Loading changes…</p> : changes.isError ? <PanelAlert>{toMessage(changes.error)}</PanelAlert>
        : !changes.data.length ? <p className="mt-4 text-body-sm">No changes yet.</p> : changes.data.map((c) => (
          <article key={c.id} className="mt-4 grid gap-2 border-t border-line pt-3 text-body-sm">
            <div className="flex flex-wrap items-center gap-2">
              <strong>{c.title}</strong>
              <Tag label={{ AGREED: "Agreed", REFUSED: "Refused", WAITING: "Waiting" }[c.decision]} tone={c.decision === "AGREED" ? "green" : "neutral"} />
            </div>
            {c.detail && <p className="break-words">{c.detail}</p>}
            <p className="text-caption text-ink-muted">Asked {c.askedOn}{c.decidedOn && ` · Decided ${c.decidedOn}`} · Extra cost {c.extraCost === null ? "not set" : taka(c.extraCost)} · Extra days {c.extraDays ?? "not set"}</p>
            {mayEdit && c.decision === "WAITING" && (
              <div className="flex gap-2">
                <Button disabled={save.isPending} onClick={() => save.mutate({ id: c.id, decision: "AGREED" })}>Agree</Button>
                <Button variant="outline" disabled={save.isPending} onClick={() => save.mutate({ id: c.id, decision: "REFUSED" })}>Refuse</Button>
              </div>
            )}
          </article>
        ))}
    </Panel>
  )
}

const dates = [["goLiveOn", "Go-live date"], ["supportEndsOn", "Support end date"], ["nextRenewalOn", "Next renewal"]] as const

function Support({ project, onSaved }: Props) {
  const { accessToken } = useSession()
  const { can } = useSalesPermissions()
  const mayEdit = project.canManage && can("project.edit")
  const [draft, setDraft] = useState({ goLiveOn: project.goLiveOn, supportEndsOn: project.supportEndsOn, nextRenewalOn: project.nextRenewalOn })
  const changes = Object.fromEntries(dates.filter(([key]) => draft[key] !== project[key]).map(([key]) => [key, draft[key]]))
  const save = useMutation({ mutationFn: () => updateProject(accessToken!, project.id, changes), onSuccess: onSaved })
  return (
    <Panel>
      <PanelHeading title="Support" />
      {save.isError && <PanelAlert>{toMessage(save.error)}</PanelAlert>}
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        {dates.map(([key, label]) => (
          <Field key={key} label={label} htmlFor={key}>
            {mayEdit ? <Input type="date" id={key} value={draft[key] ?? ""} onChange={(e) => setDraft({ ...draft, [key]: e.target.value || null })} />
              : <span>{project[key] ?? "Not set"}</span>}
          </Field>
        ))}
      </div>
      {mayEdit && <Button disabled={save.isPending || !Object.keys(changes).length} onClick={() => save.mutate()}>Save dates</Button>}
    </Panel>
  )
}
