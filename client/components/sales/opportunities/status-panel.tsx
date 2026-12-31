"use client"

import { dayOfMoment } from "@/lib/day"
import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { saleHref } from "@/lib/product-delivery"
import { correctOpportunityStatus } from "@/lib/api/sales/opportunities"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { opportunityWriteKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SaleType, OpportunityDetail, OpportunityOverview, OpportunityStatus } from "@/lib/api/types"
import { Field, PanelAlert, PanelNotice, TONE, toMessage } from "@/components/dashboard/record-kit"
import { OPPORTUNITY_STATUS_LABEL, STAGE_LABEL, stageSentence } from "@/components/sales/shared/sales-shared"
import Link from "next/link"
import { CloseForm, SaleChoice, ClosedDateDialog, type Closing } from "@/components/sales/opportunities/close-dialog"
import { BeforeYouClose, StatusHistory, WhatChanges } from "@/components/sales/opportunities/close-side"
import { cn } from "@/lib/utils"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const CLOSING: Closing[] = ["WON", "LOST", "CANCELLED"]

const OUTCOME: Record<Closing, { help: string; tone: string }> = {
  WON: { help: "The customer buys from us.", tone: "text-success" },
  LOST: { help: "The customer chose somebody else.", tone: "text-danger" },
  CANCELLED: { help: "The customer dropped it. Nobody won.", tone: "text-ink" },
}

const closedDay = dayOfMoment

/**
 * Won, Lost and Cancelled, and the reason (spec 2026-09-28 §1.2, §1.4). They
 * are final: the box says so before it saves, and only a Sales Admin sees the
 * way to correct a mistake or a wrong date.
 */
