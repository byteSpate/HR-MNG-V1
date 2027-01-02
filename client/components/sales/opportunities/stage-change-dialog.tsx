"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { changeOpportunityStage } from "@/lib/api/sales/opportunities"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary, SalesStage } from "@/lib/api/types"
import { emptyQuoteDraft, quoteBodyOf, todayIso } from "@/lib/quotes"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { QuoteFields } from "@/components/sales/opportunities/quote-fields"
import { Button } from "@/components/ui/button"
import { DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AppDialogRoot } from "@/components/ds/app-dialog"
import { Input } from "@/components/ui/input"

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-9 rounded-md px-3 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

/**
 * The stage change box for a quote stage (owner, 2026-10-13). The first move
 * into one needs Quote 1, or "Move without a quote" with a reason (when a Sales
 * Admin allows it).
 */
export function StageChangeDialog({
  deal,
  stage,
  canSkipQuote,
  salesStage,
  stageOn,
  salesStageOn,
  onClose,
  onMoved,
}: {
  deal: OpportunitySummary
  stage: OpportunityStage
  canSkipQuote: boolean
  /** The sales stage to save with this move, when it changes too (spec 2026-11-05). */
  salesStage?: SalesStage | null
  /** The day each stage really happened. Missing means today (owner, 2026-12-20). */
  stageOn?: string
  salesStageOn?: string
  onClose: () => void
  onMoved: () => void
}) {
  const { accessToken } = useSession()
  const [draft, setDraft] = useState(() => ({ ...emptyQuoteDraft(), ...(stageOn ? { quotedOn: stageOn } : {}) }))
  const [skipping, setSkipping] = useState(false)
  const [reason, setReason] = useState("")
  const [error, setError] = useState<string | null>(null)

  const move = useMutation({
    mutationFn: (extra: Omit<Parameters<typeof changeOpportunityStage>[2], "stage">) =>
      changeOpportunityStage(accessToken!, deal.id, { stage, salesStage, stageOn, salesStageOn, ...extra }),
    onSuccess: onMoved,
    onError: (err) => setError(toMessage(err)),
  })

  const saveWithQuote = () => {
    const result = quoteBodyOf(draft, todayIso())
    if ("error" in result) return setError(result.error)
    setError(null)
    move.mutate({ quote: result.body })
  }

  return (
    <AppDialogRoot open onOpenChange={(next) => !next && !move.isPending && onClose()}>
      <DialogContent fromBottom>
        <DialogHeader>
          <DialogTitle>Move to {STAGE_LABEL[stage]}</DialogTitle>
        </DialogHeader>

        {skipping ? (
          <Field label="Why is there no quote yet?" htmlFor="skip-reason">
            <Input
              id="skip-reason"
              autoFocus
              maxLength={300}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="For example: the OEM price comes next week."
            />
          </Field>
        ) : (
          <>
            <p className={`text-caption leading-relaxed ${TONE.muted}`}>
              This is a quote stage. Write the price you sent. The Funnel and targets use it.
            </p>
            <QuoteFields draft={draft} onChange={setDraft} idPrefix="stage-quote" />
            {!canSkipQuote ? (
              <p className={`text-caption ${TONE.muted}`}>A Sales Admin has turned off moving without a quote.</p>
            ) : null}
          </>
        )}

        {error ? <PanelAlert>{error}</PanelAlert> : null}

        <DialogFooter className="flex-wrap gap-2">
          {skipping ? (
            <>
              <Button type="button" variant="ghost" disabled={move.isPending} onClick={() => setSkipping(false)} className={QUIET}>
                Back to the quote
              </Button>
              <Button
                type="button"
                disabled={move.isPending || !reason.trim()}
                onClick={() => move.mutate({ skipQuoteReason: reason.trim() })}
                className={PRIMARY}
              >
                {move.isPending ? "Moving…" : "Move without a quote"}
              </Button>
            </>
          ) : (
            <>
              <Button type="button" variant="ghost" disabled={move.isPending} onClick={onClose} className={QUIET}>
                Cancel
              </Button>
              {canSkipQuote ? (
                <Button type="button" variant="ghost" disabled={move.isPending} onClick={() => setSkipping(true)} className={QUIET}>
                  Move without a quote
                </Button>
              ) : null}
              <Button type="button" disabled={move.isPending} onClick={saveWithQuote} className={PRIMARY}>
                {move.isPending ? "Moving…" : "Move and save quote"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </AppDialogRoot>
  )
}
