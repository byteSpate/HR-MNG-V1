"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { addMissedStage, deleteStage, editStage, getStageDates, type AddMissedStageBody } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { salesStagesFor } from "@/lib/api/sales/sales-stages"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { quoteAskFor, stagesFor } from "@/lib/api/sales/stages"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary, SalesStage, StageDateRow, StageDates } from "@/lib/api/types"
import { FILL } from "@/lib/design/fills"
import { emptyQuoteDraft, longDay, quoteBodyOf, todayIso } from "@/lib/quotes"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { QuoteFields } from "@/components/sales/opportunities/quote-fields"
import { AppDialog } from "@/components/ds/app-dialog"
import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-9 rounded-md px-3 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

type Kind = "TECHNICAL" | "SALES"

/** A stage that left the list keeps its stored name, so a row is never blank. */
const nameOf = (kind: Kind, stage: string): string =>
  (kind === "TECHNICAL" ? STAGE_LABEL[stage as OpportunityStage] : SALES_STAGE_LABEL[stage as SalesStage]) ?? stage

function useSaved(deal: OpportunitySummary, message: string, onDone: () => void) {
  const queryClient = useQueryClient()
  return (dates: StageDates) => {
    queryClient.setQueryData(salesKeys.stageDates(deal.id), dates)
    for (const key of opportunityWriteKeys(deal.id)) void queryClient.invalidateQueries({ queryKey: key })
    void queryClient.invalidateQueries({ queryKey: funnelKeys.all })
    toast.success(message)
    onDone()
  }
}

function Footer({ pending, disabled, label, onCancel, onSave }: { pending: boolean; disabled: boolean; label: string; onCancel: () => void; onSave: () => void }) {
  return (
    <>
      <Button type="button" variant="ghost" disabled={pending} onClick={onCancel} className={QUIET}>
        Cancel
      </Button>
      <Button type="button" disabled={pending || disabled} onClick={onSave} className={PRIMARY}>
        {pending ? "Saving…" : label}
      </Button>
    </>
  )
}

type QuoteAnswer = Pick<AddMissedStageBody, "quote" | "skipQuoteReason">

/** The quote a first quote stage asks for, or the reason there is none. */
function useQuoteAnswer() {
  const [draft, setDraft] = useState(emptyQuoteDraft)
  const [skipping, setSkipping] = useState(false)
  const [reason, setReason] = useState("")
  return {
    draft, setDraft, skipping, setSkipping, reason, setReason,
    missing: skipping && !reason.trim(),
    read(): QuoteAnswer | { error: string } {
      if (skipping) return { skipQuoteReason: reason.trim() }
      const quote = quoteBodyOf(draft, todayIso())
      return "error" in quote ? { error: quote.error } : { quote: quote.body }
    },
  }
}

function QuoteAsk({ answer, canSkipQuote, id }: { answer: ReturnType<typeof useQuoteAnswer>; canSkipQuote: boolean; id: string }) {
  const { draft, setDraft, skipping, setSkipping, reason, setReason } = answer
  return (
    <div className="grid gap-3 rounded-md border border-line bg-surface-subtle p-3">
      {skipping ? (
        <Field label="Why is there no quote?" htmlFor={`${id}-skip`}>
          <Input id={`${id}-skip`} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      ) : (
        <>
          <p className={`text-caption leading-relaxed ${TONE.muted}`}>This is a quote stage. Write the price you sent.</p>
          <QuoteFields draft={draft} onChange={setDraft} idPrefix={`${id}-quote`} />
        </>
      )}
      {canSkipQuote ? (
        <Button type="button" variant="link" onClick={() => setSkipping(!skipping)} className="h-auto justify-self-start p-0 text-caption font-bold">
          {skipping ? "Back to the quote" : "Add it without a quote"}
        </Button>
      ) : null}
    </div>
  )
}

