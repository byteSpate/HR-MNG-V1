"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { addClientItem, addPromise, approvePromise, removeClientItem, updateClientItem } from "@/lib/api/sales/projects"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectSummary } from "@/lib/api/types"
import { dayText } from "@/lib/day"
import { officeDay } from "@/lib/product-delivery"
import { AppDialog } from "@/components/ds/app-dialog"
import { ConfirmDeleteDialog, DialogActions, Field, FormError, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

type Saved = (p: ProjectSummary) => void
type ProjectPromise = ProjectSummary["promises"][number]
type ClientItem = ProjectSummary["clientItems"][number]
const LINK = "h-auto p-0 text-caption font-bold underline pointer-coarse:py-2"
const SMALL = "h-8 text-caption font-bold"

/**
 * Our own target beside the day the client was told (owner, 2026-12-24).
 * `onSaved` is passed only to somebody who may change them, so everyone else
 * gets the same facts and no button.
 */
export function ProjectDatesPanel({ project, onSaved }: { project: ProjectSummary; onSaved?: Saved }) {
  const [now, ...before] = project.promises
  const pastPromise = project.promisedOn && project.dueOn && project.dueOn > project.promisedOn
  return (
    <Panel>
      <PanelHeading title="Dates" action={onSaved ? <PromiseButton project={project} onSaved={onSaved} /> : undefined} />
      <dl className="grid gap-3 sm:grid-cols-3">
        <div><dt className={`text-caption ${TONE.muted}`}>Start date</dt><dd className="text-body-sm font-semibold">{dayText(project.startOn)}</dd></div>
        <div><dt className={`text-caption ${TONE.muted}`}>Our target date</dt><dd className="text-body-sm font-semibold">{dayText(project.dueOn)}</dd></div>
        <div><dt className={`text-caption ${TONE.muted}`}>Promised to the client</dt><dd className="text-body-sm font-semibold">{dayText(project.promisedOn)}</dd></div>
      </dl>
      {pastPromise ? (
        <p className="mt-2 text-caption font-semibold text-warning">Our target date is after the date promised to the client.</p>
      ) : null}
      {now ? <PromiseLine promise={now} onSaved={onSaved} /> : null}
      {before.length > 0 ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-caption font-bold text-ink-muted">Earlier promised dates ({before.length})</summary>
          <ul className="mt-1 divide-y divide-line">
            {before.map((p) => <li key={p.id} className="py-1.5"><PromiseLine promise={p} old /></li>)}
          </ul>
        </details>
      ) : null}
    </Panel>
  )
}

function PromiseLine({ promise, onSaved, old = false }: { promise: ProjectPromise; onSaved?: Saved; old?: boolean }) {
  return (
    <div className={`${old ? "" : "mt-2"} grid gap-1 text-caption`}>
      {old ? <span className="font-semibold">{dayText(promise.promisedOn)}</span> : null}
      {promise.reason ? <span className={`[overflow-wrap:anywhere] ${TONE.muted}`}>Why it changed: {promise.reason}</span> : null}
      {promise.approvedBy ? (
        <span className={TONE.muted}>Approved by {promise.approvedBy} on {dayText(promise.approvedOn)}</span>
      ) : promise.isChange && !old ? (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-warning">Client has not approved yet</span>
          {onSaved ? <ApproveButton promise={promise} onSaved={onSaved} /> : null}
        </span>
      ) : promise.isChange ? <span className={TONE.muted}>The client did not approve it</span> : null}
    </div>
  )
}

