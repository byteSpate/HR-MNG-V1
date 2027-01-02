"use client"

/**
 * What opens under a funnel row: every quote, the details that moved off
 * the grid (owner, 2026-10-13), the full product list, and the remarks
 * (revision §27.6, §27.8).
 *
 * The grid shows the first line and "+N more" because fifteen columns leave no
 * room for a three-product deal. This is where the rest actually is — every
 * line, product, brand, model and quantity — so "+2 more" points at something
 * a person can reach.
 */

import Link from "next/link"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { RiArrowRightLine } from "@remixicon/react"

import { PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import type { FunnelRemark, FunnelRow } from "@/lib/api/types"
import { longDay, quoteTitle } from "@/lib/quotes"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { STAGE_LABEL, taka } from "@/components/sales/shared/sales-shared"
import { cn } from "@/lib/utils"
import { getOpportunity } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { NeedFact, NextStepFact } from "@/components/sales/shared/deal-facts"
import { RetryNote } from "@/components/sales/shared/panel"
import { Skeleton } from "@/components/ui/skeleton"

const KIND_LABEL: Record<FunnelRemark["kind"], string> = {
  GENERAL: "Note",
  CUSTOMER_FEEDBACK: "Customer said",
  MANAGEMENT_NOTE: "Management",
}

const KIND_TONE: Record<FunnelRemark["kind"], string> = {
  GENERAL: "bg-surface-sunken text-ink-muted",
  CUSTOMER_FEEDBACK: "bg-info-tint text-info-ink",
  MANAGEMENT_NOTE: "bg-warning-tint text-warning",
}

function when(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })
}

/** The next step and the need, with the same editors as the Opportunity page. */
function SharedFacts({ row, editable, meetingId }: { row: FunnelRow; editable: boolean; meetingId?: string }) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: salesKeys.opportunity(row.opportunityId),
    queryFn: () => getOpportunity(accessToken!, row.opportunityId),
    enabled: !!accessToken,
  })
  if (query.isError) return <RetryNote onRetry={() => void query.refetch()}>The next step could not be loaded.</RetryNote>
  if (!query.data) return <Skeleton className="h-24 w-full" />
  const canManage = editable && query.data.canManage
  return (
    <div className="sticky left-4 max-w-3xl overflow-hidden rounded-md border border-line bg-surface [&>*:first-child]:border-t-0">
      <NextStepFact deal={query.data} canManage={canManage} funnelMeetingId={meetingId} />
      <NeedFact deal={query.data} canManage={canManage} funnelMeetingId={meetingId} />
    </div>
  )
}

