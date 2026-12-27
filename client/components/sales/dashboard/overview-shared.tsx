"use client"

import type { ReactNode } from "react"
import { useQuery } from "@tanstack/react-query"
import { RiErrorWarningLine } from "@remixicon/react"

import { useOverviewPerson } from "@/components/sales/dashboard/overview-person"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { toMessage } from "@/components/dashboard/record-kit"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { getSalesDashboardPart, listSalesPeople } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesDashboardPartName } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { salesRoleFlags } from "@/lib/sales-role"

/** Capped at six, as the house motion rule requires: row forty must not wait. */
export const stagger = (i: number) => ({ animationDelay: `${Math.min(i, 6) * 40}ms` })

/** Who the page is about, and what the reader may do. The server checks all of it again. */
export function useOverviewScope() {
  const { accessToken, user, status } = useSession()
  const { can, ready } = useSalesPermissions()
  const { person } = useOverviewPerson()
  const { isAdmin, isLead } = salesRoleFlags(user)
  const canTeam = isLead || can("team.dashboard")
  return {
    accessToken,
    // Until the switches are read, a Sales User's own page could load first and then change to the team.
    isReady: status === "authenticated" && !!accessToken && (isLead || ready),
    isAdmin,
    canTeam,
    canSetTarget: isAdmin || can("target.set"),
    /** "all", one person, or nothing for the reader. */
    employeeId: canTeam ? person : undefined,
  }
}

/** One part of the dashboard for the chosen person. */
export function useOverviewPart<Part extends SalesDashboardPartName>(part: Part) {
  const { accessToken, isReady, employeeId } = useOverviewScope()
  return useQuery({
    queryKey: salesKeys.dashboard(part, employeeId),
    queryFn: () => getSalesDashboardPart(accessToken!, part, employeeId),
    enabled: isReady,
  })
}

/** Chooses whose figures to show. Nothing for a person who can see only their own. */
export function PersonPicker() {
  const { accessToken, canTeam, isReady } = useOverviewScope()
  const { person, choose } = useOverviewPerson()
  const people = useQuery({
    queryKey: salesKeys.salesPeople(),
    queryFn: () => listSalesPeople(accessToken!),
    enabled: isReady && canTeam,
  })
  if (!canTeam) return null
  const nameOf = (id: string | null) =>
    id === "all" ? "Everyone" : (people.data?.find((row) => row.employeeId === id)?.employeeName ?? "One person")
  return (
    <Select value={person} onValueChange={(value) => choose(value ?? "all")}>
      <SelectTrigger aria-label="Whose figures to show" className="min-w-50">
        <SelectValue>{nameOf}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Everyone</SelectItem>
        {people.data?.map((row) => (
          <SelectItem key={row.employeeId} value={row.employeeId}>{row.employeeName}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

/** Loading, broken, or the page. Three screens that never look the same. */
export function PartState<Data>({
  query,
  loading = <Skeleton className="h-64 w-full" />,
  children,
}: {
  query: { data: Data | undefined; isError: boolean; error: unknown; refetch: () => unknown }
  loading?: ReactNode
  children: (data: Data) => ReactNode
}) {
  if (query.isError) {
    return (
      <div className="rounded-md border border-line bg-surface px-5 py-8 text-center">
        <span className="mx-auto mb-2 flex size-9 items-center justify-center rounded-md bg-danger-tint text-danger">
          <RiErrorWarningLine className="size-5" aria-hidden />
        </span>
        <Text variant="small" className="font-semibold">{toMessage(query.error)}</Text>
        <Button className={`mt-3 ${FILL.action}`} onClick={() => query.refetch()}>Try again</Button>
      </div>
    )
  }
  return query.data === undefined ? loading : children(query.data)
}