function PromiseButton({ project, onSaved }: { project: ProjectSummary; onSaved: Saved }) {
  const { accessToken } = useSession()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ promisedOn: "", reason: "" })
  const change = project.promisedOn !== null
  const save = useMutation({
    mutationFn: () => addPromise(accessToken!, project.id, { promisedOn: draft.promisedOn, ...(change ? { reason: draft.reason.trim() } : {}) }),
    onSuccess: (p) => { setOpen(false); onSaved(p) },
  })
  const label = change ? "Change promised date" : "Set promised date"
  return (
    <>
      <Button type="button" variant="outline" className={SMALL} onClick={() => { save.reset(); setDraft({ promisedOn: project.promisedOn ?? "", reason: "" }); setOpen(true) }}>{label}</Button>
      <AppDialog
        open={open}
        onOpenChange={setOpen}
        title={label}
        description={change ? "The old date is kept. The new date waits for the client's approval." : "The delivery date you told the client. Our own target date is separate."}
        footer={
          <DialogActions
            pending={save.isPending}
            disabled={!draft.promisedOn || draft.promisedOn === project.promisedOn || (change && draft.reason.trim().length < 2)}
            submitLabel="Save date" onCancel={() => setOpen(false)} onSubmit={() => save.mutate()}
          />
        }
      >
        <div className="grid gap-3">
          <Field label="Promised to the client" htmlFor="promise-date">
            <Input id="promise-date" type="date" value={draft.promisedOn} onChange={(e) => setDraft({ ...draft, promisedOn: e.target.value })} />
          </Field>
          {change ? (
            <Field label="Why does it change?" htmlFor="promise-reason">
              <Input id="promise-reason" maxLength={500} value={draft.reason} onChange={(e) => setDraft({ ...draft, reason: e.target.value })} />
            </Field>
          ) : null}
          {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
        </div>
      </AppDialog>
    </>
  )
}

function ApproveButton({ promise, onSaved }: { promise: ProjectPromise; onSaved: Saved }) {
  const { accessToken } = useSession()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ approvedBy: "", approvedOn: "" })
  const save = useMutation({
    mutationFn: () => approvePromise(accessToken!, promise.id, { approvedBy: draft.approvedBy.trim(), approvedOn: draft.approvedOn }),
    onSuccess: (p) => { setOpen(false); onSaved(p) },
  })
  return (
    <>
      <Button type="button" variant="link" className={LINK} onClick={() => { save.reset(); setDraft({ approvedBy: "", approvedOn: officeDay() }); setOpen(true) }}>Record approval</Button>
      <AppDialog
        open={open}
        onOpenChange={setOpen}
        title="Record the client's approval"
        description={`The client agreed to ${dayText(promise.promisedOn)}.`}
        footer={
          <DialogActions pending={save.isPending} disabled={draft.approvedBy.trim().length < 2 || !draft.approvedOn} submitLabel="Save approval" onCancel={() => setOpen(false)} onSubmit={() => save.mutate()} />
        }
      >
        <div className="grid gap-3">
          <Field label="Who approved it at the client?" htmlFor="approve-by">
            <Input id="approve-by" maxLength={120} value={draft.approvedBy} onChange={(e) => setDraft({ ...draft, approvedBy: e.target.value })} />
          </Field>
          <Field label="When?" htmlFor="approve-on">
            <Input id="approve-on" type="date" max={officeDay()} value={draft.approvedOn} onChange={(e) => setDraft({ ...draft, approvedOn: e.target.value })} />
          </Field>
          {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
        </div>
      </AppDialog>
    </>
  )
}

/** What the client still owes us, with the day we need it and the day it came. */
export function ClientItemsPanel({ project, onSaved }: { project: ProjectSummary; onSaved?: Saved }) {
  const [adding, setAdding] = useState(false)
  const waiting = project.clientItems.filter((i) => i.receivedOn === null).length
  return (
    <Panel>
      <PanelHeading
        title={waiting > 0 ? `Waiting for client (${waiting})` : "Waiting for client"}
        action={onSaved ? <Button type="button" variant="outline" className={SMALL} onClick={() => setAdding(true)}>Add item</Button> : undefined}
      />
      {project.clientItems.length === 0 ? (
        <p className={`text-caption ${TONE.muted}`}>Nothing yet. Add what you need from the client, like a logo or a server login.</p>
      ) : (
        <ul className="divide-y divide-line">
          {project.clientItems.map((i) => (
            <li key={i.id} className="grid gap-1 py-2">
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 text-body-sm font-semibold [overflow-wrap:anywhere]">{i.item}</span>
                <span className="shrink-0"><Tag label={i.receivedOn ? "Received" : i.late ? "Late" : "Waiting"} tone={i.receivedOn ? "green" : i.late ? "red" : "yellow"} /></span>
              </div>
              <span className={`text-caption ${TONE.muted}`}>
                Needed {dayText(i.neededOn)}{i.receivedOn ? ` · Received ${dayText(i.receivedOn)}` : ""}
              </span>
              {onSaved ? <ClientItemActions item={i} onSaved={onSaved} /> : null}
            </li>
          ))}
        </ul>
      )}
      {adding && onSaved ? <ClientItemDialog project={project} onClose={() => setAdding(false)} onSaved={onSaved} /> : null}
    </Panel>
  )
}

