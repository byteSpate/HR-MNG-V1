"use client"

import { Suspense } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"

import { KPI_KEY, MessageBox, PeriodSelect } from "@/components/kpi/kpi-shared"
import { ScorecardResult } from "@/components/kpi/scorecard-result"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { listMyScorecards } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { periodLabel, pickPeriod } from "@/lib/kpi"
import { toDateString } from "@/lib/utils"

function MyKpi() {
  const { accessToken, status } = useSession()
  // The period is in the address, so a notice can open the right one.
  const chosen = useSearchParams().get("period")
  const router = useRouter()
  const pathname = usePathname()
  const query = useQuery({
    queryKey: [KPI_KEY, "me"],
    queryFn: () => listMyScorecards(accessToken!),
    enabled: status === "authenticated" && !!accessToken,
  })

  const cards = query.data ?? []
  const periods = cards.map((card) => card.period)
  const periodId = periods.find((p) => p.id === chosen)?.id ?? pickPeriod(periods, toDateString(new Date()))
  const card = cards.find((c) => c.period.id === periodId)

  return (
    <>
      <PageHeader
        kicker="KPI"
        title="My KPI"
        sub={card ? `${card.period.name}, ${periodLabel(card.period)}` : "Your targets, and what you have reached"}
        aside={periods.length > 1 ? <PeriodSelect periods={periods} value={periodId} onChange={(id) => router.replace(`${pathname}?period=${id}`, { scroll: false })} /> : null}
      />
      {query.isError ? (
        <div className="space-y-3">
          <PanelAlert>{toMessage(query.error)}</PanelAlert>
          <Button variant="outline" onClick={() => query.refetch()}>Try again</Button>
        </div>
      ) : query.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : card ? (
        <ScorecardResult card={card} />
      ) : (
        <MessageBox>You have no KPI targets yet. You will see them here after HR starts your scorecard.</MessageBox>
      )}
    </>
  )
}

export function MyKpiPage() {
  // useSearchParams needs a Suspense boundary above it.
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full" />}>
      <MyKpi />
    </Suspense>
  )
}
