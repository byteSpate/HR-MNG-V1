"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { RiArrowDownSLine } from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Tag } from "@/components/dashboard/tag"
import type { Tone } from "@/components/dashboard/types"
import { Heading } from "@/components/ds/heading"
import { Text } from "@/components/ds/text"
import { ExportMenu } from "@/components/import-export/export-menu"
import { ChartCard, FOCUS } from "@/components/sales/dashboard/charts"
import { PartState } from "@/components/sales/dashboard/overview-shared"
import { invoiceDay } from "@/components/sales/payments/payments-table"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { listPayments } from "@/lib/api/sales/payments"
import { salesKeys } from "@/lib/api/sales/keys"
import type { PaymentRow } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { officeDay } from "@/lib/product-delivery"
import { paymentMethodLabel } from "@/lib/receipt-method"
import { daysLate, lakh, lateBuckets, plural, shareOf } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

const BUCKET_FILL = ["bg-chart-likely", "bg-chart-carried", "bg-chart-software", "bg-danger"]

/** To the paisa, grouped in lakh so it reads like the totals above it: ৳3,00,000.00. */
const exact = (amount: string) =>
  `৳${Number(amount).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const SORTS = {
  due: { label: "Oldest due date", by: (a: PaymentRow, b: PaymentRow) => a.dueDate.localeCompare(b.dueDate) },
  balance: { label: "Most money owed", by: (a: PaymentRow, b: PaymentRow) => Number(b.balance) - Number(a.balance) },
  account: { label: "Account name", by: (a: PaymentRow, b: PaymentRow) => a.accountName.localeCompare(b.accountName) },
}
type SortKey = keyof typeof SORTS

function lateTag(row: PaymentRow, today: string): { label: string; tone: Tone } {
  const late = daysLate(row.dueDate, today)
  if (late === 0) return { label: `Due ${invoiceDay(row.dueDate)}`, tone: "neutral" }
  return { label: `${plural(late, "day")} late`, tone: late > 30 ? "red" : "yellow" }
}

function InvoiceLine({ row, today }: { row: PaymentRow; today: string }) {
  const [isOpen, setIsOpen] = useState(false)
  const tag = lateTag(row, today)
  return (
    <li>
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className={cn("grid w-full gap-x-6 gap-y-2 px-4 py-3 text-left hover:bg-surface-subtle sm:px-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-center", FOCUS)}
      >
        <span className="min-w-0">
          <span className="block text-body font-semibold [overflow-wrap:anywhere]">{row.accountName}</span>
          <span className="block text-body-sm text-ink-muted [overflow-wrap:anywhere]">{row.invoiceNumber}, {row.opportunityName}</span>
        </span>
        <span className="min-w-0 space-y-1">
          <span aria-hidden className="block h-3 overflow-hidden rounded-sm bg-surface-sunken">
            <span className="block h-full bg-success" style={{ width: `${shareOf(Number(row.received), Number(row.invoiceTotal))}%` }} />
          </span>
          <span className="block text-caption text-ink-muted tabular-nums">
            {Number(row.received) > 0
              ? `${exact(row.received)} of ${exact(row.invoiceTotal)} paid`
              : `Nothing paid yet of ${exact(row.invoiceTotal)}`}
          </span>
        </span>
        <span className="flex items-center justify-between gap-3 lg:w-80 lg:justify-end">
          <Tag label={tag.label} tone={tag.tone} />
          <span className="flex items-center gap-2">
            <span className="text-body font-bold tabular-nums">{exact(row.balance)}</span>
            <RiArrowDownSLine
              className={cn("size-5 text-ink-muted transition-transform motion-reduce:transition-none", isOpen && "rotate-180")}
              aria-hidden
            />
          </span>
        </span>
      </button>
      {isOpen ? (
        <div className="mx-4 mb-3 space-y-2 rounded-md bg-surface-subtle px-4 py-3 text-body-sm sm:mx-5">
          <p className="text-ink-muted">Invoice date {invoiceDay(row.date)}. Due date {invoiceDay(row.dueDate)}.</p>
          {row.receipts.length === 0 ? (
            <p>No payment received yet.</p>
          ) : (
            <ul className="space-y-1">
              {row.receipts.map((receipt) => (
                <li key={`${receipt.number}-${receipt.date}`} className="flex flex-wrap gap-x-3">
                  <span className="font-semibold">{receipt.number}</span>
                  <span>{invoiceDay(receipt.date)}</span>
                  <span className="text-ink-muted">{paymentMethodLabel(receipt.method as never)}</span>
                  <span className="tabular-nums">{exact(receipt.amount)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex flex-wrap gap-x-4">
            <Link href={`/sales/accounts/${row.accountId}`} className={cn("inline-flex items-center rounded-sm font-semibold hover:underline pointer-coarse:min-h-11", FOCUS)}>Open the account</Link>
            <Link href={`/sales/opportunities/${row.opportunityId}`} className={cn("inline-flex items-center rounded-sm font-semibold hover:underline pointer-coarse:min-h-11", FOCUS)}>Open the Opportunity</Link>
          </p>
        </div>
      ) : null}
    </li>
  )
}

function Owed({ rows, total }: { rows: PaymentRow[]; total: string }) {
  const today = officeDay()
  const [picked, setPicked] = useState<number | null>(null)
  const [sort, setSort] = useState<SortKey>("due")
  const buckets = lateBuckets(rows, today)
  const max = Math.max(...buckets.map((bucket) => bucket.balance))
  const late = buckets.slice(1).reduce((n, bucket) => n + bucket.balance, 0)
  const shown = [...(picked === null ? rows : buckets[picked].rows)].sort(SORTS[sort].by)
  return (
    <div className="space-y-6">
      <ChartCard title="Money customers still owe" sub="Press a bar to see only those invoices">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="font-heading text-display font-bold tabular-nums">{lakh(total)}</span>
          <span className="text-body-sm text-ink-muted">
            on {plural(rows.length, "invoice")}. {late > 0 ? `${lakh(late)} of it is late.` : "None of it is late."}
          </span>
        </p>
        <ul className="space-y-1">
          {buckets.map((bucket, i) => {
            const isEmpty = bucket.rows.length === 0
            return (
              <li key={bucket.name}>
                <button
                  type="button"
                  disabled={isEmpty}
                  aria-pressed={picked === i}
                  onClick={() => setPicked(picked === i ? null : i)}
                  className={cn("-mx-2 block w-[calc(100%+1rem)] space-y-1.5 rounded-md px-2 py-2 text-left", !isEmpty && "hover:bg-surface-subtle", picked === i && "bg-surface-sunken", FOCUS)}
                >
                  <span className="flex flex-wrap justify-between gap-x-3 text-body-sm">
                    <span>
                      <span className="font-semibold">{bucket.name}</span>{" "}
                      <span className="text-ink-muted">{isEmpty ? "no invoices" : plural(bucket.rows.length, "invoice")}</span>
                    </span>
                    <span className="font-bold tabular-nums">{isEmpty ? "None" : lakh(bucket.balance)}</span>
                  </span>
                  {isEmpty ? null : (
                    <span aria-hidden className="block h-4">
                      <span className={cn("block h-full rounded-r-sm", BUCKET_FILL[i])} style={{ width: `${shareOf(bucket.balance, max)}%` }} />
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      </ChartCard>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Heading level="section">{picked === null ? "All unpaid invoices" : buckets[picked].name}</Heading>
          <div className="flex flex-wrap items-center gap-2">
            {picked !== null ? <Button variant="outline" onClick={() => setPicked(null)}>Show all invoices</Button> : null}
            <Select value={sort} onValueChange={(next) => setSort((next as SortKey) ?? "due")}>
              <SelectTrigger aria-label="Sort the invoices" className="min-w-44">
                <SelectValue>{(key: SortKey) => SORTS[key].label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {Object.entries(SORTS).map(([key, { label }]) => <SelectItem key={key} value={key}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
            {/* The file always holds every unpaid invoice, so it is not offered over a shorter list. */}
            {picked === null ? (
              <ExportMenu basePath="/api/sales/payments" fileName="payments" params={{ open: "true" }} formats={["csv", "pdf"]} />
            ) : null}
          </div>
        </div>
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-surface">
          {shown.map((row) => <InvoiceLine key={row.invoiceId} row={row} today={today} />)}
        </ul>
      </section>
    </div>
  )
}

/** Sales Admins and Super Admins only (owner, 2026-10-18). The server refuses everybody else. */
export function PaymentsPage() {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: salesKeys.payments({ open: true }),
    queryFn: () => listPayments(accessToken!, { open: true }),
    enabled: !!accessToken,
  })
  return (
    <>
      <PageHeader kicker="Sales" title="Payments" sub="Every invoice that is not fully paid yet." />
      <PartState query={query}>
        {({ rows, totals }) =>
          rows.length === 0 ? (
            <div className="rounded-md border border-line bg-surface px-4 py-4">
              <Text variant="muted">Every approved invoice is fully paid.</Text>
            </div>
          ) : (
            <Owed rows={rows} total={totals.balance} />
          )
        }
      </PartState>
    </>
  )
}
