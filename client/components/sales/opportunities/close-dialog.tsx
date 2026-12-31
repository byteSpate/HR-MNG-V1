"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { changeClosedDate, changeOpportunityStatus } from "@/lib/api/sales/opportunities"
import { useSession } from "@/lib/auth/session-context"
import type { SaleType, OpportunityDetail, OpportunityStatus } from "@/lib/api/types"
import { longDay, todayIso } from "@/lib/quotes"
import { quarterNote, startNote } from "@/lib/stage-dates"
import { Field, PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { OPPORTUNITY_STATUS_LABEL } from "@/components/sales/shared/sales-shared"
import { InlineBox } from "@/components/sales/shared/inline-box"
import { AppDialog } from "@/components/ds/app-dialog"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export type Closing = Exclude<OpportunityStatus, "ONGOING">

const REASON_HELP: Record<Closing, string> = {
  WON: "",
  LOST: "A competitor won. Say who, or why.",
  CANCELLED: "The customer dropped it. Say why.",
}

/** Common answers, to press instead of type. They fill the reason box, where more can be added. */
const QUICK_REASONS: Record<Closing, string[]> = {
  WON: [],
  LOST: ["Price too high", "Chose another company", "Our solution did not fit", "No reply from the customer"],
  CANCELLED: ["Budget was cut", "The project was stopped", "The need changed"],
}

const PRIMARY = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const QUIET = "h-9 rounded-md px-3 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body"

/** What a Won date means for targets and money, said before it is saved. */
function WonNotes({ day, goLive }: { day: string; goLive: string }) {
  const notes = [quarterNote(day, todayIso()), startNote(day, goLive)].filter((n): n is string => n !== null)
  if (notes.length === 0) return null
  return (
    <div role="status" className="rounded-md border border-warning-line bg-warning-tint px-3 py-2 text-caption leading-relaxed text-warning">
      {notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  )
}

/**
 * Marking an Opportunity Won, Lost or Cancelled, with the day it really happened
 * (owner, 2026-12-20). Only a Sales Admin can pick a past day, because the Won day
 * decides which quarter the sale counts in.
 */
export function CloseForm({
  deal,
  status,
  canBackdate,
  onClose,
  onDone,
}: {
  deal: OpportunityDetail
  status: Closing
  canBackdate: boolean
  onClose: () => void
  onDone: () => void
}) {
  const [saleType, setSaleType] = useState<SaleType>()
  const { accessToken } = useSession()
  const [day, setDay] = useState(todayIso)
  const [reason, setReason] = useState("")
  const label = OPPORTUNITY_STATUS_LABEL[status]
  const save = useMutation({
    mutationFn: () =>
      changeOpportunityStatus(accessToken!, deal.id, {
        status,
        ...(status === "WON" ? { saleType } : { statusReason: reason.trim() }),
        ...(day !== todayIso() ? { closedOn: day } : {}),
      }),
    onSuccess: onDone,
  })

  return (
    <InlineBox
      title={`Mark as ${label}`}
      description="This cannot be undone. Only a Sales Admin can correct it later."
      footer={
        <>
          <Button type="button" variant="ghost" disabled={save.isPending} onClick={onClose} className={QUIET}>
            Cancel
          </Button>
          <Button type="button" disabled={save.isPending || !day || (status === "WON" && deal.track === "NETWORKING" && !saleType) || (status !== "WON" && !reason.trim())} onClick={() => save.mutate()} className={PRIMARY}>
            {save.isPending ? "Saving…" : `Mark as ${label}`}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        {canBackdate ? (
          <Field label={`${label} date`} htmlFor="close-day">
            <Input id="close-day" type="date" max={todayIso()} value={day} onChange={(e) => setDay(e.target.value)} />
          </Field>
        ) : (
          <p className="text-body-sm">
            {label} date: <span className="font-semibold">Today, {longDay(todayIso())}</span>
            <span className={`block text-caption ${TONE.muted}`}>A Sales Admin can change this date later.</span>
          </p>
        )}
        {status === "WON" ? (
          <>
            <SaleChoice deal={deal} value={saleType} onChange={setSaleType} />
            <WonNotes day={day} goLive={deal.salesGoLive} />
          </>
        ) : (
          <Field label="Reason" htmlFor="close-reason" help={REASON_HELP[status]}>
            <div className="mb-2 flex flex-wrap gap-2">
              {QUICK_REASONS[status].map((quick) => (
                <button
                  key={quick}
                  type="button"
                  aria-pressed={reason === quick}
                  onClick={() => setReason(quick)}
                  className={cn(
                    "h-8 cursor-pointer rounded-md border px-3 text-caption font-semibold transition-[background-color,border-color,transform] duration-150 ease-out active:scale-[0.97] motion-reduce:active:scale-100 pointer-coarse:min-h-11 focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none",
                    reason === quick ? "border-action bg-action text-on-dark" : "border-line bg-surface hover:border-line-strong"
                  )}
                >
                  {quick}
                </button>
              ))}
            </div>
            <Input id="close-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Pick one above, or write it here" />
          </Field>
        )}
        {save.isError ? <PanelAlert>{toMessage(save.error)}</PanelAlert> : null}
      </div>
    </InlineBox>
  )
}

/** A Sales Admin puts a wrong closing date right. Who gets the credit stays the same. */
export function ClosedDateDialog({ deal, onClose, onDone }: { deal: OpportunityDetail; onClose: () => void; onDone: () => void }) {
  const { accessToken } = useSession()
  const label = OPPORTUNITY_STATUS_LABEL[deal.status]
  const now = deal.closedAt ? new Date(deal.closedAt).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }) : ""
  const [day, setDay] = useState(now)
  const [reason, setReason] = useState("")
  const save = useMutation({
    mutationFn: () => changeClosedDate(accessToken!, deal.id, { closedOn: day, reason: reason.trim() }),
    onSuccess: onDone,
  })
  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && !save.isPending && onClose()}
      title={`Change the ${label} date`}
      footer={
        <>
          <Button type="button" variant="ghost" disabled={save.isPending} onClick={onClose} className={QUIET}>
            Go back
          </Button>
          <Button type="button" disabled={save.isPending || !day || day === now || reason.trim().length < 2} onClick={() => save.mutate()} className={PRIMARY}>
            {save.isPending ? "Saving…" : "Save the date"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <Field label={`${label} date`} htmlFor="closed-day">
          <Input id="closed-day" type="date" max={todayIso()} value={day} onChange={(e) => setDay(e.target.value)} />
        </Field>
        {deal.status === "WON" && day !== now ? <WonNotes day={day} goLive={deal.salesGoLive} /> : null}
        <Field label="Why is the date being changed?" htmlFor="closed-day-reason">
          <Input id="closed-day-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {save.isError ? <PanelAlert>{toMessage(save.error)}</PanelAlert> : null}
      </div>
    </AppDialog>
  )
}

export function SaleChoice({ deal, value, onChange }: {
  deal: OpportunityDetail
  value?: SaleType
  onChange: (value: SaleType) => void
}) {
  if (deal.track === "SOFTWARE_DEVELOPMENT") return <p className="text-body-sm">A project will be made.</p>
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-body-sm font-semibold">What was sold?</legend>
      {(["PRODUCT", "PROJECT"] as const).map((type) => (
        <label key={type} className="flex cursor-pointer items-center gap-3 rounded-md border border-line p-3 text-body-sm has-checked:bg-surface-subtle">
          <input type="radio" name="sale-type" checked={value === type} onChange={() => onChange(type)} />
          <span>
            <strong className="block">{type === "PRODUCT" ? "Products only" : "A solution"}</strong>
            {type === "PRODUCT" ? "No project is made." : "We do work for the customer. A project is made."}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
