"use client"

import { RiAddLine, RiDeleteBinLine, RiSplitCellsHorizontal } from "@remixicon/react"

import { SalesTargetHint } from "@/components/kpi/sales-target"
import { Field } from "@/components/dashboard/record-kit"
import { Heading } from "@/components/ds/heading"
import { Button } from "@/components/ui/button"
import { DatePicker } from "@/components/ui/date-picker"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { KpiLineKind, KpiMetric, KpiPeriod } from "@/lib/api/kpi"
import { changeKind, chooseMetric, emptyPoint, dayLabel, KIND_LABEL, type DraftLine, type DraftPoint } from "@/lib/kpi"
import { FILL } from "@/lib/design/fills"
import { cn } from "@/lib/utils"

const BY_HAND = "BY_HAND"
const KINDS = Object.keys(KIND_LABEL) as KpiLineKind[]

function Dates({
  draft,
  period,
  onChange,
}: {
  draft: DraftLine
  period: KpiPeriod
  onChange: (points: DraftPoint[]) => void
}) {
  const byDates = draft.kind === "DELIVERABLE"
  const valueLabel = byDates ? "Marks" : draft.kind === "RATE" ? "Planned %" : "Planned number"
  const points = draft.checkpoints
  const change = (key: string, part: Partial<DraftPoint>) =>
    onChange(points.map((point) => (point.key === key ? { ...point, ...part } : point)))

  return (
    <div className="mt-4 rounded-md bg-surface-subtle p-3">
      <Heading level="label" as="h4">{byDates ? "Due dates" : "Plan by date (you can leave this empty)"}</Heading>
      <p className="mt-1 text-caption text-ink-muted">
        {byDates
          ? "Write each thing that must be ready. The marks of the dates must add up to the marks of this KPI."
          : "How much should be done by each date. This does not change the marks."}
      </p>
      <div className="mt-3 space-y-3">
        {points.map((point, i) => (
          <div key={point.key} className="grid items-end gap-3 sm:grid-cols-[1fr_10rem_8rem_auto]">
            <Field label={byDates ? "What is due" : "Name"} htmlFor={`${point.key}-label`}>
              <Input id={`${point.key}-label`} value={point.label} maxLength={200} onChange={(e) => change(point.key, { label: e.target.value })} />
            </Field>
            <Field label="Day" htmlFor={`${point.key}-day`}>
              <DatePicker id={`${point.key}-day`} value={point.dueOn} min={period.from} max={period.to} onChange={(dueOn) => change(point.key, { dueOn })} />
            </Field>
            <Field label={valueLabel} htmlFor={`${point.key}-value`}>
              <Input id={`${point.key}-value`} inputMode="decimal" value={point.value} onChange={(e) => change(point.key, { value: e.target.value })} />
            </Field>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Remove date ${i + 1}`}
              className={cn(FILL.dangerQuiet)}
              onClick={() => onChange(points.filter((p) => p.key !== point.key))}
            >
              <RiDeleteBinLine className="size-4" aria-hidden />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={() => onChange([...points, emptyPoint()])}>
          <RiAddLine className="size-4" aria-hidden />
          Add a date
        </Button>
      </div>
    </div>
  )
}

export function LineEditor({
  index,
  scorecardId,
  draft,
  metrics,
  period,
  onChange,
  onRemove,
  onSplit,
}: {
  index: number
  scorecardId: string
  draft: DraftLine
  metrics: readonly KpiMetric[]
  period: KpiPeriod
  onChange: (next: DraftLine) => void
  onRemove: () => void
  /** For one KPI with two targets. */
  onSplit: () => void
}) {
  const set = (part: Partial<DraftLine>) => onChange({ ...draft, ...part })
  const id = (name: string) => `${draft.key}-${name}`
  const choices = metrics.filter((metric) => metric.kind === draft.kind)
  const metric = choices.find((m) => m.key === draft.metricKey)
  const byDates = draft.kind === "DELIVERABLE"

  return (
    <section data-guide="kpi-line" aria-label={`KPI ${index + 1}`} className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <Heading level="card">KPI {index + 1}</Heading>
        <div className="flex flex-wrap justify-end gap-1">
          {byDates ? null : (
            <Button variant="ghost" size="sm" title="Makes a second KPI and gives each half of the marks" onClick={onSplit}>
              <RiSplitCellsHorizontal className="size-4" aria-hidden />
              Split in two
            </Button>
          )}
          <Button variant="ghost" size="sm" className={cn(FILL.dangerQuiet)} onClick={onRemove}>
            <RiDeleteBinLine className="size-4" aria-hidden />
            Remove
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={id("title")}>
          <Input id={id("title")} value={draft.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} />
        </Field>
        <Field label="Type">
          <Select value={draft.kind} onValueChange={(kind) => kind && onChange(changeKind(draft, kind as KpiLineKind))}>
            <SelectTrigger aria-label={`Type of KPI ${index + 1}`} className="w-full">
              <SelectValue>{() => KIND_LABEL[draft.kind]}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((kind) => <SelectItem key={kind} value={kind}>{KIND_LABEL[kind]}</SelectItem>)}
            </SelectContent>
          </Select>
        </Field>

        {choices.length > 0 ? (
          <Field label="Who counts it" hint={metric ? metric.description : "The person adds results with a proof link. HR accepts them."}>
            <Select
              value={metric ? metric.key : BY_HAND}
              onValueChange={(key) => onChange(chooseMetric(draft, choices.find((m) => m.key === key) ?? null))}
            >
              <SelectTrigger aria-label={`Who counts KPI ${index + 1}`} className="w-full">
                <SelectValue>{() => (metric ? `The app: ${metric.title}` : "Entered by hand")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BY_HAND}>Entered by hand</SelectItem>
                {choices.map((m) => <SelectItem key={m.key} value={m.key}>The app: {m.title}</SelectItem>)}
              </SelectContent>
            </Select>
          </Field>
        ) : null}

        <div className={cn("grid content-start gap-4", byDates ? "grid-cols-1" : draft.kind === "COUNT" ? "grid-cols-3" : "grid-cols-2")}>
          {byDates ? null : (
            <Field label={draft.kind === "RATE" ? "Target %" : "Target"} htmlFor={id("target")}>
              <Input id={id("target")} inputMode="decimal" value={draft.target} onChange={(e) => set({ target: e.target.value })} />
            </Field>
          )}
          {draft.kind === "COUNT" ? (
            <Field label="Unit" htmlFor={id("unit")}>
              <Input id={id("unit")} value={draft.unit} maxLength={30} placeholder="visits" disabled={!!metric} onChange={(e) => set({ unit: e.target.value })} />
            </Field>
          ) : null}
          <Field label="Marks" htmlFor={id("marks")}>
            <Input id={id("marks")} inputMode="decimal" value={draft.marks} onChange={(e) => set({ marks: e.target.value })} />
          </Field>
        </div>

        {metric ? (
          <Field
            label="Count from (you can leave this empty)"
            htmlFor={id("count-from")}
            hint={`Empty means from ${dayLabel(period.from)}, the first day of the period. To count older work too, choose an earlier day.`}
          >
            <DatePicker id={id("count-from")} value={draft.countFrom} max={period.from} onChange={(countFrom) => set({ countFrom })} />
          </Field>
        ) : null}

        {metric?.addsMoney ? (
          <div className="sm:col-span-2">
            <SalesTargetHint scorecardId={scorecardId} target={draft.target} onUse={(target) => set({ target })} />
          </div>
        ) : null}

        <div className="sm:col-span-2">
          <Field label="What counts (you can leave this empty)" htmlFor={id("description")}>
            <Textarea id={id("description")} rows={2} maxLength={1000} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
        </div>
      </div>

      <Dates draft={draft} period={period} onChange={(checkpoints) => set({ checkpoints })} />
    </section>
  )
}
