"use client"

import Link from "next/link"
import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { getSalesAccount } from "@/lib/api/sales/accounts"
import { salesKeys } from "@/lib/api/sales/keys"
import { setProjectTeam } from "@/lib/api/sales/projects"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectSummary } from "@/lib/api/types"
import { AppDialog } from "@/components/ds/app-dialog"
import { DialogActions, FormError, TONE, toMessage } from "@/components/dashboard/record-kit"
import { RetryNote } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"

type Props = { project: ProjectSummary; onSaved: (p: ProjectSummary) => void }

/** The only people a Project may use: the account's Owner, then its collaborators. */
export function useAccountPeople(accountId: string) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: salesKeys.account(accountId),
    queryFn: () => getSalesAccount(accessToken!, accountId),
    enabled: !!accessToken,
  })
  const account = query.data
  const people = account
    ? [
        { id: account.ownerEmployeeId, fullName: account.ownerName },
        ...account.assignees.filter((a) => a.id !== account.ownerEmployeeId),
      ]
    : []
  return { query, people }
}

export function TeamButton({ project, onSaved, label }: Props & { label: string }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)} className="h-8 text-caption font-bold">
        {label}
      </Button>
      {open ? <TeamDialog project={project} onClose={() => setOpen(false)} onSaved={(p) => { setOpen(false); onSaved(p) }} /> : null}
    </>
  )
}

function TeamDialog({ project, onClose, onSaved }: Props & { onClose: () => void }) {
  const { accessToken } = useSession()
  const { query, people } = useAccountPeople(project.salesAccount.id)
  const [picked, setPicked] = useState<Record<string, { on: boolean; responsibility: string }>>(() =>
    Object.fromEntries(project.team.map((m) => [m.employeeId, { on: true, responsibility: m.responsibility ?? "" }])),
  )
  const save = useMutation({
    mutationFn: () => setProjectTeam(accessToken!, project.id, people
      .filter((p) => picked[p.id]?.on)
      .map((p) => ({ employeeId: p.id, responsibility: picked[p.id].responsibility.trim() || null }))),
    onSuccess: onSaved,
  })
  const change = (id: string, next: Partial<{ on: boolean; responsibility: string }>) =>
    setPicked((all) => ({ ...all, [id]: { ...(all[id] ?? { on: false, responsibility: "" }), ...next } }))

  return (
    <AppDialog
      open
      size="lg"
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Project team"
      description="Tick the people who work on this project. You can then give them tasks."
      footer={
        <DialogActions pending={save.isPending} disabled={!query.isSuccess} submitLabel="Save team" onCancel={onClose} onSubmit={() => save.mutate()} />
      }
    >
      <div className="grid gap-3">
        {query.isPending ? <p className={`text-caption ${TONE.muted}`}>Loading people…</p> : null}
        {query.isError ? <RetryNote onRetry={() => query.refetch()}>The list of people did not load.</RetryNote> : null}
        {people.map((person) => (
          <div key={person.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1.4fr)]">
            <Checkbox id={`team-${person.id}`} checked={picked[person.id]?.on ?? false} onCheckedChange={(v) => change(person.id, { on: v === true })} />
            <label htmlFor={`team-${person.id}`} className="text-body-sm font-semibold">
              {person.fullName}
              {person.id === project.manager.employeeId ? <span className={`font-normal ${TONE.muted}`}> (Project Manager)</span> : null}
            </label>
            <Input
              className="col-start-2 sm:col-start-auto"
              aria-label={`What ${person.fullName} does`}
              value={picked[person.id]?.responsibility ?? ""}
              onChange={(e) => change(person.id, { responsibility: e.target.value })}
              placeholder="What do they do?"
              disabled={!picked[person.id]?.on}
            />
          </div>
        ))}
        {query.isSuccess ? (
          <p className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-caption text-ink-muted">
            Is somebody missing? Only the Owner and collaborators of the account can be on the team. First{" "}
            <Link href={`/sales/accounts/${project.salesAccount.id}`} className="font-semibold text-ink underline">
              add them to {project.salesAccount.name}
            </Link>
            . Then come back here.
          </p>
        ) : null}
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
