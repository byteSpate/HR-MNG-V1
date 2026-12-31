"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { changeOpportunityStage } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys } from "@/lib/api/sales/keys"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { useSession } from "@/lib/auth/session-context"
import type { OpportunityStage, OpportunitySummary } from "@/lib/api/types"
import { PanelAlert, PanelNotice, toMessage } from "@/components/dashboard/record-kit"
import { OPPORTUNITY_STATUS_LABEL, STAGE_LABEL, STAGE_WAITING_ON, daysSince } from "@/components/sales/shared/sales-shared"
import { quoteAskFor } from "@/lib/api/sales/stages"
import { nextWorkStage } from "@/lib/api/sales/sales-stages"
import { SALES_STAGE_HELP, SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { Button } from "@/components/ui/button"
import { SalesStageMeter, salesStagePlace } from "@/components/sales/opportunities/sales-stage-meter"
import { TechnicalSteps } from "@/components/sales/opportunities/technical-steps"
import { StageChangeDialog } from "@/components/sales/opportunities/stage-change-dialog"
import { StageDatesPanel } from "@/components/sales/opportunities/stage-dates-panel"
import { StageUpdateDialog } from "@/components/sales/opportunities/stage-update-dialog"

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"

/**
 * Both stages, and when each one happened. The next step is in the page's
 * header, on every tab. The status itself moved to the Status tab: it is a
 * decision with a reason and a confirm dialog, and it does not belong beside
 * a dropdown that moves the Opportunity along day to day.
 */
export function WorkflowPanel({
  deal,
  canManage,
  canChangeStage = true,
  canSkipQuote = true,
}: {
  deal: OpportunitySummary
  canManage: boolean
  /** A Sales Admin can switch stage changes off for Sales Users. For looks only. */
  canChangeStage?: boolean
  /** A Sales Admin can switch "Move without a quote" off for Sales Users. For looks only. */
  canSkipQuote?: boolean
}) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  // Set by a stage move, so the panel can ask whether this stage wants a
  // document link (spec 2026-09-28 §1.5). Cleared on the next stage move so
  // the question is asked once per move, not once per render.
  const [stageChanged, setStageChanged] = useState(false)
  // A quote stage asks for the quote first (owner, 2026-10-13), in a box.
  const [asking, setAsking] = useState<OpportunityStage | null>(null)
  // The Update stage box, with both stages in it.
  const [updating, setUpdating] = useState(false)

  const isOpen = deal.status === "ONGOING"
  const invalidate = () => {
    for (const key of opportunityWriteKeys(deal.id)) {
      queryClient.invalidateQueries({ queryKey: key })
    }
    queryClient.invalidateQueries({ queryKey: funnelKeys.all })
  }
  const nextWork = nextWorkStage(deal.track, deal.stage)

  // One tap: the Technical Stage goes on by one, today. The sales stage stays where it is.
  const moveToNextWorkStage = () => {
    if (!nextWork) return
    setError(null)
    if (quoteAskFor(nextWork, deal)) setAsking(nextWork)
    else stageMutation.mutate({ stage: nextWork })
  }

  const stageMutation = useMutation({
    mutationFn: (body: Parameters<typeof changeOpportunityStage>[2]) => changeOpportunityStage(accessToken!, deal.id, body),
    onSuccess: () => {
      setStageChanged(true)
      invalidate()
    },
    onError: (err) => setError(toMessage(err)),
  })

  const days = daysSince(deal.stageChangedAt)
  const place = salesStagePlace(deal)

  return (
    <div className="grid gap-4">
      <section aria-label="Stages" className="rounded-md border border-line bg-surface">
        {error ? <div className="px-4 pt-4 sm:px-5"><PanelAlert>{error}</PanelAlert></div> : null}

        {/* The Technical Stage is what we do. The sales stage is where the customer is (spec 2026-11-05). */}
        <div className="grid gap-4 px-4 py-4 sm:px-5 sm:py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-8">
          <div className="min-w-0">
            <div className="text-caption text-ink-muted">Technical Stage (what we do)</div>
            <div className="mt-0.5 text-title-sm font-bold">{STAGE_LABEL[deal.stage]}</div>
            <p className="mt-0.5 text-caption leading-relaxed text-ink-muted">
              {isOpen
                ? `${days} ${days === 1 ? "day" : "days"} in this stage. ${STAGE_WAITING_ON[deal.stage] === "Both sides" ? "Waiting on both sides" : STAGE_WAITING_ON[deal.stage]}`
                : `This Opportunity is ${OPPORTUNITY_STATUS_LABEL[deal.status].toLowerCase()}, so its stage stays where it ended.`}
            </p>
          </div>
          <div className="min-w-0 lg:pt-1"><TechnicalSteps deal={deal} /></div>
        </div>
        <div className="grid gap-4 border-t border-line px-4 py-4 sm:px-5 sm:py-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-8">
          <div className="min-w-0">
            <div className="text-caption text-ink-muted">Sales stage (where the customer is)</div>
            <div className={deal.salesStage ? "mt-0.5 text-title-sm font-bold" : "mt-0.5 text-title-sm font-bold text-warning"}>{deal.salesStage ? SALES_STAGE_LABEL[deal.salesStage] : "Not set"}</div>
            {place ? <p className="mt-0.5 text-caption font-semibold text-ink-body">{place}</p> : null}
            <p className="mt-0.5 text-caption leading-relaxed text-ink-muted">{deal.salesStage ? SALES_STAGE_HELP[deal.salesStage].meaning : "Nobody has set this yet, so the forecast counts it as Not set."}</p>
          </div>
          <div className="min-w-0 lg:pt-1"><SalesStageMeter deal={deal} /></div>
        </div>

        {canManage && isOpen ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-line bg-surface-subtle px-4 py-3 sm:px-5">
            <Button type="button" disabled={!canChangeStage || stageMutation.isPending} onClick={() => setUpdating(true)} className={PRIMARY}>
              Update stage
            </Button>
            {nextWork ? (
              <Button type="button" variant="outline" disabled={!canChangeStage || stageMutation.isPending} onClick={moveToNextWorkStage} className="h-9 px-3 text-caption font-bold">
                Move to the next Technical Stage
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      {stageChanged ? <PanelNotice tone="success">Stage changed. To keep a document with this stage, use Add a link below.</PanelNotice> : null}

      {asking ? (
        <StageChangeDialog
          deal={deal}
          stage={asking}
          canSkipQuote={canSkipQuote}
          onClose={() => setAsking(null)}
          onMoved={() => {
            setAsking(null)
            setStageChanged(true)
            invalidate()
          }}
        />
      ) : null}
      {updating ? (
        <StageUpdateDialog
          deal={deal}
          canSkipQuote={canSkipQuote}
          onClose={() => setUpdating(false)}
          onMoved={() => { setUpdating(false); setStageChanged(true); invalidate() }}
        />
      ) : null}

      <StageDatesPanel deal={deal} canSkipQuote={canSkipQuote} canManage={canManage} />
    </div>
  )
}