/** `isSalesLead` may pick past dates; only `isSalesAdmin` corrects a status (spec 10.2). */
export function StatusPanel({ deal, canManage, isSalesAdmin, isSalesLead, people, onOpenProducts }: {
  deal: OpportunityDetail
  canManage: boolean
  isSalesAdmin: boolean
  isSalesLead: boolean
  /** Undefined until it is known, and then the check is not asked. */
  people: OpportunityOverview["people"] | undefined
  onOpenProducts: () => void
}) {
  const [saleType, setSaleType] = useState<SaleType>()
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [closing, setClosing] = useState<Closing | null>(null)
  const [changingDate, setChangingDate] = useState(false)
  const [correcting, setCorrecting] = useState<OpportunityStatus | null>(null)
  const [correctReason, setCorrectReason] = useState("")
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const invalidate = () => {
    for (const key of opportunityWriteKeys(deal.id)) queryClient.invalidateQueries({ queryKey: key })
    queryClient.invalidateQueries({ queryKey: funnelKeys.all })
  }

  const correct = useMutation({
    mutationFn: (status: OpportunityStatus) => correctOpportunityStatus(accessToken!, deal.id, { status, ...(status === "WON" ? { saleType } : {}), reason: correctReason.trim() }),
    onSuccess: (_d, status) => {
      setDone(`Corrected to ${OPPORTUNITY_STATUS_LABEL[status]}.`)
      setCorrecting(null); setCorrectReason(""); setError(null)
      invalidate()
    },
    onError: (err) => setError(toMessage(err)),
  })

  const href = saleHref(deal.id, deal.saleType, deal.project)
  const isOpen = deal.status === "ONGOING"

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,11fr)_minmax(0,10fr)]">
    <Panel>
      <PanelHeading title="Status" />
      {error ? <PanelAlert>{error}</PanelAlert> : null}
      {done ? <PanelNotice tone="success">{done}</PanelNotice> : null}

      {deal.status === "WON" && href && (
        <Link className="text-body-sm font-semibold underline" href={href}>
          {deal.project ? "Open the project" : "Open the product page"}
        </Link>
      )}

      <p className={cn("text-body-sm", done || error ? "mt-3" : "")}>
        {isOpen ? `Ongoing, at ${STAGE_LABEL[deal.stage]}` : stageSentence(deal.status, deal.stage)}
        {deal.statusReason ? `. Reason: ${deal.statusReason}` : ""}
      </p>
      {!isOpen && deal.closedAt ? (
        <p className="mt-1 flex flex-wrap items-baseline gap-2 text-body-sm">
          <span>
            {OPPORTUNITY_STATUS_LABEL[deal.status]} date: {closedDay(deal.closedAt)}
          </span>
          {isSalesLead ? (
            <Button type="button" variant="link" onClick={() => { setChangingDate(true); setDone(null) }} className="h-auto p-0 text-caption font-bold">
              Change the date
            </Button>
          ) : null}
        </p>
      ) : null}

      {isOpen && canManage ? (
        <div className="mt-3">
          <div className="text-body-sm font-bold">How did it end?</div>
          <div role="radiogroup" aria-label="How did it end?" className="mt-2 divide-y divide-line overflow-hidden rounded-md border border-line">
            {CLOSING.map((s) => {
              const on = closing === s
              return (
                <div key={s}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => { setClosing(on ? null : s); setDone(null) }}
                    className={cn("flex w-full cursor-pointer items-start gap-3 px-3 py-3 text-left transition-colors duration-150 hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none focus-visible:ring-inset", on ? "bg-surface-subtle" : "")}
                  >
                    <span aria-hidden className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border-2", on ? "border-action" : "border-line-strong")}>
                      {on ? <span className="size-2 rounded-full bg-action" /> : null}
                    </span>
                    <span>
                      <span className={cn("block text-body font-bold", OUTCOME[s].tone)}>{OPPORTUNITY_STATUS_LABEL[s]}</span>
                      <span className="block text-caption text-ink-muted">{OUTCOME[s].help}</span>
                    </span>
                  </button>
                  {on ? (
                    <div className="px-3 pb-3">
                      <CloseForm
                        key={s}
                        deal={deal}
                        status={s}
                        canBackdate={isSalesLead}
                        onClose={() => setClosing(null)}
                        onDone={() => {
                          setDone(`Marked as ${OPPORTUNITY_STATUS_LABEL[s]}.`)
                          setClosing(null)
                          setError(null)
                          invalidate()
                        }}
                      />
                    </div>
                  ) : null}
                </div>
              )
            })}
          </div>
        </div>
      ) : null}
      {changingDate ? (
        <ClosedDateDialog
          deal={deal}
          onClose={() => setChangingDate(false)}
          onDone={() => {
            setDone("The date is changed.")
            setChangingDate(false)
            invalidate()
          }}
        />
      ) : null}

      {!isOpen && isSalesAdmin ? (
        <div className="mt-4 border-t border-line pt-4">
          <p className={`text-caption ${TONE.muted}`}>
            Was this status a mistake? You can correct it. It is refused if the Opportunity has money or work recorded on it.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {(["ONGOING", ...CLOSING] as OpportunityStatus[]).filter((s) => s !== deal.status).map((s) => (
              <Button key={s} type="button" variant="outline" onClick={() => { setSaleType(undefined); setCorrecting(s); setCorrectReason(""); setDone(null) }} className="h-8 text-caption font-bold">
                Correct to {OPPORTUNITY_STATUS_LABEL[s]}
              </Button>
            ))}
          </div>
          {correcting ? (
            <div className="mt-3 space-y-2 rounded-md border border-line bg-surface-subtle p-3">
              {correcting === "WON" && <SaleChoice deal={deal} value={saleType} onChange={setSaleType} />}
              <Field label="Why is this being corrected?" htmlFor="correct-reason">
                <Input id="correct-reason" value={correctReason} onChange={(e) => setCorrectReason(e.target.value)} />
              </Field>
              <div className="flex gap-2">
                <Button type="button" disabled={correctReason.trim().length < 2 || (correcting === "WON" && deal.track === "NETWORKING" && !saleType) || correct.isPending} onClick={() => correct.mutate(correcting)} className="h-8 bg-action text-caption font-bold text-on-dark hover:bg-action-hover">
                  {correct.isPending ? "Saving…" : `Correct to ${OPPORTUNITY_STATUS_LABEL[correcting]}`}
                </Button>
                <Button type="button" variant="link" onClick={() => setCorrecting(null)} className="h-8 p-0 text-caption font-bold text-ink-muted">
                  Go back
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}
    </Panel>
      <div className="grid min-w-0 gap-4">
        {isOpen && canManage ? (
          <>
            <BeforeYouClose deal={deal} people={people} onOpenProducts={onOpenProducts} />
            <WhatChanges deal={deal} status={closing} />
          </>
        ) : null}
        <StatusHistory deal={deal} />
      </div>
    </div>
  )
}
