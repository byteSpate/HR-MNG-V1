"use client"

import { useEffect, useRef, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { RiAddLine, RiArrowGoBackLine, RiCheckLine, RiDownloadLine, RiFileEditLine } from "@remixicon/react"

import { approveSupplierBill } from "@/lib/api/supplierBill"
import { approveSupplierCreditNote } from "@/lib/api/supplierCreditNote"
import { reverseSupplierPayment } from "@/lib/api/supplierPayment"
import { sendBackApproval } from "@/lib/api/dealMoney"
import { useSession } from "@/lib/auth/session-context"
import type { DealMoneyProductLine, DealMoneySupplierBill, SalesTrack, SupplierCreditNote, SupplierPayment } from "@/lib/api/types"
import { billPayments } from "@/lib/bill-payments"
import { formatMoney } from "@/lib/money"
import { supplierMethodLabel } from "@/lib/supplier-payment-method"
import { cn } from "@/lib/utils"
import type { MoneyHighlight } from "@/components/money/money-section"
import { BillCreditNoteDialog } from "@/components/money/bill-credit-note-dialog"
import { BillDialog } from "@/components/money/bill-dialog"
import { billStillOwed, PaymentDialog } from "@/components/money/payment-dialog"
import { useSupplierPaymentPdf } from "@/components/money/use-supplier-payment-pdf"
import {
  ConfirmDialog,
  DialogActions,
  Field,
  FormError,
  PanelAlert,
  PanelNotice,
  RowActions,
  TONE,
  toMessage,
} from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { Tone } from "@/components/dashboard/types"
import { Button } from "@/components/ui/button"
import { DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { AppDialogRoot } from "@/components/ds/app-dialog"
import { Textarea } from "@/components/ui/textarea"
import { Heading } from "@/components/ds/heading"

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}

/** The rates a person typed by hand, 2 decimals, lowest first. Shown so an
 *  approver can see VAT that no VAT code explains (spec 2026-09-28 §1.6). */
function typedVatRates(lines: DealMoneySupplierBill["lines"]): string[] {
  const rates = lines.filter((l) => l.vatMethod === "MANUAL").map((l) => l.vatRatePercent ?? "")
  return [...new Set(rates)].sort((a, b) => Number(a) - Number(b))
}

function billTotals(bill: DealMoneySupplierBill): { net: number; vat: number; total: number } {
  const net = bill.lines.reduce((s, l) => s + Number(l.amount), 0)
  const vat = bill.lines.reduce((s, l) => s + Number(l.vatAmount), 0)
  return { net, vat, total: net + vat }
}

/** Same worked example as `InvoicedPart`'s `invoiceStatus`: a never-sent-back
 *  DRAFT bill reads "Waiting for approval", not a separate unfinished-draft
 *  state (design doc's own worked example). A bill is never REVERSED, so
 *  that status value never reaches here. */
function billStatus(bill: DealMoneySupplierBill): { label: string; tone: Tone } {
  if (bill.status === "APPROVED") return { label: "Approved", tone: "green" }
  if (bill.sentBackAt) return { label: "Sent back", tone: "yellow" }
  return { label: "Waiting for approval", tone: "neutral" }
}

function creditNoteStatus(note: SupplierCreditNote): { label: string; tone: Tone } {
  return note.status === "APPROVED" ? { label: "Approved", tone: "green" } : { label: "Waiting for approval", tone: "neutral" }
}

/**
 * The Bought part of the Money section: this deal's supplier bills, their
 * nested credit notes, and supplier payments, plus (only for Finance,
 * `canEdit`) the buttons to add, edit, approve, send back, fix or pay one.
 *
 * Shown only when `canSeeCost` — checked by the parent (`MoneySection`), not
 * here, so this component never mounts for a viewer who cannot see cost,
 * matching `bills`/`supplierPayments` being `null` on the payload for them.
 */
export function BoughtPart({
  opportunityId,
  bills,
  supplierPayments,
  productLines,
  track,
  canEdit,
  invalidate,
  highlight,
}: {
  opportunityId: string
  bills: DealMoneySupplierBill[]
  supplierPayments: SupplierPayment[]
  productLines: DealMoneyProductLine[]
  track: SalesTrack
  canEdit: boolean
  invalidate: () => void
  highlight?: MoneyHighlight | null
}) {
  const { accessToken, user } = useSession()
  const isSuperAdmin = user?.role === "SUPER_ADMIN"

  const [addingBill, setAddingBill] = useState(false)
  const [editingBill, setEditingBill] = useState<DealMoneySupplierBill | null>(null)
  const [fixingBill, setFixingBill] = useState<DealMoneySupplierBill | null>(null)
  const [approvingBill, setApprovingBill] = useState<DealMoneySupplierBill | null>(null)
  const [sendingBackBill, setSendingBackBill] = useState<DealMoneySupplierBill | null>(null)
  const [sendBackNote, setSendBackNote] = useState("")
  const [approvingCn, setApprovingCn] = useState<SupplierCreditNote | null>(null)
  const [paying, setPaying] = useState(false)
  const [reversingPayment, setReversingPayment] = useState<SupplierPayment | null>(null)
  const [reverseReason, setReverseReason] = useState("")
  const [payingBill, setPayingBill] = useState<DealMoneySupplierBill | null>(null)
  const [error, setError] = useState<string | null>(null)

  const approve = useMutation({
    mutationFn: (id: string) => approveSupplierBill(accessToken!, id),
    onSuccess: () => {
      setApprovingBill(null)
      setError(null)
      invalidate()
    },
    onError: (err) => {
      setApprovingBill(null)
      setError(toMessage(err))
    },
  })

  const sendBack = useMutation({
    mutationFn: () => sendBackApproval(accessToken!, "SUPPLIER_BILL", sendingBackBill!.id, sendBackNote.trim()),
    onSuccess: () => {
      setSendingBackBill(null)
      setSendBackNote("")
      setError(null)
      invalidate()
    },
    onError: (err) => setError(toMessage(err)),
  })

  const approveCn = useMutation({
    mutationFn: (id: string) => approveSupplierCreditNote(accessToken!, id),
    onSuccess: () => {
      setApprovingCn(null)
      setError(null)
      invalidate()
    },
    onError: (err) => {
      setApprovingCn(null)
      setError(toMessage(err))
    },
  })

  const downloadVoucher = useSupplierPaymentPdf(setError)

  const reversePayment = useMutation({
    mutationFn: () => reverseSupplierPayment(accessToken!, reversingPayment!.id, reverseReason.trim()),
    onSuccess: () => {
      setReversingPayment(null)
      setReverseReason("")
      setError(null)
      invalidate()
    },
    onError: (err) => setError(toMessage(err)),
  })

  // Scroll a highlighted bill or nested credit note into view and flash it —
  // the identical, deliberately small pattern `InvoicedPart` uses for
  // invoices and customer credit notes (Task 20).
  const rowRefs = useRef<Record<string, HTMLElement | null>>({})
  const [flashId, setFlashId] = useState<string | null>(null)
  const highlightedId =
    highlight?.kind === "SUPPLIER_BILL" || highlight?.kind === "SUPPLIER_CREDIT_NOTE" ? highlight.id : null

  useEffect(() => {
    if (!highlightedId) return
    const el = rowRefs.current[highlightedId]
    if (!el) return
    el.scrollIntoView({ behavior: "smooth", block: "center" })
    setFlashId(highlightedId)
    const timer = setTimeout(() => setFlashId(null), 2200)
    return () => clearTimeout(timer)
  }, [highlightedId])

  /** A payment's allocation only carries `bill.billNumber` reliably on this
   *  payload (`DEAL_PAYMENT_INCLUDE`) — this deal's own bill list is a safe
   *  fallback for the same figure. */
  const billNumberOf = (id: string) => bills.find((b) => b.id === id)?.billNumber ?? "a bill"

  /** Every payment's `supplierId` always matches a bill on this deal — a
   *  payment can only be created against a supplier already offered by
   *  `PaymentDialog`'s picker, which is itself built from `bills`. The
   *  fallback only guards a payload that somehow disagrees with that. */
  const supplierNameOf = (id: string) => bills.find((b) => b.supplierId === id)?.supplier.name ?? "Unknown supplier"

  // A control that cannot do anything is a bug: "Pay supplier" is hidden,
  // not shown with an always-empty picker, when nothing on this deal is
  // actually payable (an approved bill with money still owed).
  const canPay = bills.some((b) => b.status === "APPROVED" && billStillOwed(b) > 0.004)

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading level="section">Bought</Heading>
        {canEdit ? (
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              onClick={() => { setError(null); setAddingBill(true) }}
              className="h-8 gap-1 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"
            >
              <RiAddLine className="size-3.5" aria-hidden />
              Add supplier bill
            </Button>
            {canPay ? (
              <Button
                type="button"
                onClick={() => { setError(null); setPaying(true) }}
                className="h-8 gap-1 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"
              >
                <RiAddLine className="size-3.5" aria-hidden />
                Pay supplier
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>

      {error ? <PanelAlert onDismiss={() => setError(null)}>{error}</PanelAlert> : null}

      {bills.length === 0 ? (
        <div className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5">
          <p className={`text-caption leading-relaxed ${TONE.muted}`}>No supplier bills yet.</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {bills.map((bill) => {
            const { total } = billTotals(bill)
            const money = billPayments(bill)
            const owesMoney = Number(money.balance) > 0.004
            const typedRates = typedVatRates(bill.lines)
            const status = billStatus(bill)
            // Approve and Send back, together. Only a Super Admin can reach
            // this at all (the route requires it), and a Super Admin has no
            // one above them to hand approval to, so there is no same-person
            // check here. Still hidden on a draft already sent back and not
            // saved again (the server refuses to approve it until its
            // preparer saves it).
            const canApprove = canEdit && bill.status === "DRAFT" && isSuperAdmin && !bill.sentBackAt
            const actions = [
              ...(canEdit && bill.status === "DRAFT"
                ? [{ kind: "edit" as const, label: "Edit", onClick: () => { setError(null); setEditingBill(bill) } }]
                : []),
              ...(canApprove
                ? [
                    {
                      kind: "custom" as const,
                      label: "Approve",
                      icon: <RiCheckLine className="size-3.5" aria-hidden />,
                      onClick: () => { setError(null); setApprovingBill(bill) },
                    },
                    {
                      kind: "custom" as const,
                      label: "Send back",
                      icon: <RiArrowGoBackLine className="size-3.5" aria-hidden />,
                      onClick: () => { setError(null); setSendingBackBill(bill); setSendBackNote("") },
                    },
                  ]
                : []),
              ...(canEdit && bill.status === "APPROVED" && owesMoney
                ? [
                    {
                      kind: "custom" as const,
                      label: "Pay supplier",
                      icon: <RiAddLine className="size-3.5" aria-hidden />,
                      onClick: () => { setError(null); setPayingBill(bill) },
                    },
                  ]
                : []),
              ...(canEdit && bill.status === "APPROVED"
                ? [
                    {
                      kind: "custom" as const,
                      label: "Fix this bill",
                      icon: <RiFileEditLine className="size-3.5" aria-hidden />,
                      onClick: () => { setError(null); setFixingBill(bill) },
                    },
                  ]
                : []),
            ]

            return (
              <li
                key={bill.id}
                ref={(el) => {
                  rowRefs.current[bill.id] = el
                }}
                className={cn(
                  "rounded-md border bg-surface px-4 py-4 transition-colors sm:px-5 sm:py-5",
                  flashId === bill.id ? "border-warning-line bg-warning-tint" : "border-line"
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-body-sm font-bold">{bill.supplier.name}</span>
                      <Tag label={status.label} tone={status.tone} />
                    </div>
                    <div className={`mt-0.5 text-caption ${TONE.muted}`}>
                      {bill.billNumber} · {formatDate(bill.date)} · due {formatDate(bill.dueDate)}
                    </div>
                  </div>
                  <div className="flex max-w-full flex-wrap items-center justify-end gap-1">
                    <span className="mr-2 text-body-sm font-bold">{formatMoney(total.toFixed(2), "BDT")}</span>
                    {typedRates.length > 0 ? (
                      <span className="mr-2 rounded-sm bg-warning-tint px-1.5 py-0.5 text-caption font-semibold text-warning">
                        Typed VAT {typedRates.map((r) => `${r}%`).join(", ")}
                      </span>
                    ) : null}
                    {actions.length > 0 ? <RowActions actions={actions} /> : null}
                  </div>
                </div>

                {bill.status === "DRAFT" && bill.sentBackAt ? (
                  <div className="mt-2">
                    <PanelNotice>
                      Sent back by {bill.sentBackByUser?.fullName ?? bill.sentBackByUser?.email ?? "someone"}: {bill.rejectionNote}
                    </PanelNotice>
                  </div>
                ) : null}

                {bill.status === "APPROVED" ? (
                  <div className="mt-3 border-t border-surface-sunken pt-3" data-testid={`payments-${bill.billNumber}`}>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-caption">
                      <span>
                        Paid so far <span className="font-bold">{formatMoney(money.paid, "BDT")}</span>
                        {money.usd ? <span className={TONE.muted}> ({formatMoney(money.usd.paid, "USD")})</span> : null}
                      </span>
                      {owesMoney ? (
                        <span>
                          Still owed <span className="font-bold">{formatMoney(money.balance, "BDT")}</span>
                          {money.usd ? <span className={TONE.muted}> ({formatMoney(money.usd.balance, "USD")})</span> : null}
                        </span>
                      ) : (
                        <Tag label="Paid in full" tone="green" />
                      )}
                    </div>
                    {money.payments.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {money.payments.map((p) => (
                          <li key={p.paymentId} className="flex flex-wrap items-center justify-between gap-2 text-caption">
                            <span>
                              <span className="font-bold tracking-wide">{p.number}</span>
                              <span className={TONE.muted}>
                                {" "}
                                · {formatDate(p.date)} · {p.amountUsd ? formatMoney(p.amountUsd, "USD") : formatMoney(p.amount, "BDT")} · {supplierMethodLabel(p.method)}
                              </span>
                            </span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 gap-1 px-2 text-caption"
                              aria-label={`Download PDF for ${p.number}`}
                              disabled={downloadVoucher.isPending}
                              onClick={() => { setError(null); downloadVoucher.mutate({ id: p.paymentId, number: p.number }) }}
                            >
                              <RiDownloadLine className="size-3.5" aria-hidden />
                              PDF
                            </Button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ) : null}

                {bill.creditNotes.length > 0 ? (
                  <div className="mt-3 space-y-2 border-t border-surface-sunken pt-3">
                    <Heading level="label">Credit notes</Heading>
                    {bill.creditNotes.map((note) => {
                      const noteTotal = note.lines.reduce((s, l) => s + Number(l.amount) + Number(l.vatAmount), 0)
                      const noteStatus = creditNoteStatus(note)
                      // Same as canApprove above: only a Super Admin ever
                      // reaches this, and they have no one above them to ask.
                      const noteCanApprove = canEdit && note.status === "DRAFT" && isSuperAdmin
                      return (
                        <div
                          key={note.id}
                          ref={(el) => {
                            rowRefs.current[note.id] = el
                          }}
                          className={flashId === note.id ? "rounded-md bg-warning-tint px-2 py-1.5" : "px-2 py-1.5"}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 text-caption">
                            <div className="min-w-0">
                              <span className="font-semibold">{formatDate(note.date)}</span>{" "}
                              <span className={TONE.muted}>{note.reason}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Tag label={noteStatus.label} tone={noteStatus.tone} />
                              <span className="font-bold">{formatMoney(noteTotal.toFixed(2), "BDT")}</span>
                              {noteCanApprove ? (
                                <RowActions
                                  actions={[
                                    {
                                      kind: "custom",
                                      label: "Approve",
                                      icon: <RiCheckLine className="size-3.5" aria-hidden />,
                                      onClick: () => { setError(null); setApprovingCn(note) },
                                    },
                                  ]}
                                />
                              ) : null}
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <div className="space-y-3">
        <Heading level="card">Supplier payments</Heading>
        {supplierPayments.length === 0 ? (
          <div className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5">
            <p className={`text-caption leading-relaxed ${TONE.muted}`}>No supplier payments recorded yet.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {supplierPayments.map((p) => {
              const reversed = p.reversedAt !== null
              const settles = p.allocations.map((a) => a.bill?.billNumber ?? billNumberOf(a.billId))
              const actions = [
                { kind: "custom" as const, label: "Download PDF", icon: <RiDownloadLine className="size-3.5" aria-hidden />, onClick: () => { setError(null); downloadVoucher.mutate({ id: p.id, number: p.number }) } },
                ...(canEdit && !reversed && isSuperAdmin
                  ? [
                      {
                        kind: "custom" as const,
                        label: "Reverse",
                        icon: <RiArrowGoBackLine className="size-3.5" aria-hidden />,
                        onClick: () => { setError(null); setReversingPayment(p); setReverseReason("") },
                      },
                    ]
                  : []),
              ]
              return (
                <li key={p.id} className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className={`min-w-0 ${reversed ? "line-through opacity-60" : ""}`}>
                      <div className="text-caption font-bold tracking-wide">{p.number}</div>
                      <div className="text-body-sm font-bold">{supplierNameOf(p.supplierId)}</div>
                      <div className={`mt-0.5 text-caption ${TONE.muted}`}>
                        {formatDate(p.date)}
                        {p.currency === "USD" && p.sourceAmount ? ` · ${formatMoney(p.sourceAmount, "USD")} at ${Number(p.fxRateToBdt).toFixed(2)}` : ""}
                        {p.reference ? ` · ${p.reference}` : ""}
                      </div>
                      <div className={`mt-0.5 text-caption ${TONE.muted}`}>
                        {supplierMethodLabel(p.paymentMethod)}
                        {p.bankName ? ` · ${p.bankName}` : ""}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      <span className="mr-2 text-body-sm font-bold">{formatMoney(p.amount, "BDT")}</span>
                      {actions.length > 0 ? <RowActions actions={actions} /> : null}
                    </div>
                  </div>

                  {reversed ? <p className={`mt-2 text-caption ${TONE.danger}`}>Reversed: {p.reversalReason}</p> : null}

                  <div className={`mt-2 border-t border-surface-sunken pt-2 text-caption ${reversed ? "line-through opacity-60" : TONE.muted}`}>
                    {settles.length > 0 ? `Settles ${settles.join(", ")}` : "Not yet matched to a bill"}
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      {addingBill ? (
        <BillDialog
          open
          onOpenChange={(open) => !open && setAddingBill(false)}
          opportunityId={opportunityId}
          productLines={productLines}
          track={track}
          onSaved={() => {
            setAddingBill(false)
            invalidate()
          }}
        />
      ) : null}

      {editingBill ? (
        <BillDialog
          open
          onOpenChange={(open) => !open && setEditingBill(null)}
          opportunityId={opportunityId}
          productLines={productLines}
          track={track}
          bill={editingBill}
          onSaved={() => {
            setEditingBill(null)
            invalidate()
          }}
        />
      ) : null}

      {fixingBill ? (
        <BillCreditNoteDialog
          open
          onOpenChange={(open) => !open && setFixingBill(null)}
          bill={fixingBill}
          onSaved={() => {
            setFixingBill(null)
            invalidate()
          }}
        />
      ) : null}

      {payingBill ? (
        <PaymentDialog
          open
          onOpenChange={(open) => !open && setPayingBill(null)}
          opportunityId={opportunityId}
          bills={bills}
          onlyBillId={payingBill.id}
          onSaved={() => {
            setPayingBill(null)
            invalidate()
          }}
        />
      ) : null}

      {paying ? (
        <PaymentDialog
          open
          onOpenChange={(open) => !open && setPaying(false)}
          opportunityId={opportunityId}
          bills={bills}
          onSaved={() => {
            setPaying(false)
            invalidate()
          }}
        />
      ) : null}

      <ConfirmDialog
        open={approvingBill !== null}
        title={`Approve bill ${approvingBill?.billNumber ?? ""}?`}
        body={
          approvingBill
            ? `When you approve it, what we owe ${approvingBill.supplier.name} is counted in the accounts, dated ${formatDate(approvingBill.date)}. After that it cannot be changed. To fix a mistake later, use "Fix this bill".`
            : ""
        }
        confirmLabel="Approve"
        pending={approve.isPending}
        onCancel={() => setApprovingBill(null)}
        onConfirm={() => approvingBill && approve.mutate(approvingBill.id)}
      />

      <ConfirmDialog
        open={approvingCn !== null}
        title="Approve this credit note?"
        body={approvingCn ? `Approving reduces what we owe the supplier on this bill, dated ${formatDate(approvingCn.date)}.` : ""}
        confirmLabel="Approve"
        pending={approveCn.isPending}
        onCancel={() => setApprovingCn(null)}
        onConfirm={() => approvingCn && approveCn.mutate(approvingCn.id)}
      />

      <AppDialogRoot open={sendingBackBill !== null} onOpenChange={(open) => !open && setSendingBackBill(null)}>
        <DialogContent fromBottom>
          <DialogHeader>
            <DialogTitle>Send back bill {sendingBackBill?.billNumber}?</DialogTitle>
            <DialogDescription>Say what needs to change. The person who prepared it will see your note.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Note" htmlFor="bill-send-back-note">
              <Textarea
                id="bill-send-back-note"
                rows={3}
                value={sendBackNote}
                onChange={(e) => setSendBackNote(e.target.value)}
                placeholder="What is wrong with this bill"
              />
            </Field>
            {error ? <FormError>{error}</FormError> : null}
          </div>
          <DialogFooter>
            <DialogActions
              pending={sendBack.isPending}
              disabled={!sendBackNote.trim()}
              submitLabel="Send back"
              onCancel={() => setSendingBackBill(null)}
              onSubmit={() => sendBack.mutate()}
            />
          </DialogFooter>
        </DialogContent>
      </AppDialogRoot>

      <AppDialogRoot open={reversingPayment !== null} onOpenChange={(open) => !open && setReversingPayment(null)}>
        <DialogContent fromBottom>
          <DialogHeader>
            <DialogTitle>Reverse this payment?</DialogTitle>
            <DialogDescription>
              {reversingPayment ? `This undoes ${formatMoney(reversingPayment.amount, "BDT")} paid on ${formatDate(reversingPayment.date)}. Say why.` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <Field label="Reason" htmlFor="pay-reverse-reason">
              <Textarea
                id="pay-reverse-reason"
                rows={2}
                value={reverseReason}
                onChange={(e) => setReverseReason(e.target.value)}
                placeholder="Why this payment is being reversed"
              />
            </Field>
            {error ? <FormError>{error}</FormError> : null}
          </div>
          <DialogFooter>
            <DialogActions
              pending={reversePayment.isPending}
              disabled={!reverseReason.trim()}
              submitLabel="Reverse"
              onCancel={() => setReversingPayment(null)}
              onSubmit={() => reversePayment.mutate()}
            />
          </DialogFooter>
        </DialogContent>
      </AppDialogRoot>
    </section>
  )
}
