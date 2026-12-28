"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { AppDialog } from "@/components/ds/app-dialog"
import { useGuide } from "@/components/guide/guide-provider"
import { DatePicker } from "@/components/ui/date-picker"
import { Input } from "@/components/ui/input"
import { createKpiPeriod, updateKpiPeriod, type KpiPeriodRow } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"

/** Mount it only while it is open, so each opening starts from the saved values. */
export function PeriodDialog({
  period,
  onClose,
  onSaved,
}: {
  /** Null makes a new period. */
  period: KpiPeriodRow | null
  onClose: () => void
  onSaved: (saved: KpiPeriodRow) => void
}) {
  const { accessToken } = useSession()
  const guide = useGuide()
  const [name, setName] = useState(period?.name ?? "")
  const [from, setFrom] = useState(period?.from ?? "")
  const [to, setTo] = useState(period?.to ?? "")
  const datesFixed = (period?.scorecardCount ?? 0) > 0

  const save = useMutation({
    mutationFn: () => {
      const input = { name: name.trim(), from, to }
      return period ? updateKpiPeriod(accessToken!, period.id, input) : createKpiPeriod(accessToken!, input)
    },
    onSuccess: (saved) => {
      guide?.done("period")
      onSaved(saved)
    },
  })

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      guide={period ? undefined : "period-window"}
      title={period ? "Change KPI period" : "New KPI period"}
      description="The dates that people are measured over. Both days are included."
      footer={
        <DialogActions
          pending={save.isPending}
          submitLabel="Save"
          disabled={!name.trim() || !from || !to}
          onCancel={onClose}
          onSubmit={() => save.mutate()}
        />
      }
    >
      <div className="space-y-4">
        <Field label="Name" htmlFor="kpi-period-name">
          <Input id="kpi-period-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} placeholder="December to March" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First day" htmlFor="kpi-period-from">
            <DatePicker id="kpi-period-from" value={from} onChange={setFrom} disabled={datesFixed} />
          </Field>
          <Field label="Last day" htmlFor="kpi-period-to">
            <DatePicker id="kpi-period-to" value={to} min={from || undefined} onChange={setTo} disabled={datesFixed} />
          </Field>
        </div>
        {datesFixed ? (
          <p className="text-caption text-ink-muted">The dates cannot change, because people already have scorecards in this period.</p>
        ) : null}
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}
