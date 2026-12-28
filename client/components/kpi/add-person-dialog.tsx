"use client"

import { useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"

import { DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { AppDialog } from "@/components/ds/app-dialog"
import { useGuide } from "@/components/guide/guide-provider"
import { SearchSelect } from "@/components/ui/search-select"
import { listEmployees } from "@/lib/api/employees"
import { createScorecard, type KpiPeriod, type KpiScorecard } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { periodLabel } from "@/lib/kpi"

export function AddPersonDialog({
  period,
  takenIds,
  onClose,
  onCreated,
}: {
  period: KpiPeriod
  /** People who already have a scorecard in this period. They are left out of the list. */
  takenIds: readonly string[]
  onClose: () => void
  onCreated: (card: KpiScorecard) => void
}) {
  const { accessToken } = useSession()
  const guide = useGuide()
  const [employeeId, setEmployeeId] = useState("")
  const employees = useQuery({ queryKey: ["employees"], queryFn: () => listEmployees(accessToken!), enabled: !!accessToken })
  const create = useMutation({
    mutationFn: () => createScorecard(accessToken!, { periodId: period.id, employeeId }),
    onSuccess: (card) => {
      guide?.done("person")
      onCreated(card)
    },
  })

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      guide="person-window"
      title="Add a person"
      description={`${period.name}, ${periodLabel(period)}. They cannot see it until you start it.`}
      footer={
        <DialogActions
          pending={create.isPending}
          submitLabel="Add and set KPIs"
          disabled={!employeeId}
          onCancel={onClose}
          onSubmit={() => create.mutate()}
        />
      }
    >
      <div className="space-y-4">
        <Field label="Employee" htmlFor="kpi-employee">
          <SearchSelect
            id="kpi-employee"
            items={(employees.data ?? [])
              .filter((e) => !takenIds.includes(e.id))
              .map((e) => ({ value: e.id, label: `${e.work.fullName} · ${e.employment?.employeeCode ?? ""}` }))}
            value={employeeId}
            onChange={setEmployeeId}
            placeholder={employees.isPending ? "Loading people…" : "Type a name or ID"}
            emptyText="No one has that name or ID."
            disabled={employees.isPending}
          />
        </Field>
        {employees.isError ? <FormError>{toMessage(employees.error)}</FormError> : null}
        {create.isError ? <FormError>{toMessage(create.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
