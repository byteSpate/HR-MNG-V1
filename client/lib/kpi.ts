/** The KPI pages' logic, with no React in it, so it can be tested. */

import type { KpiLine, KpiLineInput, KpiLineKind, KpiMetric, KpiPeriod, KpiResultLine } from "@/lib/api/kpi"

export const KIND_LABEL: Record<KpiLineKind, string> = {
  COUNT: "A number, like 10 wins",
  RATE: "A percentage, like 90% on time",
  DELIVERABLE: "Work with due dates",
}

/** "80.00" is "80", and "5000000.00" is "5,000,000". Works on the text, so nothing is rounded. */
export function plainNumber(value: string): string {
  const [whole, decimals = ""] = value.split(".")
  const kept = decimals.replace(/0+$/, "")
  return whole.replace(/\B(?=(\d{3})+$)/g, ",") + (kept ? `.${kept}` : "")
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "2026-12-01" is "1 Dec 2026". No Date object, so the day cannot move. */
export function dayLabel(day: string): string {
  const [year, month, date] = day.split("-").map(Number)
  return `${date} ${MONTHS[month - 1]} ${year}`
}

export const periodLabel = (period: KpiPeriod) => `${dayLabel(period.from)} to ${dayLabel(period.to)}`

/** The period that covers today, or the newest one that has started, or the first one to come. */
export function pickPeriod(newestFirst: readonly KpiPeriod[], today: string): string {
  const now = newestFirst.find((p) => p.from <= today && today <= p.to)
  const started = newestFirst.find((p) => p.from <= today)
  return (now ?? started ?? newestFirst.at(-1))?.id ?? ""
}

/* ---- the form ---- */

export interface DraftPoint {
  key: string
  id?: string
  label: string
  dueOn: string
  /** Marks for work with due dates, a planned number for the other types. */
  value: string
}

export interface DraftLine {
  key: string
  id?: string
  title: string
  description: string
  kind: KpiLineKind
  unit: string
  target: string
  marks: string
  /** Empty when the KPI is entered by hand. */
  metricKey: string
  checkpoints: DraftPoint[]
}

let nextKey = 0
const newKey = () => `new-${++nextKey}`

export const emptyPoint = (): DraftPoint => ({ key: newKey(), label: "", dueOn: "", value: "" })

export const emptyLine = (): DraftLine => ({
  key: newKey(), title: "", description: "", kind: "COUNT", unit: "", target: "", marks: "", metricKey: "", checkpoints: [],
})

/** For an input: no commas, because the server reads the text back. */
const inputNumber = (value: string | null) => (value === null ? "" : plainNumber(value).replaceAll(",", ""))

export function draftOf(line: KpiLine): DraftLine {
  return {
    key: line.id,
    id: line.id,
    title: line.title,
    description: line.description ?? "",
    kind: line.kind,
    unit: line.unit ?? "",
    target: inputNumber(line.target),
    marks: inputNumber(line.marks),
    metricKey: line.metricKey ?? "",
    checkpoints: line.checkpoints.map((point) => ({
      key: point.id,
      id: point.id,
      label: point.label,
      dueOn: point.dueOn,
      value: inputNumber(line.kind === "DELIVERABLE" ? point.marks : point.planned),
    })),
  }
}

export function toLineInput(draft: DraftLine): KpiLineInput {
  const byDates = draft.kind === "DELIVERABLE"
  return {
    id: draft.id ?? null,
    title: draft.title.trim(),
    description: draft.description.trim() || null,
    kind: draft.kind,
    unit: draft.kind === "COUNT" ? draft.unit.trim() : null,
    target: byDates ? null : draft.target.trim(),
    marks: draft.marks.trim(),
    metricKey: draft.metricKey || null,
    checkpoints: draft.checkpoints.map((point) => ({
      id: point.id ?? null,
      label: point.label.trim(),
      dueOn: point.dueOn,
      planned: byDates ? null : point.value.trim(),
      marks: byDates ? point.value.trim() : null,
    })),
  }
}

export function changeKind(draft: DraftLine, kind: KpiLineKind): DraftLine {
  const datesChangeMeaning = (draft.kind === "DELIVERABLE") !== (kind === "DELIVERABLE")
  return { ...draft, kind, metricKey: "", checkpoints: datesChangeMeaning ? [] : draft.checkpoints }
}

/** Null means entered by hand. */
export function chooseMetric(draft: DraftLine, metric: KpiMetric | null): DraftLine {
  if (!metric) return { ...draft, metricKey: "" }
  return { ...draft, metricKey: metric.key, unit: metric.unit, title: draft.title.trim() ? draft.title : metric.title }
}

const NUMBER = /^\d+(\.\d{1,2})?$/
const isNumber = (value: string) => NUMBER.test(value.trim())

/** Whole hundredths, because 33.33 + 33.33 + 33.34 is not 100 in decimals. */
const hundredths = (value: string) => {
  if (!isNumber(value)) return 0
  const [whole, decimals = ""] = value.trim().split(".")
  return Number(whole) * 100 + Number(decimals.padEnd(2, "0"))
}

export function marksTotal(drafts: readonly DraftLine[]): string {
  const total = drafts.reduce((sum, draft) => sum + hundredths(draft.marks), 0)
  return plainNumber(`${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}`)
}

/** Only what is empty or not a number. The server checks the rest and says why. */
export function firstProblem(drafts: readonly DraftLine[]): string | null {
  for (const [i, draft] of drafts.entries()) {
    const say = (text: string) => `KPI ${i + 1}: ${text}`
    const byDates = draft.kind === "DELIVERABLE"
    if (!draft.title.trim()) return say("write a name.")
    if (!isNumber(draft.marks)) return say("write the marks as a number.")
    if (!byDates && !isNumber(draft.target)) return say("write the target as a number.")
    if (draft.kind === "COUNT" && !draft.unit.trim()) return say('write the unit, like "visits".')
    for (const point of draft.checkpoints) {
      if (!point.label.trim()) return say("write what is due on each date.")
      if (!point.dueOn) return say(`choose a day for "${point.label.trim()}".`)
      if (!isNumber(point.value)) return say(`write the ${byDates ? "marks" : "planned number"} for "${point.label.trim()}".`)
    }
  }
  return null
}

/* ---- the words on a scorecard ---- */

const withUnit = (value: string, line: KpiLine) =>
  line.kind === "RATE" ? `${plainNumber(value)}%` : `${plainNumber(value)} ${line.unit ?? ""}`.trim()

export function targetText(line: KpiLine): string {
  if (line.target !== null) return withUnit(line.target, line)
  return `${line.checkpoints.length} due ${line.checkpoints.length === 1 ? "date" : "dates"}`
}

export function resultText(line: KpiResultLine): string {
  if (line.result.actual !== null) return withUnit(line.result.actual, line)
  return line.result.state === "NOT_STARTED" ? "Not started" : "No result yet"
}

/** Sales can change between opening the page and opening the list. Null when it did not. */
export function changedCount(shown: number, now: number): string | null {
  return shown === now ? null : `This number changed. It was ${shown} when you opened the page, and it is ${now} now.`
}
