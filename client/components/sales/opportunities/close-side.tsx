"use client"

import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { RiCheckLine, RiErrorWarningLine } from "@remixicon/react"

import { getOpportunityHistory } from "@/lib/api/sales/opportunities"
import { getSalesTargetYear } from "@/lib/api/sales/targets"
import { salesKeys } from "@/lib/api/sales/keys"
import { ApiError } from "@/lib/api/client"
import type { OpportunityDetail, OpportunityOverview } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { closeChecks, targetEffect } from "@/lib/close-check"
import { dayOfMoment } from "@/lib/day"
import type { Closing } from "@/components/sales/opportunities/close-dialog"
import { Panel, PanelHeading, RetryNote } from "@/components/sales/shared/panel"
import { OPPORTUNITY_STATUS_LABEL, taka } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/** What is in place and what is not, read from the Opportunity. A reminder, never a gate. */
export function BeforeYouClose({ deal, people, onOpenProducts }: { deal: OpportunityDetail; people: OpportunityOverview["people"] | undefined; onOpenProducts: () => void }) {
  const checks = closeChecks(deal, people)
  const ready = checks.filter((c) => c.ready).length
  return (
    <Panel>
      <PanelHeading title="Before you close" action={<span className="text-caption text-ink-muted tabular-nums">{ready} of {checks.length} ready</span>} />
      <ul className="grid gap-2">
        {checks.map((check) => (
          <li key={check.key} className="flex items-start gap-2 text-body-sm">
            {check.ready ? <RiCheckLine className="mt-0.5 size-4 shrink-0 text-success" aria-label="Ready" /> : <RiErrorWarningLine className="mt-0.5 size-4 shrink-0 text-warning" aria-label="Not ready" />}
            <span className="min-w-0 flex-1">{check.text}</span>
            {check.fix?.tab ? (
              <Button type="button" variant="link" onClick={onOpenProducts} className="h-auto shrink-0 p-0 text-caption font-bold">{check.fix.label}</Button>
            ) : check.fix?.account ? (
              <Link href={`/sales/accounts/${deal.salesAccountId}?tab=contacts`} className="shrink-0 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center text-caption font-bold text-action-ink underline-offset-4 hover:underline">{check.fix.label}</Link>
            ) : null}
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** The owner's target for this quarter, before and after this win. Only for people who may see that target. */
function TargetBar({ deal }: { deal: OpportunityDetail }) {
  const { accessToken } = useSession()
  // The office's quarter. A Won date in another quarter is named in the form itself.
  const [year, month] = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }).split("-").map(Number)
  const quarter = Math.floor((month - 1) / 3) + 1
  const query = useQuery({
    queryKey: salesKeys.targets(year, deal.ownerEmployeeId),
    queryFn: () => getSalesTargetYear(accessToken!, year, deal.ownerEmployeeId),
    enabled: !!accessToken,
    retry: false,
  })
  if (query.isPending) return <Skeleton className="h-8 w-full" />
  if (query.isError) {
    // Somebody else's target is not this person's to see. That is not a fault to report.
    if (query.error instanceof ApiError && query.error.status === 403) return null
    return <RetryNote onRetry={() => query.refetch()}>The target could not be loaded.</RetryNote>
  }
  const row = query.data.quarters.find((q) => q.quarter === quarter)
  const effect = row ? targetEffect(row, deal.amount) : null
  if (!row?.target) return <p className="text-caption text-ink-muted">{deal.ownerName} has no target for Q{quarter} {year}.</p>
  if (!effect) return <p className="text-caption text-ink-muted">This Opportunity has no price yet, so it adds nothing to the Q{quarter} target.</p>
  const width = (percent: number) => `${Math.min(Math.max(percent, 0), 100)}%`
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-caption">
        <span className="text-ink-muted">{deal.ownerName}, Q{quarter} {year} target {taka(row.target)}</span>
        <span className="tabular-nums"><b>{effect.now}%</b> now, <b className="text-action-ink">{effect.after}%</b> after</span>
      </div>
      <div aria-hidden className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-surface-sunken">
        <span className="absolute inset-y-0 left-0 rounded-full bg-success-line" style={{ width: width(effect.after) }} />
        <span className="absolute inset-y-0 left-0 rounded-full bg-action" style={{ width: width(effect.now) }} />
      </div>
    </div>
  )
}

const EFFECTS: Record<Closing, (deal: OpportunityDetail) => string[]> = {
  WON: (deal) => [
    "It leaves the Funnel and moves to Won Projects.",
    `The win counts for ${deal.ownerName}, on the Won date.`,
    deal.track === "SOFTWARE_DEVELOPMENT" ? "A project is made." : "A product page or a project is made, as you choose.",
  ],
  LOST: () => ["It leaves the Funnel and shows under Lost or cancelled.", "The reason is kept with it."],
  CANCELLED: () => ["It leaves the Funnel and shows under Lost or cancelled.", "The reason is kept with it."],
}

export function WhatChanges({ deal, status }: { deal: OpportunityDetail; status: Closing | null }) {
  return (
    <Panel>
      <PanelHeading title={status ? `If you mark it ${OPPORTUNITY_STATUS_LABEL[status]}` : "What changes when you close"} />
      {status ? (
        <div key={status} className="grid animate-in gap-3 duration-150 fade-in-0">
          {status === "WON" ? <TargetBar deal={deal} /> : null}
          <ul className="list-disc space-y-1 pl-5 text-body-sm">
            {EFFECTS[status](deal).map((line) => <li key={line}>{line}</li>)}
            <li>Only a Sales Admin can correct it later.</li>
          </ul>
        </div>
      ) : (
        <p className="text-body-sm text-ink-muted">Pick an outcome to see what it changes. Until then it stays in the Funnel.</p>
      )}
    </Panel>
  )
}

/** Each time the status changed, newest first, from the Opportunity's own history. */
export function StatusHistory({ deal }: { deal: OpportunityDetail }) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: salesKeys.opportunityHistory(deal.id),
    queryFn: () => getOpportunityHistory(accessToken!, deal.id),
    enabled: !!accessToken,
  })
  const rows = (query.data?.items ?? []).flatMap((item) => {
    const change = item.changes.find((c) => c.field === "status")
    return item.entity === "OPPORTUNITY" && change ? [{ id: item.id, change, by: item.changedByName, at: item.changedAt }] : []
  })
  return (
    <Panel>
      <PanelHeading title="Status history" />
      {query.isPending ? <Skeleton className="h-4 w-2/3" /> : query.isError ? (
        <RetryNote onRetry={() => query.refetch()}>The status history could not be loaded.</RetryNote>
      ) : (
        <ul className="divide-y divide-surface-sunken text-body-sm">
          {rows.map((row) => (
            <li key={row.id} className="flex items-baseline justify-between gap-3 py-2 first:pt-0">
              <span className="min-w-0">
                {row.change.before ? `${row.change.before} to ${row.change.after}` : row.change.after}
                {row.by ? <span className="block text-caption text-ink-muted">{row.by}</span> : null}
              </span>
              <span className="shrink-0 text-caption text-ink-muted tabular-nums">{dayOfMoment(row.at)}</span>
            </li>
          ))}
          {query.data.truncated ? null : (
            <li className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0">
              <span>Opened as Ongoing</span>
              <span className="shrink-0 text-caption text-ink-muted tabular-nums">{dayOfMoment(deal.createdAt)}</span>
            </li>
          )}
        </ul>
      )}
    </Panel>
  )
}
