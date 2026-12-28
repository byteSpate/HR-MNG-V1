"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { KPI_KEY, PeriodSelect, ScorecardsTable } from "@/components/kpi/kpi-shared"
import { TrendPanel } from "@/components/kpi/trend-panel"
import { ExportMenu } from "@/components/import-export/export-menu"
import { StartHere } from "@/components/guide/start-here"
import { PageHeader } from "@/components/dashboard/page-header"
import { listTeamPeriods, listTeamScorecards } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { teamStates } from "@/lib/guides/kpi-states"
import { pickPeriod } from "@/lib/kpi"
import { toDateString } from "@/lib/utils"

/** A manager looks here. Only HR sets targets (owner, 2026-12-22). */
export function TeamKpiPage() {
  const { accessToken, status } = useSession()
  const isAuthed = status === "authenticated" && !!accessToken
  const [chosen, setChosen] = useState("")

  const periodsQuery = useQuery({
    queryKey: [KPI_KEY, "team-periods"],
    queryFn: () => listTeamPeriods(accessToken!),
    enabled: isAuthed,
  })
  const periods = periodsQuery.data ?? []
  const periodId = chosen || pickPeriod(periods, toDateString(new Date()))
  const rowsQuery = useQuery({
    queryKey: [KPI_KEY, "team", periodId],
    queryFn: () => listTeamScorecards(accessToken!, periodId),
    enabled: isAuthed && !!periodId,
  })

  return (
    <>
      <PageHeader
        kicker="KPI"
        title="Team KPI"
        sub="The people who report to you. HR sets the targets."
        aside={
          periods.length > 0 ? (
            <div className="flex max-w-full min-w-0 flex-wrap items-center gap-2">
              <PeriodSelect periods={periods} value={periodId} onChange={setChosen} />
              <ExportMenu basePath="/api/kpi/team" fileName="team-kpi" params={{ periodId }} disabled={!rowsQuery.data?.length} />
            </div>
          ) : null
        }
      />
      {(periodsQuery.data && !periodId) || rowsQuery.data ? <StartHere guide="kpi-team" states={teamStates(rowsQuery.data?.length ?? 0)} /> : null}
      <div data-guide="team-table">
      <ScorecardsTable
        rows={rowsQuery.data ?? []}
        hrefFor={(row) => `/manager/kpi/team/${row.id}`}
        placesFor={() => "team-row"}
        isLoading={periodsQuery.isPending || (!!periodId && rowsQuery.isPending)}
        isError={periodsQuery.isError || rowsQuery.isError}
        onRetry={() => {
          periodsQuery.refetch()
          if (periodId) rowsQuery.refetch()
        }}
        emptyTitle="No scorecards yet"
        emptyBody="You will see your team here after HR starts their scorecards."
      />
      </div>
      {periodId ? <TrendPanel scope="team" periodId={periodId} /> : null}
    </>
  )
}
