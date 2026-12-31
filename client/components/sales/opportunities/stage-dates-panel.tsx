"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { toast } from "sonner"
import { RiAddLine, RiLinksLine } from "@remixicon/react"

import { addDocumentLink, addMissedStage, deleteStage, editStage, getStageDates, listDocumentLinks, type AddMissedStageBody } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { salesStagesFor } from "@/lib/api/sales/sales-stages"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { quoteAskFor, STAGE_LINK_FIELDS, stagesFor } from "@/lib/api/sales/stages"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary, SalesStage, StageDateRow, StageDates } from "@/lib/api/types"
import { FILL } from "@/lib/design/fills"
import { costingLinks } from "@/lib/costing-links"
import { emptyQuoteDraft, longDay, quoteBodyOf, quoteTitle, todayIso } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { CostingLinkList } from "@/components/sales/opportunities/costing-link-list"
import { Panel } from "@/components/sales/shared/panel"
import { STAGE_LABEL, taka } from "@/components/sales/shared/sales-shared"
import { QuoteFields } from "@/components/sales/opportunities/quote-fields"
import { InlineBox, RowMenu } from "@/components/sales/shared/inline-box"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-9 rounded-md px-3 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

type Kind = "TECHNICAL" | "SALES"

const KIND_LABEL: Record<Kind, string> = { TECHNICAL: "Technical Stage", SALES: "sales stage" }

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
function EditStage({ deal, kind, row, canSkipQuote, onClose }: { deal: OpportunitySummary; kind: Kind; row: StageDateRow; canSkipQuote: boolean; onClose: () => void }) {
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
    <InlineBox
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
    </InlineBox>
  )
}

function DeleteStage({ deal, kind, row, isOnly, onClose }: { deal: OpportunitySummary; kind: Kind; row: StageDateRow; isOnly: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const name = nameOf(kind, row.stage)
  const saved = useSaved(deal, `${name} is deleted.`, onClose)
  const remove = useMutation({ mutationFn: () => deleteStage(accessToken!, deal.id, row.id!), onSuccess: saved })
  return (
    <InlineBox
      tone="danger"
      title={`Delete ${name}?`}
      description={row.isCurrent && !isOnly ? "It goes back to the stage before this one. Its quotes stay." : "Use this for a stage saved by mistake. Its quotes stay."}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={remove.isPending} onClick={onClose} className={QUIET}>
            Cancel
          </Button>
          <Button type="button" disabled={remove.isPending} onClick={() => remove.mutate()} className={cn("h-9 px-3 text-caption font-bold", FILL.danger)}>
            {remove.isPending ? "Deleting…" : "Delete the stage"}
          </Button>
        </>
      }
    >
      {remove.isError ? <PanelAlert>{toMessage(remove.error)}</PanelAlert> : <p className="text-body-sm">History keeps a note of what was deleted.</p>}
    </InlineBox>
  )
}

function AddMissedStage({ deal, kind, canSkipQuote, onClose }: { deal: OpportunitySummary; kind: Kind; canSkipQuote: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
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
    <InlineBox
      title={`Add a missed ${KIND_LABEL[kind]}`}
      description="For a stage that happened and was never saved. The stage it is in now does not change."
      footer={<Footer pending={save.isPending} disabled={!stage || !day || (needsQuote && answer.missing)} label="Add the stage" onCancel={onClose} onSave={submit} />}
    >
      <div className="grid gap-3">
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
    </InlineBox>
  )
}

