"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiDeleteBinLine, RiPencilLine } from "@remixicon/react"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { ScorecardEditor } from "@/components/kpi/scorecard-editor"
import { ScorecardResult } from "@/components/kpi/scorecard-result"
import { SalesTargetChanged } from "@/components/kpi/sales-target"
import { StartHere } from "@/components/guide/start-here"
import { PageHeader } from "@/components/dashboard/page-header"
import { ConfirmDeleteDialog, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { BackLink } from "@/components/sales/shared/back-link"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { deleteScorecard, getScorecardResult, listKpiMetrics } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { REFERENCE_STALE_MS } from "@/lib/query/default-options"
import { cardStates } from "@/lib/guides/kpi-states"
import { FILL } from "@/lib/design/fills"
import { periodLabel } from "@/lib/kpi"
import { cn } from "@/lib/utils"

/** One person's scorecard. HR can change it (`canEdit`); a manager can only read it. */
export function ScorecardPage({ id, backHref, canEdit }: { id: string; backHref: string; canEdit: boolean }) {
  const { accessToken, user, status } = useSession()
  const isAuthed = status === "authenticated" && !!accessToken
  const router = useRouter()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  const query = useQuery({ queryKey: [KPI_KEY, "result", id], queryFn: () => getScorecardResult(accessToken!, id), enabled: isAuthed })
  const metrics = useQuery({
    queryKey: [KPI_KEY, "metrics"],
    queryFn: () => listKpiMetrics(accessToken!),
    enabled: isAuthed && canEdit,
    staleTime: REFERENCE_STALE_MS,
  })
  const card = query.data
  const refresh = () => queryClient.invalidateQueries({ queryKey: [KPI_KEY] })

  const remove = useMutation({
    mutationFn: () => deleteScorecard(accessToken!, id),
    onSuccess: () => {
      router.replace(`${backHref}?period=${card!.period.id}`)
      queryClient.removeQueries({ queryKey: [KPI_KEY, "result", id] })
      refresh()
    },
    onSettled: () => setDeleting(false),
  })

  const loadError = query.error ?? (canEdit ? metrics.error : null)
  if (loadError) {
    return (
      <div className="space-y-3 pt-5">
        <BackLink href={backHref} label="All scorecards" />
        <PanelAlert>{toMessage(loadError)}</PanelAlert>
        <Button variant="outline" onClick={() => { query.refetch(); if (canEdit) metrics.refetch() }}>Try again</Button>
      </div>
    )
  }
  if (!card || (canEdit && !metrics.data)) return <Skeleton className="mt-5 h-96 w-full" />

  const isDraft = card.status === "DRAFT"
  // The server refuses this too. Here it only stops a button that cannot work.
  const isOwn = !!user?.employeeCode && user.employeeCode === card.employee.employeeCode
  const showEditor = canEdit && !isOwn && !card.final && (isDraft || editing)

  const usesSalesTarget = card.lines.some((line) => metrics.data?.find((metric) => metric.key === line.metricKey)?.addsMoney)

  return (
    <>
      <div className="pt-5"><BackLink href={`${backHref}?period=${card.period.id}`} label="All scorecards" /></div>
      <PageHeader
        kicker={isDraft ? "KPI · Draft" : "KPI"}
        title={card.employee.fullName}
        sub={`${card.employee.designation} · ${card.period.name}, ${periodLabel(card.period)}`}
        aside={
          !canEdit || isOwn || editing || card.final ? null : isDraft ? (
            <Button variant="ghost" className={cn(FILL.dangerQuiet)} onClick={() => setDeleting(true)}>
              <RiDeleteBinLine className="size-4" aria-hidden />
              Delete draft
            </Button>
          ) : (
            <Button variant="outline" onClick={() => setEditing(true)}>
              <RiPencilLine className="size-4" aria-hidden />
              Change KPIs
            </Button>
          )
        }
      />
      {remove.isError ? <div className="mb-4"><PanelAlert>{toMessage(remove.error)}</PanelAlert></div> : null}
      {canEdit && !isOwn && !isDraft && !card.final && !editing && usesSalesTarget ? (
        <SalesTargetChanged scorecardId={card.id} onChange={() => setEditing(true)} />
      ) : null}
      {canEdit && !isOwn && !editing ? (
        <StartHere
          guide={user?.role === "SUPER_ADMIN" ? "kpi-admin" : "kpi-hr"}
          states={cardStates(card, user?.role === "SUPER_ADMIN")}
          onlyNext
        />
      ) : null}
      {showEditor ? (
        <ScorecardEditor
          key={card.revision}
          card={card}
          metrics={metrics.data!}
          onSaved={() => { setEditing(false); refresh() }}
          onCancel={isDraft ? undefined : () => setEditing(false)}
        />
      ) : (
        <ScorecardResult card={card} />
      )}
      <ConfirmDeleteDialog
        open={deleting}
        what={`the draft for ${card.employee.fullName}`}
        pending={remove.isPending}
        onCancel={() => setDeleting(false)}
        onConfirm={() => remove.mutate()}
      />
    </>
  )
}