const stagesOf = (deal: OpportunitySummary, kind: Kind): string[] => (kind === "TECHNICAL" ? stagesFor(deal.track) : salesStagesFor(deal.track))
const asksQuote = (deal: OpportunitySummary, kind: Kind, stage: string) =>
  kind === "TECHNICAL" && stage !== "" && deal.status === "ONGOING" && quoteAskFor(stage as OpportunityStage, deal) !== null

function StageSelect({ id, kind, stage, stages, onChange }: { id: string; kind: Kind; stage: string; stages: string[]; onChange: (stage: string) => void }) {
  return (
    <Select value={stage} onValueChange={(v) => onChange(v ?? "")}>
      <SelectTrigger id={id} className="w-full">
        <SelectValue>{() => (stage ? nameOf(kind, stage) : "Choose the stage")}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {stages.map((s) => (
          <SelectItem key={s} value={s}>
            {nameOf(kind, s)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Puts one saved stage right: the stage, its date, or both (owner, 2026-12-31). */
function EditStageDialog({ deal, kind, row, canSkipQuote, onClose }: { deal: OpportunitySummary; kind: Kind; row: StageDateRow; canSkipQuote: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const [stage, setStage] = useState(row.stage)
  const [day, setDay] = useState(row.reachedOn ?? todayIso())
  const [error, setError] = useState<string | null>(null)
  const answer = useQuoteAnswer()
  // A stage whose date nobody knows has no row yet: giving it one is an add.
  const isNew = row.id === null
  // A stage that left the list stays on offer, so opening this never changes it.
  const stages = [...new Set([...stagesOf(deal, kind), row.stage])]
  const needsQuote = (isNew || stage !== row.stage) && asksQuote(deal, kind, stage)
  const saved = useSaved(deal, `Saved. ${nameOf(kind, stage)} is on ${longDay(day || todayIso())}.`, onClose)
  const save = useMutation({
    mutationFn: (extra: QuoteAnswer) =>
      isNew
        ? addMissedStage(accessToken!, deal.id, { kind, stage, reachedOn: day, ...extra } as AddMissedStageBody)
        : editStage(accessToken!, deal.id, row.id!, { stage: stage as OpportunityStage | SalesStage, reachedOn: day, ...extra }),
    onSuccess: saved,
    onError: (err) => setError(toMessage(err)),
  })
  const submit = () => {
    setError(null)
    const extra = needsQuote ? answer.read() : {}
    if ("error" in extra) return setError(extra.error)
    save.mutate(extra)
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title={isNew ? `Date of ${nameOf(kind, row.stage)}` : "Edit this stage"}
      description={isNew ? undefined : "The stage with the newest date is the stage it is in now."}
      footer={
        <Footer
          pending={save.isPending}
          disabled={!day || (stage === row.stage && day === row.reachedOn) || (needsQuote && answer.missing)}
          label="Save"
          onCancel={onClose}
          onSave={submit}
        />
      }
    >
      <div className="grid gap-3">
        {isNew ? null : (
          <Field label={kind === "TECHNICAL" ? "Technical Stage" : "Sales stage"} htmlFor="edit-stage">
            <StageSelect id="edit-stage" kind={kind} stage={stage} stages={stages} onChange={setStage} />
          </Field>
        )}
        <Field label="When did this happen?" htmlFor="edit-stage-day">
          <Input id="edit-stage-day" type="date" max={todayIso()} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        {needsQuote ? <QuoteAsk answer={answer} canSkipQuote={canSkipQuote} id="edit" /> : null}
        {error ? <PanelAlert>{error}</PanelAlert> : null}
      </div>
    </AppDialog>
  )
}

function DeleteStageDialog({ deal, kind, row, isOnly, onClose }: { deal: OpportunitySummary; kind: Kind; row: StageDateRow; isOnly: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const name = nameOf(kind, row.stage)
  const saved = useSaved(deal, `${name} is deleted.`, onClose)
  const remove = useMutation({ mutationFn: () => deleteStage(accessToken!, deal.id, row.id!), onSuccess: saved })
  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !remove.isPending && onClose()}
      title={`Delete ${name}?`}
      description={row.isCurrent && !isOnly ? "It goes back to the stage before this one. Its quotes stay." : "Use this for a stage saved by mistake. Its quotes stay."}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={remove.isPending} onClick={onClose} className={QUIET}>
            Cancel
          </Button>
          <Button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={FILL.danger}>
            {remove.isPending ? "Deleting…" : "Delete the stage"}
          </Button>
        </>
      }
    >
      {remove.isError ? <PanelAlert>{toMessage(remove.error)}</PanelAlert> : <p className="text-body-sm">History keeps a note of what was deleted.</p>}
    </AppDialog>
  )
}

function AddMissedStageDialog({ deal, canSkipQuote, onClose }: { deal: OpportunitySummary; canSkipQuote: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const [kind, setKind] = useState<Kind>("TECHNICAL")
  const [stage, setStage] = useState("")
  const [day, setDay] = useState("")
  const [error, setError] = useState<string | null>(null)
  const answer = useQuoteAnswer()
  const needsQuote = asksQuote(deal, kind, stage)
  const saved = useSaved(deal, `Saved. ${stage ? nameOf(kind, stage) : "The stage"} is added.`, onClose)
  const save = useMutation({
    mutationFn: (extra: QuoteAnswer) => addMissedStage(accessToken!, deal.id, { kind, stage, reachedOn: day, ...extra } as AddMissedStageBody),
    onSuccess: saved,
    onError: (err) => setError(toMessage(err)),
  })
  const submit = () => {
    setError(null)
    const extra = needsQuote ? answer.read() : {}
    if ("error" in extra) return setError(extra.error)
    save.mutate(extra)
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title="Add a missed stage"
      description="For a stage that happened and was never saved. The stage it is in now does not change."
      footer={<Footer pending={save.isPending} disabled={!stage || !day || (needsQuote && answer.missing)} label="Add the stage" onCancel={onClose} onSave={submit} />}
    >
      <div className="grid gap-3">
        <Field label="Which kind?" htmlFor="missed-kind">
          <Select value={kind} onValueChange={(v) => { setKind(v as Kind); setStage("") }}>
            <SelectTrigger id="missed-kind" className="w-full">
              <SelectValue>{() => (kind === "TECHNICAL" ? "Technical Stage" : "Sales stage")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TECHNICAL">Technical Stage</SelectItem>
              <SelectItem value="SALES">Sales stage</SelectItem>
            </SelectContent>
          </Select>
        </Field>
        <Field label="Stage" htmlFor="missed-stage">
          <StageSelect id="missed-stage" kind={kind} stage={stage} stages={stagesOf(deal, kind)} onChange={setStage} />
        </Field>
        <Field label="When did this happen?" htmlFor="missed-day">
          <Input
            id="missed-day"
            type="date"
            max={todayIso()}
            value={day}
            onChange={(e) => {
              setDay(e.target.value)
              if (e.target.value) answer.setDraft((d) => ({ ...d, quotedOn: e.target.value }))
            }}
          />
        </Field>
        {needsQuote ? <QuoteAsk answer={answer} canSkipQuote={canSkipQuote} id="missed" /> : null}
        {error ? <PanelAlert>{error}</PanelAlert> : null}
      </div>
    </AppDialog>
  )
}

function Path({ title, kind, rows, onEdit, onDelete }: { title: string; kind: Kind; rows: StageDateRow[]; onEdit?: (row: StageDateRow) => void; onDelete?: (row: StageDateRow) => void }) {
  return (
    <div className="min-w-0">
      <div className={`text-caption font-semibold ${TONE.muted}`}>{title}</div>
      {rows.length === 0 ? (
        <p className={`mt-1 text-caption ${TONE.muted}`}>No stage saved yet.</p>
      ) : (
        <ol className="mt-1">
          {rows.map((row, i) => (
            <li key={row.id ?? `unknown-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 border-b border-surface-sunken py-1.5 text-caption last:border-b-0">
              <span className={`min-w-0 [overflow-wrap:anywhere] ${row.isCurrent ? "font-semibold" : ""}`}>
                {nameOf(kind, row.stage)}
                {row.isCurrent ? <span className={`ml-1.5 font-normal ${TONE.muted}`}>Now</span> : null}
              </span>
              <span className="flex items-baseline gap-2">
                <span className={row.reachedOn ? "tabular-nums" : TONE.muted}>{row.reachedOn ? longDay(row.reachedOn) : "Date not known"}</span>
                {onEdit ? (
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => onEdit(row)}
                    aria-label={`${row.id ? "Edit" : "Add the date of"} ${nameOf(kind, row.stage)}`}
                    className="h-auto p-0 text-caption font-bold text-ink-muted pointer-coarse:py-3"
                  >
                    {row.id ? "Edit" : "Add date"}
                  </Button>
                ) : null}
                {/* The only Technical Stage must stay, so it has no Delete. */}
                {onDelete && row.id && (kind === "SALES" || rows.length > 1) ? (
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => onDelete(row)}
                    aria-label={`Delete ${nameOf(kind, row.stage)}`}
                    className="h-auto p-0 text-caption font-bold text-danger pointer-coarse:py-3"
                  >
                    Delete
                  </Button>
                ) : null}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

/**
 * When the Opportunity really reached each stage (owner, 2026-12-20), and the
 * way to put a forgotten stage, a wrong stage or a wrong date right.
 */
export function StageDatesPanel({ deal, canSkipQuote }: { deal: OpportunitySummary; canSkipQuote: boolean }) {
  const { accessToken } = useSession()
  const [changing, setChanging] = useState<{ kind: Kind; row: StageDateRow; remove?: boolean } | null>(null)
  const [adding, setAdding] = useState(false)
  const query = useQuery({
    queryKey: salesKeys.stageDates(deal.id),
    queryFn: () => getStageDates(accessToken!, deal.id),
    enabled: !!accessToken,
  })
  const canEdit = query.data?.canEdit ?? false
  const actionsFor = (kind: Kind) =>
    canEdit ? { onEdit: (row: StageDateRow) => setChanging({ kind, row }), onDelete: (row: StageDateRow) => setChanging({ kind, row, remove: true }) } : {}

  return (
    <section className="mt-4 border-t border-line pt-4" aria-labelledby="stage-dates-heading">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Heading level="label" id="stage-dates-heading">
          Stage dates
        </Heading>
        {canEdit ? (
          <Button type="button" variant="outline" onClick={() => setAdding(true)} className="h-8 rounded-md px-3 text-caption font-bold">
            Add a missed stage
          </Button>
        ) : null}
      </div>
      {query.isError ? (
        <PanelAlert>
          <span className="flex flex-wrap items-center gap-2">
            <span>{toMessage(query.error)}</span>
            <Button type="button" variant="link" onClick={() => query.refetch()} className="h-auto p-0 text-caption font-bold text-danger underline">
              Try again
            </Button>
          </span>
        </PanelAlert>
      ) : query.isPending ? (
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3.5 w-1/2" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Path title="Technical Stage" kind="TECHNICAL" rows={query.data.technical} {...actionsFor("TECHNICAL")} />
          <Path title="Sales stage" kind="SALES" rows={query.data.sales} {...actionsFor("SALES")} />
        </div>
      )}
      {changing?.remove ? <DeleteStageDialog deal={deal} kind={changing.kind} row={changing.row} isOnly={(changing.kind === "SALES" ? query.data?.sales : query.data?.technical)?.length === 1} onClose={() => setChanging(null)} /> : null}
      {changing && !changing.remove ? (
        <EditStageDialog deal={deal} kind={changing.kind} row={changing.row} canSkipQuote={canSkipQuote} onClose={() => setChanging(null)} />
      ) : null}
      {adding ? <AddMissedStageDialog deal={deal} canSkipQuote={canSkipQuote} onClose={() => setAdding(false)} /> : null}
    </section>
  )
}
