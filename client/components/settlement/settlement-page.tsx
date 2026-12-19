"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { ApiError } from "@/lib/api/client"
import { listEmployees } from "@/lib/api/employees"
import {
  approveSettlement,
  calculateSettlement,
  listSettlements,
  paySettlement,
  rejectSettlement,
} from "@/lib/api/settlement"
import { useSession } from "@/lib/auth/session-context"
import type { Settlement } from "@/lib/api/types"
import { formatMoney } from "@/lib/money"
import { DataTable } from "@/components/dashboard/data-table"
import { PageHeader } from "@/components/dashboard/page-header"
import type { TableCell } from "@/components/dashboard/types"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { DecisionDialog } from "@/components/leave/decision-dialog"
import {
  FINANCE_ROLES,
  PAYROLL_ADMIN_ROLES,
  SETTLEMENT_STATUS_LABEL,
  SETTLEMENT_STATUS_TONE,
} from "@/components/payroll/payroll-shared"
import { ExitChecklistPanel } from "@/components/asset/exit-checklist-panel"
import { SettlementDetail } from "@/components/settlement/settlement-detail"

export function SettlementPage() {
  const { accessToken, user, status } = useSession()
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<Settlement | null>(null)
  const [rejecting, setRejecting] = useState<Settlement | null>(null)
  const [error, setError] = useState<string | null>(null)

  const isAuthed = status === "authenticated" && !!accessToken
  const isAdmin = !!user && PAYROLL_ADMIN_ROLES.includes(user.role)
  const isFinance = !!user && FINANCE_ROLES.includes(user.role)
  const isSuperAdmin = user?.role === "SUPER_ADMIN"

  const settlementsQuery = useQuery({
    queryKey: ["settlements"],
    queryFn: () => listSettlements(accessToken!),
    enabled: isAuthed && isAdmin,
  })

  // Leavers with exit details recorded but no settlement yet.
  const employeesQuery = useQuery({
    queryKey: ["employees"],
    queryFn: () => listEmployees(accessToken!),
    enabled: isAuthed && isFinance,
  })

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["settlements"] })
    queryClient.invalidateQueries({ queryKey: ["employees"] })
  }

  function handleError(err: unknown) {
    setError(err instanceof ApiError ? err.message : "Something went wrong. Please try again.")
  }

  // The figures changed or somebody decided first. Close the old copy, load the
  // list again, and let the approver open it and choose again.
  function handleDecisionError(err: unknown) {
    handleError(err)
    if (err instanceof ApiError && err.status === 409) {
      setRejecting(null)
      setSelected(null)
      invalidate()
    }
  }

  const calculateMutation = useMutation({
    mutationFn: (employeeId: string) => calculateSettlement(accessToken!, employeeId),
    onSuccess: (settlement) => {
      setError(null)
      setSelected(settlement)
      invalidate()
    },
    onError: handleError,
  })

  const approveMutation = useMutation({
    mutationFn: (s: Settlement) => approveSettlement(accessToken!, s.id, s.version),
    onSuccess: (settlement) => {
      setError(null)
      setSelected(settlement)
      invalidate()
    },
    onError: handleDecisionError,
  })

  const rejectMutation = useMutation({
    mutationFn: ({ settlement, note }: { settlement: Settlement; note: string }) =>
      rejectSettlement(accessToken!, settlement.id, settlement.version, note),
    onSuccess: (settlement) => {
      setError(null)
      setRejecting(null)
      setSelected(settlement)
      invalidate()
    },
    onError: handleDecisionError,
  })

  const payMutation = useMutation({
    mutationFn: (id: string) => paySettlement(accessToken!, id),
    onSuccess: (settlement) => {
      setError(null)
      setSelected(settlement)
      invalidate()
    },
    onError: handleError,
  })

  if (!isAuthed) return <Skeleton className="h-64 w-full" />

  if (!isAdmin) {
    return (
      <>
        <PageHeader kicker="Workspace" title="Settlements" sub="Full and final" />
        <div className="rounded-md border border-line bg-surface p-5.5 text-body-sm text-ink-muted">
          You do not have access to settlements.
        </div>
      </>
    )
  }

  const settlements = settlementsQuery.data ?? []
  const settledIds = new Set(settlements.map((s) => s.employeeId))
  const awaiting = (employeesQuery.data ?? []).filter(
    (e) =>
      (e.employment?.employmentStatus === "RESIGNED" || e.employment?.employmentStatus === "TERMINATED") &&
      !settledIds.has(e.id)
  )

  const rows: TableCell[][] = settlements.map((s) => [
    { text: s.employee?.fullName ?? "—", sub: s.employee?.employeeCode, weight: 600 },
    { text: s.lastWorkingDay, sub: `${s.serviceYears} years` },
    { text: formatMoney(s.finalAmount, s.currency), weight: 600 },
    { tag: SETTLEMENT_STATUS_LABEL[s.status], tone: SETTLEMENT_STATUS_TONE[s.status] },
    {
      node: (
        <Button variant="link" className="h-auto p-0 text-caption font-semibold underline" onClick={() => setSelected(s)}>
          Open
        </Button>
      ),
    },
  ])

  return (
    <>
      <PageHeader
        kicker="Workspace"
        title="Settlements"
        sub="Full and final settlements for leavers"
      />

      {error ? (
        <div className="mb-4 rounded-md border border-danger-line bg-danger-tint px-5 py-3.5 text-caption text-danger">
          {error}
        </div>
      ) : null}

      {selected ? (
        <SettlementDetail
          settlement={selected}
          onClose={() => setSelected(null)}
          canApprove={isSuperAdmin && selected.status === "DRAFT"}
          canPay={isFinance && selected.status === "APPROVED"}
          canOverride={isFinance && selected.status === "DRAFT"}
          pending={approveMutation.isPending || payMutation.isPending || rejectMutation.isPending}
          onApprove={() => approveMutation.mutate(selected)}
          onReject={() => setRejecting(selected)}
          onPay={() => payMutation.mutate(selected.id)}
          onChanged={(next) => {
            setSelected(next)
            invalidate()
          }}
          onError={handleError}
        />
      ) : (
        <div className="space-y-6">
          {awaiting.length > 0 ? (
            <div className="rounded-md border border-line bg-surface px-5.5 py-5">
              <div className="text-lead font-bold">Leavers awaiting settlement</div>
              <ul className="mt-3 space-y-2">
                {awaiting.map((employee) => (
                  <li key={employee.id} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-body-sm">
                        <span className="font-semibold">{employee.work.fullName}</span>{" "}
                        <span className="text-ink-muted">{employee.employment?.employeeCode}</span>
                      </div>
                      {isFinance ? (
                        <Button
                          variant="outline"
                          disabled={calculateMutation.isPending}
                          onClick={() => calculateMutation.mutate(employee.id)}
                        >
                          Calculate
                        </Button>
                      ) : null}
                    </div>
                    <ExitChecklistPanel employeeId={employee.id} />
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {settlementsQuery.isPending ? (
            <Skeleton className="h-40 w-full" />
          ) : settlements.length === 0 ? (
            <div className="rounded-md border border-line bg-surface p-5.5 text-body-sm text-ink-muted">
              No settlements yet. One is created when Finance calculates for a leaver.
            </div>
          ) : (
            <DataTable
              title="Settlements"
              cols="1.4fr 1.1fr 1fr 0.8fr 0.6fr"
              headers={["Employee", "Last working day", "Final amount", "Status", ""]}
              rows={rows}
              action={`${settlements.length} settlement${settlements.length === 1 ? "" : "s"}`}
            />
          )}
        </div>
      )}

      {rejecting ? (
        <DecisionDialog
          key={`stl-reject-${rejecting.id}`}
          open={!!rejecting}
          onOpenChange={(next) => !next && setRejecting(null)}
          title="Send this settlement back"
          confirmLabel="Reject"
          pending={rejectMutation.isPending}
          error={error}
          onConfirm={(note) => rejectMutation.mutate({ settlement: rejecting, note })}
        />
      ) : null}
    </>
  )
}
