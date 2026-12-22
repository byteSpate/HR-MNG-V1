"use client"

import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { PanelNotice, PanelTable } from "@/components/dashboard/record-kit"
import { AppDialog } from "@/components/ds/app-dialog"
import { Text } from "@/components/ds/text"
import { getLineEvidence, type KpiEvidenceDeal, type KpiResultLine } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { changedCount, dayLabel } from "@/lib/kpi"

function DealCell({ deal }: { deal: KpiEvidenceDeal }) {
  if (!deal.names) return <Text variant="muted">{deal.serial}</Text>
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Link href={`/sales/opportunities/${deal.opportunityId}`} className="text-body-sm font-semibold underline underline-offset-2">
        {deal.names.deal}
      </Link>
      <Text variant="muted">{deal.serial}</Text>
    </div>
  )
}

/** The deals that make one number. Mount it only while it is open. */
export function EvidenceDialog({ scorecardId, line, onClose }: { scorecardId: string; line: KpiResultLine; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [KPI_KEY, "evidence", scorecardId, line.id],
    queryFn: () => getLineEvidence(accessToken!, scorecardId, line.id),
    enabled: !!accessToken,
    // Always the deals as they are now, never a list kept from before.
    staleTime: 0,
    gcTime: 0,
  })
  const deals = query.data?.deals ?? []
  const changed = query.data ? changedCount(line.result.evidenceCount ?? 0, query.data.total) : null

  function close() {
    // The page behind still shows the old number, so read it again.
    if (changed) queryClient.invalidateQueries({ queryKey: [KPI_KEY] })
    onClose()
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && close()}
      size="lg"
      title={line.title}
      description={
        query.data
          ? `${query.data.total} won ${query.data.total === 1 ? "deal" : "deals"} counted in this period.`
          : "The won deals that are counted in this period."
      }
    >
      <div className="space-y-3">
        {changed ? <PanelNotice>{changed}</PanelNotice> : null}
        <PanelTable
          cols="1.6fr 1.4fr 0.8fr"
          headers={["Deal", "Customer", "Won on"]}
          rows={deals.map((deal) => [
            { node: <DealCell deal={deal} /> },
            { text: deal.names?.customer ?? "Hidden" },
            { text: dayLabel(deal.wonOn) },
          ])}
          isLoading={query.isPending}
          isError={query.isError}
          onRetry={() => query.refetch()}
          emptyTitle="No won deals"
          emptyBody="No deal is counted for this KPI now."
        />
        {deals.some((deal) => !deal.names) ? (
          <Text variant="muted">
            Some names are hidden, because you cannot open those deals in the Sales Hub. Use the deal number to ask a Sales Admin.
          </Text>
        ) : null}
      </div>
    </AppDialog>
  )
}