export function FunnelRowDetail({
  row,
  editable,
  meetingId,
  canAddManagementNote,
  onAddManagementNote,
}: {
  row: FunnelRow
  editable: boolean
  /** The Saturday meeting that is open, so a change says it was made there. */
  meetingId?: string
  canAddManagementNote: boolean
  onAddManagementNote: (opportunityId: string, body: string) => Promise<void>
}) {
  const [note, setNote] = useState("")
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)

  async function addNote() {
    const body = note.trim()
    if (!body) return
    setSaving(true)
    setError(null)
    try {
      await onAddManagementNote(row.opportunityId, body)
      setNote("")
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const label = "text-caption font-medium uppercase tracking-wide text-ink-muted"

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h4 className={label}>Quotes</h4>
          {row.quotes.length === 0 ? (
            <p className={cn("mt-2 text-body", TONE.muted)}>
              Quote missing. Add the quote on the Opportunity so the Funnel and targets show the right amount.
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {row.quotes.map((q, i) => (
                <li key={q.id} className="rounded-md bg-surface px-3 py-2 ring-1 ring-line">
                  <div className="flex flex-wrap items-baseline gap-x-2 text-body">
                    <span className="font-medium text-ink-body">{quoteTitle(i, row.quotes.length)}</span>
                    <span className="tabular-nums">{taka(q.amount)}</span>
                    <span className={cn("text-caption", TONE.muted)}>
                      {[longDay(q.quotedOn), q.reference, STAGE_LABEL[q.stage]].filter(Boolean).join(" · ")}
                    </span>
                  </div>
                  {q.note ? <p className={cn("mt-1 text-caption", TONE.muted)}>{q.note}</p> : null}
                </li>
              ))}
            </ul>
          )}
        </div>

        <dl className="grid grid-cols-[8rem_1fr] items-start gap-x-3 gap-y-1.5 text-body">
          <dt className={label}>Technical Stage</dt>
          <dd>{STAGE_LABEL[row.stage]}</dd>
          <dt className={label}>Sales Stage</dt>
          <dd>{row.salesStage ? SALES_STAGE_LABEL[row.salesStage] : <span className={TONE.muted}>Not set</span>}</dd>
        </dl>
      </div>

      <SharedFacts row={row} editable={editable} meetingId={meetingId} />

      <div className="grid gap-6 md:grid-cols-2">
      <div>
        <h4 className="text-caption font-medium uppercase tracking-wide text-ink-muted">
          Remarks on this Opportunity
        </h4>

        {/* Derived, never stored (§27.8). It sits above the remarks because it
            is the fact they are all about. */}
        {row.offerLine ? (
          <p className="mt-2 rounded-md bg-surface px-3 py-2 text-body text-ink-body ring-1 ring-line">
            {row.offerLine}
          </p>
        ) : null}

        {row.remarks.length === 0 ? (
          <p className={cn("mt-2 text-body", TONE.muted)}>
            Nothing written on this Opportunity yet. Remarks are the Opportunity&apos;s own comments.
            The funnel keeps no separate notes.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {row.remarks.map((remark) => (
              <li key={remark.id} className="rounded-md bg-surface px-3 py-2 ring-1 ring-line">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-caption font-medium",
                      KIND_TONE[remark.kind]
                    )}
                  >
                    {KIND_LABEL[remark.kind]}
                  </span>
                  <span className={cn("text-caption", TONE.muted)}>
                    {remark.authorName} · {when(remark.createdAt)}
                  </span>
                  {/* Written during a Saturday review (§27.8). Worth saying:
                      it changes how the note should be read. */}
                  {remark.funnelMeetingId ? (
                    <span className={cn("text-caption", TONE.muted)}>· at a funnel meeting</span>
                  ) : null}
                </div>
                <p className="mt-1 whitespace-pre-wrap text-body text-ink-body">{remark.body}</p>
              </li>
            ))}
          </ul>
        )}

        {canAddManagementNote ? (
          <div className="mt-3 border-t border-line pt-3">
            <label htmlFor={`management-note-${row.opportunityId}`} className="text-caption font-medium uppercase tracking-wide text-ink-muted">
              Management note
            </label>
            <textarea
              id={`management-note-${row.opportunityId}`}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              rows={3}
              maxLength={4000}
              placeholder="What is blocking this Opportunity?"
              className="mt-2 w-full rounded-md border border-line px-3 py-2 text-body outline-none focus:border-info"
            />
            {error ? <PanelAlert>{toMessage(error)}</PanelAlert> : null}
            <Button
              type="button"
              size="sm"
              className="mt-2"
              onClick={() => void addNote()}
              disabled={saving || note.trim() === ""}
            >
              {saving ? "Saving…" : "Add management note"}
            </Button>
          </div>
        ) : null}
      </div>

      <div>
        <h4 className="text-caption font-medium uppercase tracking-wide text-ink-muted">
          Products on this Opportunity
        </h4>

        {row.lines.length === 0 ? (
          <p className={cn("mt-2 text-body", TONE.muted)}>No products on this Opportunity yet.</p>
        ) : (
          // Every line, in the deal's own order: the grid's brand, model and
          // quantity cells are only the first of these.
          <ul className="mt-2 space-y-2">
            {row.lines.map((line, index) => (
              <li
                key={index}
                className="flex items-baseline justify-between gap-3 rounded-md bg-surface px-3 py-2 ring-1 ring-line"
              >
                <div className="min-w-0">
                  <p className="truncate text-body font-medium text-ink-body">{line.product}</p>
                  <p className={cn("truncate text-caption", TONE.muted)}>
                    {[line.brand, line.model].filter(Boolean).join(" · ") || "No brand or model"}
                  </p>
                </div>
                <span className="shrink-0 text-body tabular-nums text-ink-body">
                  {line.quantity === null ? (
                    <span className={cn("text-caption", TONE.muted)}>No quantity</span>
                  ) : (
                    <>Qty {line.quantity}</>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* Products, and the deal's status, are changed on the deal itself.
            The funnel edits the fifteen columns and links to the rest, rather
            than growing a second half-copy of the deal page (§27.7). */}
        <Link
          href={`/sales/opportunities/${row.opportunityId}`}
          className="mt-3 inline-flex items-center gap-1 text-body font-medium text-info-ink hover:underline"
        >
          Open the Opportunity
          <RiArrowRightLine className="size-4" aria-hidden />
        </Link>
      </div>
    </div>
    </div>
  )
}
