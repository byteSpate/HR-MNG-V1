"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"

import { DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { useGuide } from "@/components/guide/guide-provider"
import { DatePicker } from "@/components/ui/date-picker"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { addKpiEntry, type KpiPeriod, type KpiResultLine } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { dayLabel, emptyEntry, entryProblem, toEntryInput, type EntryForm } from "@/lib/kpi"
import { toDateString } from "@/lib/utils"

/** The person writes one result and pastes a link to the proof. */
export function EntryFormPanel({
  scorecardId,
  period,
  line,
  onDone,
  onCancel,
}: {
  scorecardId: string
  period: KpiPeriod
  line: KpiResultLine
  onDone: () => void
  onCancel: () => void
}) {
  const { accessToken } = useSession()
  const guide = useGuide()
  // A due date with a result that is waiting or accepted cannot take another one.
  const openDates = line.checkpoints.filter((point) => point.result?.state === "NOT_DUE" || point.result?.state === "MISSING")
  const [form, setForm] = useState(() => ({ ...emptyEntry(), checkpointId: openDates.length === 1 ? openDates[0].id : "" }))
  const [problem, setProblem] = useState<string | null>(null)
  const set = (part: Partial<EntryForm>) => setForm({ ...form, ...part })
  const chosen = openDates.find((point) => point.id === form.checkpointId)

  const today = toDateString(new Date())
  // Late work can be finished after the period ends.
  const lastDay = line.kind === "DELIVERABLE" || today < period.to ? today : period.to

  const save = useMutation({
    mutationFn: () => addKpiEntry(accessToken!, scorecardId, toEntryInput(line, form)),
    onSuccess: () => {
      guide?.done("add")
      onDone()
    },
  })

  function submit() {
    const missing = entryProblem(line, form)
    save.reset()
    setProblem(missing)
    if (!missing) save.mutate()
  }

  return (
    <div data-guide="result-form" className="space-y-4 rounded-md border border-line bg-surface-subtle p-4">
      <div className="grid items-start gap-4 sm:grid-cols-2">
        {line.kind === "COUNT" ? (
          <Field label={`How many ${line.unit}`} htmlFor="kpi-quantity">
            <Input id="kpi-quantity" inputMode="decimal" value={form.quantity} onChange={(e) => set({ quantity: e.target.value })} />
          </Field>
        ) : null}
        {line.kind === "RATE" ? (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Done well" htmlFor="kpi-part" hint="Like 18">
              <Input id="kpi-part" inputMode="numeric" value={form.part} onChange={(e) => set({ part: e.target.value })} />
            </Field>
            <Field label="Out of" htmlFor="kpi-whole" hint="Like 20">
              <Input id="kpi-whole" inputMode="numeric" value={form.whole} onChange={(e) => set({ whole: e.target.value })} />
            </Field>
          </div>
        ) : null}
        {line.kind === "DELIVERABLE" ? (
          <Field label="Which due date">
            <Select value={form.checkpointId} onValueChange={(id) => id && set({ checkpointId: id as string })}>
              <SelectTrigger aria-label="Which due date" className="w-full">
                <SelectValue>{() => (chosen ? `${chosen.label} (${dayLabel(chosen.dueOn)})` : "Choose one")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {openDates.map((point) => (
                  <SelectItem key={point.id} value={point.id}>{point.label} ({dayLabel(point.dueOn)})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        <Field label={line.kind === "DELIVERABLE" ? "Day you finished it" : "Day you did it"} htmlFor="kpi-done-on">
          <DatePicker id="kpi-done-on" value={form.doneOn} min={period.from} max={lastDay} onChange={(doneOn) => set({ doneOn })} />
        </Field>
      </div>
      <Field label="Link to your proof" htmlFor="kpi-proof" hint="A file, photo or page that HR can open.">
        <Input id="kpi-proof" type="url" value={form.proofUrl} maxLength={2000} placeholder="https://" onChange={(e) => set({ proofUrl: e.target.value })} />
      </Field>
      <Field label="Note (you can leave this empty)" htmlFor="kpi-note">
        <Textarea id="kpi-note" rows={2} maxLength={500} value={form.note} onChange={(e) => set({ note: e.target.value })} />
      </Field>
      {problem || save.isError ? <FormError>{problem ?? toMessage(save.error)}</FormError> : null}
      <div className="flex justify-end gap-2">
        <DialogActions pending={save.isPending} submitLabel="Send to HR" disabled={false} onCancel={onCancel} onSubmit={submit} />
      </div>
    </div>
  )
}