/** A link kept with the current stage, or a Costing and BOQ link on a quote. */
function AddStageLink({ deal, onClose }: { deal: OpportunitySummary; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const config = STAGE_LINK_FIELDS[deal.stage]
  // Only Sales Admins and Super Admins can open a costing (owner, 2026-10-18).
  const costing = config?.kind === "COSTING_BOQ"
  const [name, setName] = useState("")
  const [url, setUrl] = useState("")
  // Newest quote first, so the newest is picked for you.
  const [quoteId, setQuoteId] = useState(deal.quotes[0]?.id ?? "")
  const add = useMutation({
    mutationFn: () =>
      addDocumentLink(accessToken!, deal.id, {
        name: name.trim(),
        url: url.trim(),
        ...(costing ? { kind: "COSTING_BOQ" as const, quoteId: quoteId || null } : {}),
      }),
    onSuccess: async () => {
      void queryClient.invalidateQueries({ queryKey: salesKeys.opportunityOverview(deal.id) })
      await queryClient.invalidateQueries({ queryKey: salesKeys.opportunityDocuments(deal.id) })
      onClose()
    },
  })
  const badAddress = url.trim() !== "" && !url.trim().startsWith("https://")

  return (
    <InlineBox
      title={config ? config.title : `Link for ${STAGE_LABEL[deal.stage]}`}
      description={costing ? "Only Sales Admins can open it." : "It is also on the Documents tab."}
      footer={<Footer pending={add.isPending} disabled={!name.trim() || !url.trim().startsWith("https://")} label="Add link" onCancel={onClose} onSave={() => add.mutate()} />}
    >
      <div className={cn("grid items-start gap-3", costing ? "sm:grid-cols-3" : "sm:grid-cols-[1fr_2fr]")}>
        <Field label="Name" htmlFor="stage-link-name">
          <Input id="stage-link-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={config?.namePlaceholder ?? "Tender file"} />
        </Field>
        <Field label="Web address" htmlFor="stage-link-url">
          <Input id="stage-link-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://drive.google.com/..." />
        </Field>
        {costing ? (
          <Field label="For quote" htmlFor="stage-link-quote">
            <Select value={quoteId || "NONE"} onValueChange={(v) => setQuoteId(!v || v === "NONE" ? "" : v)}>
              <SelectTrigger id="stage-link-quote" className="w-full">
                <SelectValue>
                  {() => {
                    const i = deal.quotes.findIndex((q) => q.id === quoteId)
                    return i < 0 ? "No quote" : `${quoteTitle(i, deal.quotes.length)}, ${taka(deal.quotes[i].amount)}`
                  }}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {deal.quotes.map((q, i) => (
                  <SelectItem key={q.id} value={q.id}>
                    {quoteTitle(i, deal.quotes.length)} ({longDay(q.quotedOn)}, {taka(q.amount)})
                  </SelectItem>
                ))}
                <SelectItem value="NONE">No quote</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        ) : null}
      </div>
      {badAddress ? <p role="alert" className="mt-2 text-caption font-semibold text-danger">The web address must start with https://</p> : null}
      {add.isError ? <div className="mt-3"><PanelAlert>{toMessage(add.error)}</PanelAlert></div> : null}
    </InlineBox>
  )
}

/** Whole days between two saved stages, or null when either day is not known. */
function daysBetween(from: string | null | undefined, to: string | null): number | null {
  return from && to ? Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000) : null
}

type Open = { row: number; form: "edit" | "delete" | "link" } | "add" | null

/**
 * When the Opportunity really reached each stage, with the links that came
 * with it (owner, 2026-12-20 and 2026-12-31). One path at a time. Everything
 * that changes a row opens in that row.
 */
export function StageDatesPanel({ deal, canSkipQuote, canManage }: { deal: OpportunitySummary; canSkipQuote: boolean; canManage: boolean }) {
  const { accessToken } = useSession()
  const [kind, setKind] = useState<Kind>("TECHNICAL")
  const [open, setOpen] = useState<Open>(null)
  const query = useQuery({
    queryKey: salesKeys.stageDates(deal.id),
    queryFn: () => getStageDates(accessToken!, deal.id),
    enabled: !!accessToken,
  })
  const documents = useQuery({
    queryKey: salesKeys.opportunityDocuments(deal.id),
    queryFn: () => listDocumentLinks(accessToken!, deal.id),
    enabled: !!accessToken,
  })
  const canEdit = query.data?.canEdit ?? false
  // The server files a new link under the stage the Opportunity is at now.
  const canLink = canManage && deal.status === "ONGOING"
  const rows = (kind === "TECHNICAL" ? query.data?.technical : query.data?.sales) ?? []
  const close = () => setOpen(null)
  const config = STAGE_LINK_FIELDS[deal.stage]

  return (
    <Panel>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div data-panel-title className="text-body-sm font-bold">Stage dates and links</div>
          <p className="mt-0.5 text-caption text-ink-muted">The stage with the newest date is the stage it is in now.</p>
        </div>
        <div role="group" aria-label="Which stages" className="flex gap-1 rounded-md border border-line p-0.5">
          {(["TECHNICAL", "SALES"] as const).map((k) => (
            <Button
              key={k}
              type="button"
              variant="ghost"
              aria-pressed={kind === k}
              onClick={() => { setKind(k); close() }}
              className={cn("h-7 px-3 text-caption font-bold", kind === k ? FILL.action : "text-ink-muted")}
            >
              {k === "TECHNICAL" ? "Technical Stage" : "Sales stage"}
            </Button>
          ))}
        </div>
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
        <div className="space-y-3">
          <Skeleton className="h-3.5 w-2/3" />
          <Skeleton className="h-3.5 w-1/2" />
        </div>
      ) : rows.length === 0 ? (
        <p className="text-caption text-ink-muted">No stage saved yet.</p>
      ) : (
        <ol>
          {rows.map((row, i) => {
            const name = nameOf(kind, row.stage)
            const gap = daysBetween(rows[i - 1]?.reachedOn, row.reachedOn)
            const technicalNow = kind === "TECHNICAL" && row.isCurrent
            const all = documents.data ?? []
            const links = kind === "TECHNICAL" ? all.filter((d) => d.stage === row.stage && d.kind === "GENERAL") : []
            const costings = kind === "TECHNICAL" && STAGE_LINK_FIELDS[row.stage as OpportunityStage]?.kind === "COSTING_BOQ" ? costingLinks(all) : []
            const form = open !== null && open !== "add" && open.row === i ? open.form : null
            const asksLink = technicalNow && canLink && !!config && documents.isSuccess && links.length + costings.length === 0
            return (
              <li key={row.id ?? `unknown-${i}`} className="grid grid-cols-[1rem_minmax(0,1fr)] gap-x-3">
                <span aria-hidden className="flex flex-col items-center">
                  <span className={cn("mt-1.5 size-2.5 shrink-0 rounded-full", row.isCurrent ? "border-2 border-action bg-surface outline-3 outline-action-soft" : "bg-action")} />
                  {i < rows.length - 1 ? <span className="mt-1.5 w-0.5 flex-1 rounded-full bg-line" /> : null}
                </span>
                <div className="min-w-0 pb-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 text-body-sm">
                      <span className={cn("[overflow-wrap:anywhere]", row.isCurrent ? "font-bold" : "font-medium")}>{name}</span>
                      {row.isCurrent ? <span className="ml-1.5 text-caption text-ink-muted">Now</span> : null}
                      <div className="text-caption text-ink-muted tabular-nums">
                        {row.reachedOn ? longDay(row.reachedOn) : "Date not known"}
                        {gap !== null && gap >= 0 ? ` · ${gap === 0 ? "same day" : gap === 1 ? "1 day later" : `${gap} days later`}` : ""}
                      </div>
                    </div>
                    <RowMenu
                      label={`Actions for ${name}`}
                      choices={[
                        ...(canEdit ? [{ label: row.id ? "Edit" : "Add the date", onSelect: () => setOpen({ row: i, form: "edit" }) }] : []),
                        ...(technicalNow && canLink ? [{ label: "Add a link", onSelect: () => setOpen({ row: i, form: "link" }) }] : []),
                        // The only Technical Stage must stay, so it has no Delete.
                        ...(canEdit && row.id && (kind === "SALES" || rows.filter((r) => r.id).length > 1) ? [{ label: "Delete", danger: true, onSelect: () => setOpen({ row: i, form: "delete" }) }] : []),
                      ]}
                    />
                  </div>
                  {links.length > 0 ? (
                    <ul className="mt-1.5 flex flex-wrap gap-1.5">
                      {links.map((d) => (
                        <li key={d.id} className="inline-flex max-w-full items-center gap-1 rounded-sm bg-surface-sunken px-2 py-0.5 text-caption font-semibold">
                          <RiLinksLine className="size-3 shrink-0 text-ink-muted" aria-hidden />
                          {d.url ? (
                            <a href={d.url} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">{d.name}</a>
                          ) : (
                            // A file opens through the Documents tab, which asks for a fresh address.
                            <span className="truncate">{d.name}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {costings.length > 0 ? <div className="mt-1.5"><CostingLinkList links={costings} quotes={deal.quotes} /></div> : null}
                  {asksLink && form !== "link" ? (
                    <p className="mt-1.5 text-caption text-ink-muted">
                      {config.empty}{" "}
                      <button type="button" onClick={() => setOpen({ row: i, form: "link" })} className="cursor-pointer font-bold text-action-ink underline underline-offset-2 pointer-coarse:py-2">Add a link</button>
                    </p>
                  ) : null}
                  {form ? (
                    <div className="mt-3">
                      {form === "edit" ? <EditStage deal={deal} kind={kind} row={row} canSkipQuote={canSkipQuote} onClose={close} />
                        : form === "delete" ? <DeleteStage deal={deal} kind={kind} row={row} isOnly={rows.length === 1} onClose={close} />
                        : <AddStageLink deal={deal} onClose={close} />}
                    </div>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {canEdit ? (
        open === "add" ? (
          <AddMissedStage key={kind} deal={deal} kind={kind} canSkipQuote={canSkipQuote} onClose={close} />
        ) : (
          <Button type="button" variant="outline" onClick={() => setOpen("add")} className="h-9 gap-1.5 border-dashed px-3 text-caption font-bold text-action-ink">
            <RiAddLine className="size-4" aria-hidden />
            Add a missed {KIND_LABEL[kind]}
          </Button>
        )
      ) : null}
    </Panel>
  )
}
