"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { changeOpportunityStage, getStageDates } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary, SalesStage } from "@/lib/api/types"
import { salesStagesFor } from "@/lib/api/sales/sales-stages"
import { SALES_STAGE_HELP, SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { quoteAskFor, stagesFor } from "@/lib/api/sales/stages"
import { todayIso } from "@/lib/quotes"
import { earliestMove } from "@/lib/stage-dates"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { StageChangeDialog } from "@/components/sales/opportunities/stage-change-dialog"
import { Button } from "@/components/ui/button"
import { DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AppDialogRoot } from "@/components/ds/app-dialog"
import { Input } from "@/components/ui/input"
import { dialogWidthClass } from "@/components/ds/dialog-sizes"
import { cx } from "@/components/ds/classes"

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-9 rounded-md px-3 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"
const OPTION =
  "flex w-full flex-wrap items-baseline gap-2 rounded-md border px-2 py-2 text-left text-caption transition-colors pointer-coarse:min-h-11 " +
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
const OPTION_ON = "border-ink bg-surface-hover font-semibold"
const OPTION_OFF = "border-line bg-surface hover:border-line-strong"

function DayField({ id, value, min, onChange }: { id: string; value: string; min?: string; onChange: (next: string) => void }) {
  return (
    <div className="mt-3">
      <Field label="When did this happen?" htmlFor={id}>
        <Input id={id} type="date" min={min} max={todayIso()} value={value} onChange={(e) => onChange(e.target.value)} />
      </Field>
    </div>
  )
}

/**
 * Both stages in one box, each on its own (owner, 2026-12-20). Picking one never
 * moves the other, and each has the day it really happened, because people often
 * save a stage days later.
 */
export function StageUpdateDialog({
  deal,
  canSkipQuote,
  onClose,
  onMoved,
}: {
  deal: OpportunitySummary
  canSkipQuote: boolean
  onClose: () => void
  onMoved: () => void
}) {
  const { accessToken } = useSession()
  const [work, setWork] = useState<OpportunityStage>(deal.stage)
  const [sales, setSales] = useState<SalesStage | null>(deal.salesStage)
  const [workOn, setWorkOn] = useState(todayIso)
  const [salesOn, setSalesOn] = useState(todayIso)
  const [error, setError] = useState<string | null>(null)
  const [askingQuote, setAskingQuote] = useState(false)

  // Only for the first day each date box allows. The server checks it again, so
  // the box works while this loads or if it fails.
  const dates = useQuery({
    queryKey: salesKeys.stageDates(deal.id),
    queryFn: () => getStageDates(accessToken!, deal.id),
    enabled: !!accessToken,
  })

  const workChanged = work !== deal.stage
  const salesChanged = sales !== deal.salesStage
  const unchanged = !workChanged && !salesChanged
  // Today is the server's default, so only another day is sent.
  const past = (day: string) => (day !== todayIso() ? day : undefined)
  const stageOn = workChanged ? past(workOn) : undefined
  const salesStageOn = salesChanged && sales !== null ? past(salesOn) : undefined

  const move = useMutation({
    mutationFn: (body: Parameters<typeof changeOpportunityStage>[2]) => changeOpportunityStage(accessToken!, deal.id, body),
    onSuccess: onMoved,
    onError: (err) => setError(toMessage(err)),
  })

  const save = () => {
    setError(null)
    if ((workChanged && !workOn) || (salesChanged && sales !== null && !salesOn)) return setError("Pick the day this happened.")
    // A quote stage asks for the quote first. This box waits. Nothing is saved
    // until that box saves, and cancelling it brings this box back.
    if (workChanged && quoteAskFor(work, deal)) return setAskingQuote(true)
    move.mutate({
      ...(workChanged ? { stage: work, stageOn } : {}),
      ...(salesChanged ? { salesStage: sales, salesStageOn } : {}),
    })
  }

  if (askingQuote) {
    return (
      <StageChangeDialog
        deal={deal}
        stage={work}
        canSkipQuote={canSkipQuote}
        salesStage={salesChanged ? sales : undefined}
        stageOn={stageOn}
        salesStageOn={salesStageOn}
        onClose={() => setAskingQuote(false)}
        onMoved={onMoved}
      />
    )
  }

  const salesHelp = sales ? SALES_STAGE_HELP[sales] : null

  return (
    <AppDialogRoot open onOpenChange={(next) => !next && !move.isPending && onClose()}>
      <DialogContent fromBottom className={cx(dialogWidthClass("lg"), "overflow-y-auto")}>
        <DialogHeader>
          <DialogTitle>Update stage</DialogTitle>
        </DialogHeader>
        <p className={`text-caption ${TONE.muted}`}>The two stages are separate. Change one or both.</p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className={`mb-1.5 text-caption font-semibold ${TONE.muted}`}>Technical Stage (what we do)</div>
            <ul className="flex flex-col gap-1">
              {stagesFor(deal.track).map((stage) => (
                <li key={stage}>
                  <button
                    type="button"
                    aria-pressed={stage === work}
                    onClick={() => { setWork(stage); setError(null) }}
                    className={`${OPTION} ${stage === work ? OPTION_ON : OPTION_OFF}`}
                  >
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{STAGE_LABEL[stage]}</span>
                  </button>
                </li>
              ))}
            </ul>
            {workChanged ? (
              <DayField id="stage-on" value={workOn} min={dates.data ? earliestMove("TECHNICAL", dates.data.technical) : undefined} onChange={setWorkOn} />
            ) : null}
          </div>

          <div>
            <div className={`mb-1.5 text-caption font-semibold ${TONE.muted}`}>Sales stage (where the customer is)</div>
            <ul className="flex flex-col gap-1">
              {/* Not set is a real answer. Picking it clears a stage set by mistake. */}
              <li>
                <button
                  type="button"
                  aria-pressed={sales === null}
                  onClick={() => { setSales(null); setError(null) }}
                  className={`${OPTION} ${sales === null ? OPTION_ON : OPTION_OFF}`}
                >
                  <span className="min-w-0 flex-1">Not set</span>
                </button>
              </li>
              {salesStagesFor(deal.track).map((stage, index) => (
                <li key={stage}>
                  <button
                    type="button"
                    aria-pressed={stage === sales}
                    onClick={() => { setSales(stage); setError(null) }}
                    className={`${OPTION} ${stage === sales ? OPTION_ON : OPTION_OFF}`}
                  >
                    <span className={`w-5 font-mono text-caption ${TONE.muted}`}>{index + 1}</span>
                    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{SALES_STAGE_LABEL[stage]}</span>
                  </button>
                </li>
              ))}
            </ul>
            {salesChanged && sales !== null ? (
              <DayField id="sales-stage-on" value={salesOn} min={dates.data ? earliestMove("SALES", dates.data.sales) : undefined} onChange={setSalesOn} />
            ) : null}
          </div>
        </div>

        {salesHelp ? (
          <div className="rounded-md border border-line bg-surface-subtle px-3 py-2 text-caption leading-relaxed" aria-live="polite">
            <div className="font-semibold">{SALES_STAGE_LABEL[sales!]}</div>
            <div className={TONE.muted}>{salesHelp.meaning}</div>
            <div className={TONE.muted}>{salesHelp.example}</div>
          </div>
        ) : null}

        {error ? <PanelAlert>{error}</PanelAlert> : null}

        <DialogFooter className="flex-wrap gap-2">
          <Button type="button" variant="ghost" disabled={move.isPending} onClick={onClose} className={QUIET}>
            Cancel
          </Button>
          <Button type="button" disabled={move.isPending || unchanged} onClick={save} className={PRIMARY}>
            {move.isPending ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </AppDialogRoot>
  )
}
