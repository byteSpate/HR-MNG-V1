"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { PanelAlert, PanelNotice, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import { getKpiSalesTarget, keepKpiTarget } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { draftAmount, salesTargetText, takaText } from "@/lib/kpi"

/** The target on the Sales overview for this scorecard's dates. HR only: the server refuses everybody else. */
function useSalesTarget(scorecardId: string, enabled = true) {
  const { accessToken } = useSession()
  return useQuery({
    queryKey: [KPI_KEY, "sales-target", scorecardId],
    queryFn: () => getKpiSalesTarget(accessToken!, scorecardId),
    enabled: enabled && !!accessToken,
  })
}

/** Under the target field of "Value of deals won". It fills the field only when HR presses the button. */
export function SalesTargetHint({
  scorecardId,
  target,
  onUse,
}: {
  scorecardId: string
  target: string
  onUse: (amount: string) => void
}) {
  const { data, isError, refetch } = useSalesTarget(scorecardId)
  if (isError) {
    return (
      <div className="flex flex-wrap items-center gap-3 text-caption text-ink-muted">
        The Sales target did not load.
        <Button variant="outline" size="sm" onClick={() => refetch()}>Try again</Button>
      </div>
    )
  }
  if (!data) return <p className="text-caption text-ink-muted">Reading the Sales target…</p>
  const amount = data.suggested === null ? null : draftAmount(data.suggested)
  return (
    <div className="flex flex-wrap items-center gap-3 text-caption text-ink-muted" aria-live="polite">
      <span className="max-w-[68ch]">{salesTargetText(data)}</span>
      {amount !== null && amount !== target.trim() ? (
        <Button variant="outline" size="sm" onClick={() => onUse(amount)}>Use this amount</Button>
      ) : null}
    </div>
  )
}

/** Sales changed its target after HR saved the KPIs. The KPI stays as it is until HR decides. */
export function SalesTargetChanged({ scorecardId, onChange }: { scorecardId: string; onChange: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const { data } = useSalesTarget(scorecardId)
  const changed = data?.changed
  const keep = useMutation({
    mutationFn: () => keepKpiTarget(accessToken!, scorecardId, changed!.now),
    // Also after a refusal: it means that the amount on this page is old.
    onSettled: () => queryClient.invalidateQueries({ queryKey: [KPI_KEY, "sales-target", scorecardId] }),
  })
  if (!changed) return null
  const words = (amount: string | null) => (amount === null ? "no target" : takaText(amount))
  return (
    <div className="mb-4 space-y-3">
      <PanelNotice>
        Sales changed its target for these dates from {words(changed.before)} to {words(changed.now)}. The KPI target did not
        change. Choose what to do.
        <span className="mt-2 flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={keep.isPending} onClick={onChange}>Change KPIs</Button>
          <Button variant="outline" size="sm" disabled={keep.isPending} onClick={() => keep.mutate()}>
            {keep.isPending ? "Saving…" : "Keep the KPI target"}
          </Button>
        </span>
      </PanelNotice>
      {keep.isError ? <PanelAlert>{toMessage(keep.error)}</PanelAlert> : null}
    </div>
  )
}
