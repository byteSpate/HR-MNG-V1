"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine, RiExternalLinkLine } from "@remixicon/react"

import { EntryFormPanel } from "@/components/kpi/entry-form"
import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { Field, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { AppDialog } from "@/components/ds/app-dialog"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { decideKpiEntry, listKpiEntries, removeKpiEntry, type KpiEntry, type KpiResultLine, type KpiScorecardResult } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { dayLabel, entryText, targetText } from "@/lib/kpi"

const STATUS = {
  WAITING: { label: "Waiting for HR", tone: "yellow" },
  ACCEPTED: { label: "Accepted", tone: "green" },
  REFUSED: { label: "Refused", tone: "red" },
} as const

type Decision = "ACCEPTED" | "REFUSED"

function EntryCard({ entry, line, canAdd, canDecide }: { entry: KpiEntry; line: KpiResultLine; canAdd: boolean; canDecide: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  /** The decision that still needs a reason. */
  const [asking, setAsking] = useState<Decision | null>(null)
  const [reason, setReason] = useState("")
  const refresh = () => queryClient.invalidateQueries({ queryKey: [KPI_KEY] })

  const decide = useMutation({
    mutationFn: (to: Decision) => decideKpiEntry(accessToken!, entry.id, { from: entry.status, to, reason: reason.trim() || null }),
    onSuccess: () => {
      setAsking(null)
      setReason("")
      return refresh()
    },
  })
  const remove = useMutation({ mutationFn: () => removeKpiEntry(accessToken!, entry.id), onSuccess: refresh })
  const pending = decide.isPending || remove.isPending
  const error = decide.error ?? remove.error
  const isWaiting = entry.status === "WAITING"

  return (
    <li className="space-y-2 rounded-md border border-line bg-surface p-4 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Text variant="small" className="font-semibold">{entryText(line, entry)}</Text>
        <Tag label={STATUS[entry.status].label} tone={STATUS[entry.status].tone} />
      </div>
      <Text variant="muted">Done on {dayLabel(entry.doneOn)}</Text>
      {entry.note ? <Text variant="small">{entry.note}</Text> : null}
      {entry.decisionReason ? <Text variant="small">HR wrote: {entry.decisionReason}</Text> : null}
      <a
        href={entry.proofUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1 text-body-sm font-semibold underline underline-offset-2"
      >
        Open the proof
        <RiExternalLinkLine className="size-3.5" aria-hidden />
      </a>

      {asking ? (
        <div className="space-y-3 border-t border-line pt-3">
          <Field label={asking === "REFUSED" ? "Why do you refuse it?" : "Why do you change it?"} htmlFor={`reason-${entry.id}`} hint="The person can read this.">
            <Textarea id={`reason-${entry.id}`} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={pending} onClick={() => setAsking(null)}>Cancel</Button>
            <Button className={FILL.action} disabled={pending || !reason.trim()} onClick={() => decide.mutate(asking)}>
              {asking === "REFUSED" ? "Refuse" : "Accept"}
            </Button>
          </div>
        </div>
      ) : canDecide || (canAdd && isWaiting) ? (
        <div className="flex flex-wrap justify-end gap-2 border-t border-line pt-3">
          {canAdd && isWaiting ? (
            <Button variant="outline" disabled={pending} onClick={() => remove.mutate()}>Take back</Button>
          ) : null}
          {canDecide && entry.status !== "REFUSED" ? (
            <Button variant="outline" disabled={pending} onClick={() => setAsking("REFUSED")}>
              {isWaiting ? "Refuse" : "Change to refused"}
            </Button>
          ) : null}
          {canDecide && isWaiting ? (
            <Button className={FILL.action} disabled={pending} onClick={() => decide.mutate("ACCEPTED")}>Accept</Button>
          ) : null}
          {canDecide && entry.status === "REFUSED" ? (
            <Button variant="outline" disabled={pending} onClick={() => setAsking("ACCEPTED")}>Change to accepted</Button>
          ) : null}
        </div>
      ) : null}
      {error ? <PanelAlert>{toMessage(error)}</PanelAlert> : null}
    </li>
  )
}

/** Every result of one KPI that is entered by hand. Mount it only while it is open. */
export function EntriesDialog({ card, line, onClose }: { card: KpiScorecardResult; line: KpiResultLine; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [adding, setAdding] = useState(false)
  const query = useQuery({
    queryKey: [KPI_KEY, "entries", card.id, line.id],
    queryFn: () => listKpiEntries(accessToken!, card.id, line.id),
    enabled: !!accessToken,
  })
  const entries = query.data?.entries ?? []
  // Every due date can already have a result. Then there is nothing to add.
  const hasRoom =
    line.kind !== "DELIVERABLE" || line.checkpoints.some((point) => point.result?.state === "NOT_DUE" || point.result?.state === "MISSING")

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      title={line.title}
      description={`Target: ${targetText(line)}. Only accepted results count.`}
    >
      <div className="space-y-3">
        {adding ? (
          <EntryFormPanel
            scorecardId={card.id}
            period={card.period}
            line={line}
            onCancel={() => setAdding(false)}
            onDone={() => {
              setAdding(false)
              queryClient.invalidateQueries({ queryKey: [KPI_KEY] })
            }}
          />
        ) : card.canAdd && hasRoom ? (
          <Button className={FILL.action} onClick={() => setAdding(true)}>
            <RiAddLine className="size-4" aria-hidden />
            Add a result
          </Button>
        ) : null}

        {query.isError ? (
          <div className="space-y-3">
            <PanelAlert>{toMessage(query.error)}</PanelAlert>
            <Button variant="outline" onClick={() => query.refetch()}>Try again</Button>
          </div>
        ) : query.isPending ? (
          <Skeleton className="h-32 w-full" />
        ) : entries.length === 0 ? (
          <Text variant="muted">No results have been added yet.</Text>
        ) : (
          <ul className="space-y-3">
            {entries.map((entry) => (
              <EntryCard key={entry.id} entry={entry} line={line} canAdd={card.canAdd} canDecide={card.canDecide} />
            ))}
          </ul>
        )}
      </div>
    </AppDialog>
  )
}
