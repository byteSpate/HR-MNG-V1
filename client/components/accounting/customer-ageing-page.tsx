"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useMutation, useQuery } from "@tanstack/react-query"
import { RiFileDownloadLine } from "@remixicon/react"

import { downloadCustomerStatementPdf, getCustomerAgeing, getCustomerStatement, getCustomerTieOut } from "@/lib/api/receivables"
import { useSession } from "@/lib/auth/session-context"
import type { AgeingBucket, CustomerAgeingRow, CustomerStatement } from "@/lib/api/types"
import { formatMoney } from "@/lib/money"
import { downloadBlob } from "@/components/payroll/payroll-shared"
import { PageHeader } from "@/components/dashboard/page-header"
import { Field, PanelAlert, PanelTable, TONE } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { Tone } from "@/components/dashboard/types"
import type { TableCell } from "@/components/dashboard/types"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { dialogWidthClass } from "@/components/ds/dialog-sizes"

const BUCKET_TONE: Record<AgeingBucket, Tone> = {
  "Not due": "neutral",
  "1-30": "yellow",
  "31-60": "yellow",
  "61-90": "red",
  "Over 90": "red",
}
const BUCKETS: AgeingBucket[] = ["Not due", "1-30", "31-60", "61-90", "Over 90"]

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
}
function bucketLabel(b: AgeingBucket): string {
  return b === "Not due" || b === "Over 90" ? b : `${b} days`
}
function firstOfMonth(): string {
  const d = new Date()
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString().slice(0, 10)
}
function today(): string {
  return new Date().toISOString().slice(0, 10)
}
function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")
}

