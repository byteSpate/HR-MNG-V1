"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"

import { saleHref } from "@/lib/product-delivery"
import { correctOpportunityStatus } from "@/lib/api/sales/opportunities"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { opportunityWriteKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SaleType, OpportunityDetail, OpportunityStatus } from "@/lib/api/types"
import { Field, PanelAlert, PanelNotice, TONE, toMessage } from "@/components/dashboard/record-kit"
import { OPPORTUNITY_STATUS_LABEL, stageSentence } from "@/components/sales/shared/sales-shared"
import Link from "next/link"
import { CloseDialog, SaleChoice, ClosedDateDialog, type Closing } from "@/components/sales/opportunities/close-dialog"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const CLOSING: Closing[] = ["WON", "LOST", "CANCELLED"]

const closedDay = (closedAt: string) =>
  new Date(closedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dhaka" })

/**
 * Won, Lost and Cancelled, and the reason (spec 2026-09-28 §1.2, §1.4). They
 * are final: the box says so before it saves, and only a Sales Admin sees the
 * way to correct a mistake or a wrong date.
 */
/** `isSalesLead` may pick past dates; only `isSalesAdmin` corrects a status (spec 10.2). */
export function StatusPanel({ deal, canManage, isSalesAdmin, isSalesLead }: { deal: OpportunityDetail; canManage: boolean; isSalesAdmin: boolean; isSalesLead: boolean }) {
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
    <Panel>
      <PanelHeading title="Status" />
      {error ? <PanelAlert>{error}</PanelAlert> : null}
      {done ? <PanelNotice tone="success">{done}</PanelNotice> : null}

      {deal.status === "WON" && href && (
        <Link className="text-body-sm font-semibold underline" href={href}>
          {deal.project ? "Open the project" : "Open the product page"}
        </Link>
      )}

      <p className="text-body-sm">
        {stageSentence(deal.status, deal.stage)}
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
        <div className="mt-3 flex flex-wrap gap-2">
          {CLOSING.map((s) => (
            <Button key={s} type="button" variant="outline" onClick={() => { setClosing(s); setDone(null) }} className="h-8 text-caption font-bold">
              Mark {OPPORTUNITY_STATUS_LABEL[s]}
            </Button>
          ))}
        </div>
      ) : null}

      {closing ? (
        <CloseDialog
          deal={deal}
          status={closing}
          canBackdate={isSalesLead}
          onClose={() => setClosing(null)}
          onDone={() => {
            setDone(`Marked as ${OPPORTUNITY_STATUS_LABEL[closing]}.`)
            setClosing(null)
            setError(null)
            invalidate()
          }}
        />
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
  )
}
