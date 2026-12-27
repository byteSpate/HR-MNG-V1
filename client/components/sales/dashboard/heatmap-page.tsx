"use client"

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { RiArrowDownSLine } from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { Text } from "@/components/ds/text"
import { FOCUS, Legend, Segments } from "@/components/sales/dashboard/charts"
import { PartState, PersonPicker, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { Skeleton } from "@/components/ui/skeleton"
import { getHeatmapOverview } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { HeatmapOverviewAccount, HeatmapOverviewProduct } from "@/lib/api/types"
import { checkedLine, COLOUR } from "@/lib/heatmap"
import { byGroup } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

const FILL = {
  GREEN: "bg-success text-on-dark",
  RED: "bg-chart-lost text-ink",
  GREY: "bg-ink-faint text-ink",
} as const

type Counts = { green: number; red: number; notChecked: number }

/** Always the full width: each product has the same accounts, so the parts are shares of one whole. */
function ColourBar({ counts, className }: { counts: Counts; className?: string }) {
  const total = counts.green + counts.red + counts.notChecked
  if (total === 0) return <span className="text-body-sm text-ink-muted">No accounts</span>
  return (
    <Segments
      total={total}
      className={className}
      parts={[
        { value: counts.green, fill: FILL.GREEN, label: "Green" },
        { value: counts.red, fill: FILL.RED, label: "Red" },
        { value: counts.notChecked, fill: FILL.GREY, label: "not checked" },
      ]}
    />
  )
}

/** A line that opens. On a phone the bar goes under the name. */
function OpenLine({ name, isOpen, onToggle, bar, className }: {
  name: string
  isOpen: boolean
  onToggle: () => void
  bar: ReactNode
  className: string
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={isOpen}
      className={cn(
        "grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 text-left hover:bg-surface-subtle md:grid-cols-[16rem_minmax(0,1fr)_auto]",
        className,
        FOCUS,
      )}
    >
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
      <RiArrowDownSLine
        className={cn("size-5 text-ink-muted transition-transform motion-reduce:transition-none md:order-last", isOpen && "rotate-180")}
        aria-hidden
      />
      <span className="col-span-2 min-w-0 md:col-span-1">{bar}</span>
    </button>
  )
}

function AccountList({ colour, accounts }: { colour: "GREEN" | "RED"; accounts: HeatmapOverviewAccount[] }) {
  return (
    <div className="min-w-0">
      <p className="mb-1 flex items-center gap-1.5 text-body-sm font-semibold">
        <span className={cn("size-2.5 rounded-sm", FILL[colour])} aria-hidden />
        {COLOUR[colour].lane}
        <span className="font-normal text-ink-muted">{accounts.length}</span>
      </p>
      {accounts.length === 0 ? (
        <Text variant="muted">No accounts.</Text>
      ) : (
        <ul className="text-body-sm">
          {accounts.map((a) => (
            <li key={a.id}>
              <Link
                href={`/sales/accounts/${a.id}`}
                className={cn("inline-flex items-center rounded-sm py-0.5 text-ink-soft [overflow-wrap:anywhere] hover:underline pointer-coarse:min-h-11", FOCUS)}
              >
                {a.name}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function ProductLine({ product }: { product: HeatmapOverviewProduct }) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <li>
      <OpenLine
        name={product.title}
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
        bar={<ColourBar counts={product} className="h-5" />}
        className="min-h-11 py-2 text-body-sm font-medium"
      />
      {isOpen ? (
        <div className="mb-3 grid gap-4 rounded-md bg-surface-subtle px-4 py-3 sm:grid-cols-3">
          <AccountList colour="GREEN" accounts={product.greenAccounts} />
          <AccountList colour="RED" accounts={product.redAccounts} />
          <div>
            <p className="mb-1 flex items-center gap-1.5 text-body-sm font-semibold">
              <span className={cn("size-2.5 rounded-sm", FILL.GREY)} aria-hidden />
              {COLOUR.GREY.lane}
              <span className="font-normal text-ink-muted">{product.notChecked}</span>
            </p>
            <Text variant="muted">Open an account and use its Heatmap tab to check it.</Text>
          </div>
        </div>
      ) : null}
    </li>
  )
}

function GroupCard({ group, startsOpen }: { group: ReturnType<typeof byGroup>[number]; startsOpen: boolean }) {
  const [isOpen, setIsOpen] = useState(startsOpen)
  return (
    <section className="overflow-hidden rounded-md border border-line bg-surface">
      <OpenLine
        name={group.title}
        isOpen={isOpen}
        onToggle={() => setIsOpen(!isOpen)}
        bar={<ColourBar counts={group} />}
        className="min-h-14 px-4 py-3 text-lead font-semibold sm:px-5"
      />
      {isOpen ? (
        <ul className="divide-y divide-line border-t border-line px-4 sm:px-5">
          {group.products.map((product) => <ProductLine key={product.id} product={product} />)}
        </ul>
      ) : null}
    </section>
  )
}

/**
 * The Heatmap page of the Overview (owner, 2026-10-18): how many accounts are
 * Green, Red or not checked. Groups first (owner, 2026-12-27): a group opens its
 * products, and a product opens its accounts, each a link.
 */
export function HeatmapPage() {
  const { accessToken, employeeId, isReady } = useOverviewScope()
  const query = useQuery({
    queryKey: salesKeys.heatmapOverview(employeeId),
    queryFn: () => getHeatmapOverview(accessToken!, employeeId),
    enabled: isReady,
  })
  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Heatmap"
        sub={query.data ? `Where we can offer each product. ${checkedLine(query.data)}.`.replace("..", ".") : "Where we can offer each product."}
        aside={<PersonPicker />}
      />
      <PartState query={query} loading={<Skeleton className="h-64 w-full" />}>
        {({ products }) =>
          products.length === 0 ? (
            <div className="rounded-md border border-line bg-surface px-4 py-4">
              <Text variant="muted">The heatmap list is empty. A Sales Admin can add products in Sales Settings.</Text>
            </div>
          ) : (
            <div className="space-y-3">
              <Legend
                items={[
                  { fill: FILL.GREEN, label: `Green: ${COLOUR.GREEN.lane.toLowerCase()}` },
                  { fill: FILL.RED, label: `Red: ${COLOUR.RED.lane.toLowerCase()}` },
                  { fill: FILL.GREY, label: COLOUR.GREY.lane },
                ]}
              />
              {byGroup(products).map((group, i) => <GroupCard key={group.title} group={group} startsOpen={i === 0} />)}
              <Text variant="muted">Press a group to see its products. Press a product to see its accounts.</Text>
            </div>
          )
        }
      </PartState>
    </>
  )
}