export function CustomerAgeingPage() {
  const { accessToken } = useSession()
  const pathname = usePathname()
  // The deal money page lives at <base>/accounting/deals/{dealId}, a sibling
  // of this page's own <base>/accounting/customer-ageing, not a child of it
  // — so the link is built by swapping the trailing segment. Preserves
  // whichever of /finance/accounting or /admin/accounting this is mounted under.
  const dealsBase = pathname.replace(/\/customer-ageing$/, "/deals")
  const [statementFor, setStatementFor] = useState<{ id: string; legalName: string } | null>(null)

  const ageing = useQuery({
    queryKey: ["customer-ageing"],
    queryFn: () => getCustomerAgeing(accessToken!),
    enabled: Boolean(accessToken),
  })
  const tieOut = useQuery({
    queryKey: ["customer-tie-out"],
    queryFn: () => getCustomerTieOut(accessToken!),
    enabled: Boolean(accessToken),
  })

  const data: CustomerAgeingRow[] = ageing.data ?? []
  const totals = BUCKETS.map((bucket) => ({
    bucket,
    amount: data.filter((r) => r.bucket === bucket).reduce((s, r) => s + Number(r.outstanding), 0),
  }))

  const rows: TableCell[][] = data.map((r) => [
    { text: r.customerName, weight: 600 },
    { text: r.label },
    {
      node: r.dealId ? (
        <Link href={`${dealsBase}/${r.dealId}`} className="cursor-pointer font-semibold text-ink-body hover:underline">
          {r.dealSerial ?? "—"}
        </Link>
      ) : (
        r.dealSerial ?? "—"
      ),
    },
    { text: formatDate(r.dueDate) },
    { text: formatMoney(r.outstanding, "BDT") },
    { node: <Tag label={bucketLabel(r.bucket)} tone={BUCKET_TONE[r.bucket]} /> },
    {
      node: (
        <Button
          type="button"
          variant="ghost"
          className="h-auto rounded-md px-2 py-1 text-caption font-semibold text-ink-muted hover:bg-surface-hover hover:text-ink-body"
          onClick={() => setStatementFor({ id: r.customerId, legalName: r.customerName })}
        >
          <RiFileDownloadLine className="size-3.5" aria-hidden />
          Statement
        </Button>
      ),
    },
  ])

  return (
    <div className="space-y-4">
      <PageHeader
        kicker="Accounting"
        title="Customer ageing"
        sub="What customers still owe us, by how far past the due date each one is."
      />

      {tieOut.data && !tieOut.data.ties ? (
        <PanelAlert>
          The total here does not match account 1220 in the ledger ({formatMoney(tieOut.data.subledgerTotal, "BDT")} here,{" "}
          {formatMoney(tieOut.data.glBalance, "BDT")} in the ledger). Something was entered outside this page. Ask Finance to
          check.
        </PanelAlert>
      ) : null}
      {tieOut.data?.ties ? (
        <p className={`text-caption ${TONE.muted}`}>
          The invoices below add up to {formatMoney(tieOut.data.subledgerTotal, "BDT")}, the same as account 1220 in the ledger.
        </p>
      ) : null}

      {ageing.isSuccess && data.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {totals.map((t) => (
            <div key={t.bucket} className="rounded-md border border-line bg-surface px-4 py-3">
              <div className={`text-caption font-bold tracking-wide uppercase ${TONE.muted}`}>{bucketLabel(t.bucket)}</div>
              <div className="font-heading mt-1 text-lead font-bold tabular-nums">
                {t.amount > 0 ? formatMoney(t.amount.toFixed(2), "BDT") : "—"}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <PanelTable
        cols="1.4fr 1.3fr 0.9fr 0.9fr 1fr 0.9fr 0.9fr"
        headers={["Customer", "What", "Opportunity", "Due", "Owed", "Overdue", ""]}
        rows={rows}
        isLoading={ageing.isPending}
        isError={ageing.isError}
        onRetry={() => ageing.refetch()}
        emptyTitle="Nothing is owed by customers"
        emptyBody="Every approved invoice has been paid or credited in full. A draft invoice does not appear here until it is approved."
        onEmptyAction={() => ageing.refetch()}
      />

      {statementFor ? (
        <StatementDialog customer={statementFor} onClose={() => setStatementFor(null)} />
      ) : null}
    </div>
  )
}

function StatementDialog({
  customer,
  onClose,
}: {
  customer: { id: string; legalName: string }
  onClose: () => void
}) {
  const { accessToken } = useSession()
  const [from, setFrom] = useState(firstOfMonth())
  const [to, setTo] = useState(today())
  const [error, setError] = useState<string | null>(null)

  const statement = useQuery({
    queryKey: ["customer-statement", customer.id, from, to],
    queryFn: () => getCustomerStatement(accessToken!, customer.id, { from, to }),
    enabled: Boolean(accessToken) && Boolean(from) && Boolean(to),
  })

  const download = useMutation({
    mutationFn: () => downloadCustomerStatementPdf(accessToken!, customer.id, { from, to }),
    onSuccess: (blob) => downloadBlob(blob, `statement-${slugify(customer.legalName)}-${to}.pdf`),
    onError: () => setError("Could not download the statement. Please try again."),
  })

  const s: CustomerStatement | undefined = statement.data

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className={dialogWidthClass("lg")}>
        <DialogHeader>
          <DialogTitle>Statement · {customer.legalName}</DialogTitle>
          <DialogDescription>Everything owed and paid in the period, with a running balance.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" htmlFor="stmt-from">
              <Input id="stmt-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            </Field>
            <Field label="To" htmlFor="stmt-to">
              <Input id="stmt-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            </Field>
          </div>

          {error ? <PanelAlert onDismiss={() => setError(null)}>{error}</PanelAlert> : null}

          {statement.isPending ? (
            <p className={`text-caption ${TONE.muted}`}>Loading…</p>
          ) : statement.isError ? (
            <PanelAlert>This statement could not be loaded.</PanelAlert>
          ) : s ? (
            <div className="max-h-[40vh] overflow-y-auto rounded-md border border-line">
              <table className="w-full text-caption">
                <thead>
                  <tr className="border-b border-line text-left text-caption font-bold tracking-wide text-ink-muted uppercase">
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">What</th>
                    <th className="px-3 py-2 text-right">Owed</th>
                    <th className="px-3 py-2 text-right">Paid</th>
                    <th className="px-3 py-2 text-right">Balance</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="border-b border-surface-sunken">
                    <td className="px-3 py-2" colSpan={4}>Opening balance</td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatMoney(s.openingBalance, "BDT")}</td>
                  </tr>
                  {s.entries.length === 0 ? (
                    <tr>
                      <td className="px-3 py-4 text-center text-caption" colSpan={5} style={{ color: "var(--color-ink-muted)" }}>
                        No invoices, receipts or credit notes in this period.
                      </td>
                    </tr>
                  ) : (
                    s.entries.map((e, i) => (
                      <tr key={i} className="border-b border-surface-sunken last:border-b-0">
                        <td className="px-3 py-2">{formatDate(e.date)}</td>
                        <td className="px-3 py-2">{e.reference}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{e.debit ? formatMoney(e.debit, "BDT") : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{e.credit ? formatMoney(e.credit, "BDT") : "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">{formatMoney(e.balance, "BDT")}</td>
                      </tr>
                    ))
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-ink">
                    <td className="px-3 py-2 font-bold" colSpan={4}>Closing balance</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{formatMoney(s.closingBalance, "BDT")}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose} className="h-auto rounded-md px-3.5 py-2 text-caption font-bold text-ink-muted hover:bg-surface-hover hover:text-ink-body">
            Close
          </Button>
          <Button
            type="button"
            disabled={download.isPending}
            onClick={() => download.mutate()}
            className="h-auto rounded-md bg-action px-3.5 py-2 text-caption font-bold text-on-dark hover:bg-action-hover"
          >
            {download.isPending ? "Preparing…" : "Download PDF"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
