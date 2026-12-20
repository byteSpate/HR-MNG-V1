"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"

import { addMissedStage, changeStageDate, getStageDates, type AddMissedStageBody } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { salesStagesFor } from "@/lib/api/sales/sales-stages"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { quoteAskFor, stagesFor } from "@/lib/api/sales/stages"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary, SalesStage, StageDateRow, StageDates } from "@/lib/api/types"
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

const PRIMARY = "h-auto rounded-md bg-action px-3.5 py-2 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-auto rounded-md px-3.5 py-2 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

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

function ChangeDateDialog({ deal, kind, row, onClose }: { deal: OpportunitySummary; kind: Kind; row: StageDateRow; onClose: () => void }) {
  const { accessToken } = useSession()
  const [day, setDay] = useState(row.reachedOn ?? todayIso())
  const name = nameOf(kind, row.stage)
  const saved = useSaved(deal, `Saved. ${name} is now on ${longDay(day || todayIso())}.`, onClose)
  const save = useMutation({
    // A stage whose date nobody knows has no row yet: giving it one is an add.
    mutationFn: () =>
      row.id === null
        ? addMissedStage(accessToken!, deal.id, { kind, stage: row.stage, reachedOn: day } as AddMissedStageBody)
        : changeStageDate(accessToken!, deal.id, row.id, day),
    onSuccess: saved,
  })
  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title={`Date of ${name}`}
      footer={<Footer pending={save.isPending} disabled={!day || day === row.reachedOn} label="Save the date" onCancel={onClose} onSave={() => save.mutate()} />}
    >
      <div className="grid gap-3">
        <Field label="When did this happen?" htmlFor="change-stage-day">
          <Input id="change-stage-day" type="date" max={todayIso()} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        {save.isError ? <PanelAlert>{toMessage(save.error)}</PanelAlert> : null}
      </div>
    </AppDialog>
  )
}

function AddMissedStageDialog({ deal, canSkipQuote, onClose }: { deal: OpportunitySummary; canSkipQuote: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const [kind, setKind] = useState<Kind>("TECHNICAL")
  const [stage, setStage] = useState("")
  const [day, setDay] = useState("")
  const [draft, setDraft] = useState(emptyQuoteDraft)
  const [skipping, setSkipping] = useState(false)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)

  const stages: string[] = kind === "TECHNICAL" ? stagesFor(deal.track) : salesStagesFor(deal.track)
  const needsQuote =
    kind === "TECHNICAL" && stage !== "" && deal.status === "ONGOING" && quoteAskFor(stage as OpportunityStage, deal) !== null
  const saved = useSaved(deal, `Saved. ${stage ? nameOf(kind, stage) : "The stage"} is added.`, onClose)
  const save = useMutation({
    mutationFn: (extra: Pick<AddMissedStageBody, "quote" | "skipQuoteReason">) =>
      addMissedStage(accessToken!, deal.id, { kind, stage, reachedOn: day, ...extra } as AddMissedStageBody),
    onSuccess: saved,
    onError: (err) => setError(toMessage(err)),
  })

  const submit = () => {
    setError(null)
    if (!needsQuote) return save.mutate({})
    if (skipping) return save.mutate({ skipQuoteReason: reason.trim() })
    const quote = quoteBodyOf(draft, todayIso())
    if ("error" in quote) return setError(quote.error)
    save.mutate({ quote: quote.body })
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title="Add a missed stage"
      description="For a stage that happened and was never saved. The stage it is in now does not change."
      footer={
        <Footer
          pending={save.isPending}
          disabled={!stage || !day || (needsQuote && skipping && !reason.trim())}
          label="Add the stage"
          onCancel={onClose}
          onSave={submit}
        />
      }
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
          <Select value={stage} onValueChange={(v) => setStage(v ?? "")}>
            <SelectTrigger id="missed-stage" className="w-full">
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
        </Field>
        <Field label="When did this happen?" htmlFor="missed-day">
          <Input
            id="missed-day"
            type="date"
            max={todayIso()}
            value={day}
            onChange={(e) => {
              setDay(e.target.value)
              if (e.target.value) setDraft((d) => ({ ...d, quotedOn: e.target.value }))
            }}
          />
        </Field>
        {needsQuote ? (
          <div className="grid gap-3 rounded-md border border-line bg-surface-subtle p-3">
            {skipping ? (
              <Field label="Why is there no quote?" htmlFor="missed-skip">
                <Input id="missed-skip" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
            ) : (
              <>
                <p className={`text-caption leading-relaxed ${TONE.muted}`}>This is a quote stage. Write the price you sent.</p>
                <QuoteFields draft={draft} onChange={setDraft} idPrefix="missed-quote" />
              </>
            )}
            {canSkipQuote ? (
              <Button type="button" variant="link" onClick={() => setSkipping(!skipping)} className="h-auto justify-self-start p-0 text-caption font-bold">
                {skipping ? "Back to the quote" : "Add it without a quote"}
              </Button>
            ) : null}
          </div>
        ) : null}
        {error ? <PanelAlert>{error}</PanelAlert> : null}
      </div>
    </AppDialog>
  )
}

function Path({ title, kind, rows, onChange }: { title: string; kind: Kind; rows: StageDateRow[]; onChange?: (row: StageDateRow) => void }) {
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
                {onChange ? (
                  <Button
                    type="button"
                    variant="link"
                    onClick={() => onChange(row)}
                    aria-label={`${row.reachedOn ? "Change the date of" : "Add the date of"} ${nameOf(kind, row.stage)}`}
                    className="h-auto p-0 text-caption font-bold text-ink-muted pointer-coarse:py-3"
                  >
                    {row.reachedOn ? "Change" : "Add date"}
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
 * way to put a forgotten stage or a wrong date right.
 */
export function StageDatesPanel({ deal, canSkipQuote }: { deal: OpportunitySummary; canSkipQuote: boolean }) {
  const { accessToken } = useSession()
  const [changing, setChanging] = useState<{ kind: Kind; row: StageDateRow } | null>(null)
  const [adding, setAdding] = useState(false)
  const query = useQuery({
    queryKey: salesKeys.stageDates(deal.id),
    queryFn: () => getStageDates(accessToken!, deal.id),
    enabled: !!accessToken,
  })
  const canEdit = query.data?.canEdit ?? false

  return (
    <section className="mt-4 border-t border-line pt-4" aria-labelledby="stage-dates-heading">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <Heading level="label" id="stage-dates-heading">
          Stage dates
        </Heading>
        {canEdit ? (
          <Button type="button" variant="outline" onClick={() => setAdding(true)} className="h-auto rounded-md px-3 py-1.5 text-caption font-bold">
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
          <Path title="Technical Stage" kind="TECHNICAL" rows={query.data.technical} onChange={canEdit ? (row) => setChanging({ kind: "TECHNICAL", row }) : undefined} />
          <Path title="Sales stage" kind="SALES" rows={query.data.sales} onChange={canEdit ? (row) => setChanging({ kind: "SALES", row }) : undefined} />
        </div>
      )}
      {changing ? <ChangeDateDialog deal={deal} kind={changing.kind} row={changing.row} onClose={() => setChanging(null)} /> : null}
      {adding ? <AddMissedStageDialog deal={deal} canSkipQuote={canSkipQuote} onClose={() => setAdding(false)} /> : null}
    </section>
  )
}