function ClientItemActions({ item, onSaved }: { item: ClientItem; onSaved: Saved }) {
  const { accessToken } = useSession()
  const [open, setOpen] = useState<"received" | "edit" | "remove" | null>(null)
  const [receivedOn, setReceivedOn] = useState("")
  const receive = useMutation({
    mutationFn: (day: string | null) => updateClientItem(accessToken!, item.id, { receivedOn: day }),
    onSuccess: (p) => { setOpen(null); onSaved(p) },
  })
  const remove = useMutation({
    mutationFn: () => removeClientItem(accessToken!, item.id),
    onSuccess: (p) => { setOpen(null); onSaved(p) },
    onError: () => setOpen(null),
  })
  return (
    <>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {item.receivedOn ? (
          <Button type="button" variant="link" disabled={receive.isPending} className={`${LINK} text-ink-muted`} onClick={() => receive.mutate(null)}>Not received</Button>
        ) : (
          <Button type="button" variant="link" className={LINK} onClick={() => { receive.reset(); setReceivedOn(officeDay()); setOpen("received") }}>Mark received</Button>
        )}
        <Button type="button" variant="link" className={LINK} onClick={() => setOpen("edit")}>Edit</Button>
        <Button type="button" variant="link" className={`${LINK} text-danger`} onClick={() => setOpen("remove")}>Delete</Button>
      </div>
      {remove.isError ? <FormError>{toMessage(remove.error)}</FormError> : null}
      {receive.isError && open !== "received" ? <FormError>{toMessage(receive.error)}</FormError> : null}
      <AppDialog
        open={open === "received"}
        onOpenChange={(next) => { if (!next) setOpen(null) }}
        title="Mark as received"
        description={item.item}
        footer={<DialogActions pending={receive.isPending} disabled={!receivedOn} submitLabel="Save" onCancel={() => setOpen(null)} onSubmit={() => receive.mutate(receivedOn)} />}
      >
        <div className="grid gap-3">
          <Field label="Date received" htmlFor={`received-${item.id}`}>
            <Input id={`received-${item.id}`} type="date" max={officeDay()} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
          </Field>
          {receive.isError ? <FormError>{toMessage(receive.error)}</FormError> : null}
        </div>
      </AppDialog>
      {open === "edit" ? <ClientItemDialog item={item} onClose={() => setOpen(null)} onSaved={onSaved} /> : null}
      <ConfirmDeleteDialog open={open === "remove"} what="this item" detail={`${item.item}.`} pending={remove.isPending} onCancel={() => setOpen(null)} onConfirm={() => remove.mutate()} />
    </>
  )
}

function ClientItemDialog({ project, item, onClose, onSaved }: { project?: ProjectSummary; item?: ClientItem; onClose: () => void; onSaved: Saved }) {
  const { accessToken } = useSession()
  const [draft, setDraft] = useState({ item: item?.item ?? "", neededOn: item?.neededOn ?? "" })
  const save = useMutation({
    mutationFn: () => {
      const body = { item: draft.item.trim(), neededOn: draft.neededOn }
      return item ? updateClientItem(accessToken!, item.id, body) : addClientItem(accessToken!, project!.id, body)
    },
    onSuccess: (p) => { onClose(); onSaved(p) },
  })
  return (
    <AppDialog
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title={item ? "Edit item" : "Add an item we need from the client"}
      footer={<DialogActions pending={save.isPending} disabled={draft.item.trim().length < 2 || !draft.neededOn} submitLabel="Save item" onCancel={onClose} onSubmit={() => save.mutate()} />}
    >
      <div className="grid gap-3">
        <Field label="What do you need?" htmlFor="client-item">
          <Input id="client-item" maxLength={180} value={draft.item} onChange={(e) => setDraft({ ...draft, item: e.target.value })} placeholder="Company logo" />
        </Field>
        <Field label="Date needed" htmlFor="client-needed">
          <Input id="client-needed" type="date" value={draft.neededOn} onChange={(e) => setDraft({ ...draft, neededOn: e.target.value })} />
        </Field>
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
