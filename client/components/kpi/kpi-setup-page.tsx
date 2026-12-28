"use client"

import { useState } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAddLine, RiDeleteBinLine, RiPencilLine } from "@remixicon/react"

import { AddPersonDialog } from "@/components/kpi/add-person-dialog"
import { KPI_KEY, PeriodSelect, ScorecardsTable } from "@/components/kpi/kpi-shared"
import { PeriodDialog } from "@/components/kpi/period-dialog"
import { TrendPanel } from "@/components/kpi/trend-panel"
import { ExportMenu } from "@/components/import-export/export-menu"
import { StartHere } from "@/components/guide/start-here"
import { PageHeader } from "@/components/dashboard/page-header"
import { ConfirmDeleteDialog, PanelAlert, PanelTable, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import { deleteKpiPeriod, listKpiPeriods, listScorecards } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { listFacts, listStates, othersOf, rowPlaces } from "@/lib/guides/kpi-states"
import { FILL } from "@/lib/design/fills"
import { pickPeriod } from "@/lib/kpi"
import { cn, toDateString } from "@/lib/utils"

/** HR and the Super Admin set targets here. `base` is `/hr/kpi` or `/admin/kpi`. */
export function KpiSetupPage({ base }: { base: string }) {
  const { accessToken, status, user } = useSession()
  const isAuthed = status === "authenticated" && !!accessToken
  const router = useRouter()
  const queryClient = useQueryClient()
  // In the address, so Back from a scorecard returns to the same period.
  const asked = useSearchParams().get("period")
  const [dialog, setDialog] = useState<"new-period" | "edit-period" | "delete-period" | "add-person" | null>(null)

  const periodsQuery = useQuery({ queryKey: [KPI_KEY, "periods"], queryFn: () => listKpiPeriods(accessToken!), enabled: isAuthed })
  const periods = periodsQuery.data ?? []
  const period = periods.find((p) => p.id === asked) ?? periods.find((p) => p.id === pickPeriod(periods, toDateString(new Date())))
  const cardsQuery = useQuery({
    queryKey: [KPI_KEY, "scorecards", period?.id],
    queryFn: () => listScorecards(accessToken!, period!.id),
    enabled: isAuthed && !!period,
  })
  const cards = cardsQuery.data ?? []

  const showPeriod = (id: string) => router.replace(`${base}?period=${id}`)
  const refresh = () => queryClient.invalidateQueries({ queryKey: [KPI_KEY] })

  const removePeriod = useMutation({
    mutationFn: () => deleteKpiPeriod(accessToken!, period!.id),
    onSuccess: () => {
      router.replace(base)
      refresh()
    },
    onSettled: () => setDialog(null),
  })

  const newPeriod = (
    <Button data-guide="new-period" variant="outline" onClick={() => setDialog("new-period")}>
      <RiAddLine className="size-4" aria-hidden />
      New period
    </Button>
  )

  return (
    <>
      <PageHeader
        kicker="KPI"
        title="KPI scorecards"
        sub="Set each person's targets, then start the scorecard so they can see it."
        aside={period ? newPeriod : null}
        cta={period ? "Add a person" : undefined}
        onCta={() => setDialog("add-person")}
        ctaGuide="add-person"
      />

      {periodsQuery.data && (!period || cardsQuery.data) ? (
        <StartHere
          guide={user?.role === "SUPER_ADMIN" ? "kpi-admin" : "kpi-hr"}
          states={listStates(!!period, othersOf(cards, user?.employeeCode))}
          facts={listFacts(!!period, cards)}
        />
      ) : null}

      {removePeriod.isError ? (
        <div className="mb-4"><PanelAlert onDismiss={() => removePeriod.reset()}>{toMessage(removePeriod.error)}</PanelAlert></div>
      ) : null}

      {period ? (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <PeriodSelect periods={periods} value={period.id} onChange={showPeriod} />
            <Button variant="ghost" onClick={() => setDialog("edit-period")}>
              <RiPencilLine className="size-4" aria-hidden />
              Change period
            </Button>
            {period.scorecardCount === 0 ? (
              <Button variant="ghost" className={cn(FILL.dangerQuiet)} onClick={() => setDialog("delete-period")}>
                <RiDeleteBinLine className="size-4" aria-hidden />
                Delete period
              </Button>
            ) : null}
            <div className="ml-auto">
              <ExportMenu basePath="/api/kpi/scorecards" fileName="kpi-scorecards" params={{ periodId: period.id }} disabled={cards.length === 0} />
            </div>
          </div>
          <ScorecardsTable
            rows={cards}
            hrefFor={(row) => `${base}/${row.id}`}
            placesFor={(row) => rowPlaces(row, user?.employeeCode)}
            isLoading={cardsQuery.isPending}
            isError={cardsQuery.isError}
            onRetry={() => cardsQuery.refetch()}
            emptyTitle="Nobody is in this period yet"
            emptyBody="Press Add a person to write the first scorecard."
          />
          {cards.length > 0 ? <TrendPanel scope="all" periodId={period.id} /> : null}
        </>
      ) : (
        <PanelTable
          cols="1fr 1fr"
          headers={["Period", "Dates"]}
          rows={[]}
          isLoading={periodsQuery.isPending}
          isError={periodsQuery.isError}
          onRetry={() => periodsQuery.refetch()}
          emptyTitle="Start with a KPI period"
          emptyBody="A period is the dates that people are measured over, like 1 December to 31 March."
          emptyAction="New period"
          onEmptyAction={() => setDialog("new-period")}
          emptyActionGuide="new-period"
        />
      )}

      {dialog === "new-period" || (dialog === "edit-period" && period) ? (
        <PeriodDialog
          period={dialog === "edit-period" ? period! : null}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            refresh()
            showPeriod(saved.id)
          }}
        />
      ) : null}
      {dialog === "add-person" && period ? (
        <AddPersonDialog
          period={period}
          takenIds={cards.map((card) => card.employee.id)}
          onClose={() => setDialog(null)}
          onCreated={(card) => {
            refresh()
            router.push(`${base}/${card.id}`)
          }}
        />
      ) : null}
      <ConfirmDeleteDialog
        open={dialog === "delete-period"}
        what={`the period "${period?.name ?? ""}"`}
        pending={removePeriod.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => removePeriod.mutate()}
      />
    </>
  )
}
