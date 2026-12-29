"use client"

import Link from "next/link"
import { useQuery, useQueryClient } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { PanelNotice, PanelTable } from "@/components/dashboard/record-kit"
import type { TableCell } from "@/components/dashboard/types"
import { useGuide } from "@/components/guide/guide-provider"
import { AppDialog } from "@/components/ds/app-dialog"
import { Text } from "@/components/ds/text"
import { getLineEvidence, type KpiEvidenceItem, type KpiResultLine } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { changedCount, dayLabel, evidenceWords, takaText } from "@/lib/kpi"

function NameCell({ item }: { item: KpiEvidenceItem }) {
  if (!item.names) return <Text variant="muted">{item.serial ?? "Hidden"}</Text>
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      {/* Only a deal has a number, and only a deal has a page of its own. */}
      {item.serial ? (
        <>
          <Link href={`/sales/opportunities/${item.id}`} className="text-body-sm font-semibold underline underline-offset-2">
            {item.names.title}
          </Link>
          <Text variant="muted">{item.serial}</Text>
        </>
      ) : (
        <Text variant="small" className="font-semibold">{item.names.title}</Text>
      )}
    </div>
  )
}

function onTimeCell(item: KpiEvidenceItem): TableCell {
  if (!item.doneOn) return { tag: "Not done", tone: "red" }
  return item.counted ? { tag: "On time", tone: "green" } : { text: "Late", sub: `Done on ${dayLabel(item.doneOn)}` }
}

function valueCell(item: KpiEvidenceItem): TableCell {
  if (!item.names) return { text: "Hidden" }
  return { text: item.amount ? takaText(item.amount) : "No price yet" }
}

/** The records that make one number. Mount it only while it is open. */
export function EvidenceDialog({ scorecardId, line, onClose }: { scorecardId: string; line: KpiResultLine; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const guide = useGuide()
  const query = useQuery({
    queryKey: [KPI_KEY, "evidence", scorecardId, line.id],
    queryFn: () => getLineEvidence(accessToken!, scorecardId, line.id),
    enabled: !!accessToken,
    // Always the records as they are now, never a list kept from before.
    staleTime: 0,
    gcTime: 0,
  })
  const { data } = query
  const words = evidenceWords(line.metricKey)
  const since = line.countFrom ? `from ${dayLabel(line.countFrom)}` : "in this period"
  const isRate = line.kind === "RATE"
  const isMoney = data?.amount !== undefined
  const items = data?.items ?? []
  const changed = data
    ? (changedCount(line.result.evidenceCount ?? 0, data.total) ?? changedCount(line.result.share?.part ?? data.counted, data.counted))
    : null

  function close() {
    if (data) guide?.done("proof")
    // The page behind still shows the old number, so read it again.
    if (changed) queryClient.invalidateQueries({ queryKey: [KPI_KEY] })
    onClose()
  }

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && close()}
      size="lg"
      guide={data ? "proof-window" : undefined}
      title={line.title}
      description={
        !data
          ? `The ${words.many} that are counted ${since}.`
          : isRate
            ? `${data.counted} of ${data.total} ${data.total === 1 ? words.one : words.many} on time ${since}.`
            : `${data.total} ${data.total === 1 ? words.one : words.many} counted ${since}.${isMoney ? ` Total: ${takaText(data.amount!)}.` : ""}`
      }
    >
      <div className="space-y-3">
        {changed ? <PanelNotice>{changed}</PanelNotice> : null}
        <PanelTable
          cols={isRate || isMoney ? "1.6fr 1.2fr 0.8fr 0.9fr" : "1.6fr 1.4fr 0.8fr"}
          headers={[words.name, "Customer", words.day, ...(isRate ? ["Result"] : isMoney ? ["Value"] : [])]}
          rows={items.map((item) => [
            { node: <NameCell item={item} /> },
            { text: item.names?.customer ?? "Hidden" },
            { text: dayLabel(item.on) },
            ...(isRate ? [onTimeCell(item)] : isMoney ? [valueCell(item)] : []),
          ])}
          isLoading={query.isPending}
          isError={query.isError}
          onRetry={() => query.refetch()}
          emptyTitle={`No ${words.many}`}
          emptyBody="Nothing is counted for this KPI now."
        />
        {items.some((item) => !item.names) ? (
          <Text variant="muted">
            Some names {isMoney ? "and prices " : ""}are hidden, because you cannot open those records in the Sales Hub. Ask a Sales Admin if you need them.
          </Text>
        ) : null}
      </div>
    </AppDialog>
  )
}
