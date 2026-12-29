/** The KPI pages' logic, with no React in it, so it can be tested. */

import type {
  KpiEntry,
  KpiEntryInput,
  KpiLine,
  KpiLineInput,
  KpiLineKind,
  KpiMetric,
  KpiPeriod,
  KpiResultCheckpoint,
  KpiResultLine,
  KpiReviewMonth,
  KpiReviews,
  KpiSalesTarget,
  KpiTotal,
} from "@/lib/api/kpi"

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

/** Taka, grouped as on the Sales pages: "1000000.00" is "৳10,00,000". Works on the text, so nothing is rounded. */
export function takaText(value: string): string {
  const [whole, decimals = ""] = value.split(".")
  const kept = decimals.replace(/0+$/, "")
  return `৳${whole.replace(/(\d)(?=(\d\d)+\d$)/g, "$1,")}${kept ? `.${kept}` : ""}`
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
  /** Empty means from the first day of the period. */
  countFrom: string
  checkpoints: DraftPoint[]
}

let nextKey = 0
const newKey = () => `new-${++nextKey}`

export const emptyPoint = (): DraftPoint => ({ key: newKey(), label: "", dueOn: "", value: "" })

export const emptyLine = (): DraftLine => ({
  key: newKey(), title: "", description: "", kind: "COUNT", unit: "", target: "", marks: "", metricKey: "", countFrom: "", checkpoints: [],
})

/** For an input: no commas, because the server reads the text back. */
export const draftAmount = (value: string) => inputNumber(value)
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
    countFrom: line.countFrom ?? "",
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
    countFrom: (draft.metricKey && draft.countFrom) || null,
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
  return { ...draft, kind, metricKey: "", countFrom: "", checkpoints: datesChangeMeaning ? [] : draft.checkpoints }
}

/** Null means entered by hand. */
export function chooseMetric(draft: DraftLine, metric: KpiMetric | null): DraftLine {
  if (!metric) return { ...draft, metricKey: "", countFrom: "" }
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

const fromHundredths = (total: number) => plainNumber(`${Math.floor(total / 100)}.${String(total % 100).padStart(2, "0")}`)

export function marksTotal(drafts: readonly DraftLine[]): string {
  return fromHundredths(drafts.reduce((sum, draft) => sum + hundredths(draft.marks), 0))
}

/**
 * One KPI with two targets becomes two KPIs with half of the marks each
 * (owner, 2026-12-22). HR writes the second target in the new one.
 */
export function splitLine(draft: DraftLine): [DraftLine, DraftLine] {
  const total = hundredths(draft.marks)
  const half = Math.floor(total / 2)
  const marks = (value: number) => (total === 0 ? draft.marks : fromHundredths(value))
  return [
    { ...draft, marks: marks(total - half) },
    { ...emptyLine(), kind: draft.kind, title: `${draft.title.trim()} (part 2)`, marks: marks(half) },
  ]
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

type NamedLine = Pick<KpiLine, "id" | "kind" | "unit"> & { checkpoints: ReadonlyArray<{ id: string; label: string }> }

const withUnit = (value: string, line: Pick<KpiLine, "kind" | "unit">) =>
  line.kind === "RATE" ? `${plainNumber(value)}%` : line.unit === "taka" ? takaText(value) : `${plainNumber(value)} ${line.unit ?? ""}`.trim()

export function targetText(line: Omit<KpiLine, "checkpoints"> & { checkpoints: readonly unknown[] }): string {
  if (line.target !== null) return withUnit(line.target, line)
  return `${line.checkpoints.length} due ${line.checkpoints.length === 1 ? "date" : "dates"}`
}

/** Can the person add a result to this KPI now? Every due date can already have one. */
export const canAddTo = (card: { canAdd: boolean }, line: KpiResultLine): boolean =>
  card.canAdd &&
  !line.metricKey &&
  line.result.state !== "NOT_STARTED" &&
  (line.kind !== "DELIVERABLE" || line.checkpoints.some((point) => point.result?.state === "NOT_DUE" || point.result?.state === "MISSING"))

export function resultText(line: KpiResultLine): string {
  if (line.result.actual !== null) {
    const { share } = line.result
    return withUnit(line.result.actual, line) + (share ? ` (${share.part} of ${share.whole})` : "")
  }
  if (line.kind === "DELIVERABLE" && line.result.state === "COUNTED") {
    const done = line.checkpoints.filter((point) => point.result?.state === "ON_TIME" || point.result?.state === "LATE")
    return `${done.length} of ${line.checkpoints.length} done`
  }
  if (line.result.state === "NONE_CONFIRMED") return "No results"
  return line.result.state === "NOT_STARTED" ? "Not started" : "No result yet"
}

/** Sales can change between opening the page and opening the list. Null when it did not. */
export function changedCount(shown: number, now: number): string | null {
  return shown === now ? null : `This number changed. It was ${shown} when you opened the page, and it is ${now} now.`
}

export function dateResultText(point: KpiResultCheckpoint): string | null {
  if (!point.result) return null
  const { state, daysLate, earned } = point.result
  const marks = `${plainNumber(earned ?? "0")} of ${plainNumber(point.marks ?? "0")} marks`
  switch (state) {
    case "NOT_DUE": return "Not due yet"
    case "WAITING": return "Waiting for HR"
    case "MISSING": return `Late, no result: ${marks}`
    case "ON_TIME": return `On time: ${marks}`
    case "LATE": return `${daysLate} ${daysLate === 1 ? "day" : "days"} late: ${marks}`
  }
}

/** The words for the list behind each KPI that the app counts. */
export interface EvidenceWords {
  one: string
  many: string
  /** Column names. */
  name: string
  day: string
}
const EVIDENCE_WORDS: Record<string, EvidenceWords> = {
  OPPORTUNITIES_WON: { one: "won deal", many: "won deals", name: "Deal", day: "Won on" },
  VALUE_OF_DEALS_WON: { one: "won deal", many: "won deals", name: "Deal", day: "Won on" },
  OPPORTUNITIES_OPENED: { one: "new deal", many: "new deals", name: "Deal", day: "Added on" },
  ACCOUNTS_VISITED: { one: "customer", many: "customers", name: "Visit", day: "First visit" },
  CUSTOMER_MEETINGS: { one: "meeting", many: "meetings", name: "Meeting", day: "Met on" },
  CUSTOMER_VISITS: { one: "visit", many: "visits", name: "Visit", day: "Visited on" },
  FOLLOW_UPS_ON_TIME: { one: "follow-up", many: "follow-ups", name: "Follow-up", day: "First due on" },
}
export const evidenceWords = (metricKey: string | null): EvidenceWords =>
  EVIDENCE_WORDS[metricKey ?? ""] ?? { one: "record", many: "records", name: "Record", day: "Day" }

/** What HR reads about records in Sales that nobody gets credit for. */
export function uncountedText({ metricKey, count }: { metricKey: string; count: number }): string {
  const one = count === 1
  switch (metricKey) {
    case "OPPORTUNITIES_WON":
      return `${count} won ${one ? "deal in Sales has" : "deals in Sales have"} no winner or no win date, so nobody gets the credit. Ask a Sales Admin to correct ${one ? "it" : "them"}.`
    case "VALUE_OF_DEALS_WON":
      return `${count} won ${one ? "deal of this person has no price, so it adds" : "deals of this person have no price, so they add"} ৳0. Ask a Sales Admin to add the price.`
    case "OPPORTUNITIES_OPENED":
      return `${count} new ${one ? "deal in Sales has" : "deals in Sales have"} no first owner, so nobody gets the credit.`
    case "ACCOUNTS_VISITED":
    case "CUSTOMER_VISITS":
      return `${count} completed ${one ? "visit is" : "visits are"} not counted for this person. The app does not know who was there when ${one ? "it was" : "they were"} completed.`
    case "CUSTOMER_MEETINGS":
      return `${count} completed ${one ? "meeting is" : "meetings are"} not counted for this person. The app does not know who was there when ${one ? "it was" : "they were"} completed.`
    case "FOLLOW_UPS_ON_TIME":
      return `${count} ${one ? "follow-up is" : "follow-ups are"} not counted for this person. The app does not know the first due date or the day it was marked done.`
    default:
      return `${count} ${one ? "record is" : "records are"} not counted, because something is missing.`
  }
}

/** What HR reads under the target of a KPI that adds up taka. */
export function salesTargetText({ suggested, years }: KpiSalesTarget): string {
  if (suggested === null) return "Sales has no target for this person in these dates. Write the amount yourself."
  const text = `The Sales target for these dates is ${takaText(suggested)}.`
  const without = years.filter((year) => year.amount === null).map((year) => year.year)
  if (without.length === 0) return text
  const within = years.filter((year) => year.amount !== null).map((year) => year.year)
  return `${text} This is only for ${within.join(" and ")}. Sales has no target for ${without.join(" and ")} yet.`
}

/* ---- the team's progress ---- */

/** No unit: the name of the KPI is beside it, and "1 wins" reads badly. */
export function totalText({ kind }: { kind: KpiLineKind }, { counted, total, amount }: KpiTotal): string {
  if (amount !== undefined) return takaText(amount)
  if (kind !== "RATE") return plainNumber(String(counted))
  if (total === 0) return "None due"
  return `${plainNumber(((counted / total) * 100).toFixed(2))}% (${counted} of ${total})`
}

export function monthMarks(marks: { earned: string; measuredMarks: string }): { text: string; sub?: string } {
  if (Number(marks.measuredMarks) === 0) return { text: "No result" }
  return { text: plainNumber(marks.earned), sub: `of ${plainNumber(marks.measuredMarks)}` }
}

export const nameList = (names: readonly string[], most: number): string =>
  names.length <= most ? names.join(", ") : `${names.slice(0, most).join(", ")} and ${names.length - most} more`

/* ---- results added by hand ---- */

export interface EntryForm {
  checkpointId: string
  doneOn: string
  quantity: string
  part: string
  whole: string
  proofUrl: string
  note: string
}

export const emptyEntry = (): EntryForm => ({ checkpointId: "", doneOn: "", quantity: "", part: "", whole: "", proofUrl: "", note: "" })

const isWhole = (value: string) => /^\d+$/.test(value.trim())

/** Only what is empty or not a number. The server checks the rest and says why. */
export function entryProblem(line: NamedLine, form: EntryForm): string | null {
  if (line.kind === "COUNT" && !isNumber(form.quantity)) return `Write how many ${line.unit ?? ""} you did.`
  if (line.kind === "RATE" && !(isWhole(form.part) && isWhole(form.whole))) return "Write both whole numbers, like 18 of 20."
  if (line.kind === "DELIVERABLE" && !form.checkpointId) return "Choose which due date you finished."
  if (!form.doneOn) return "Choose the day you did it."
  if (!/^https?:\/\//i.test(form.proofUrl.trim())) return "Paste a link to your proof. It must start with https://."
  return null
}

export function toEntryInput(line: NamedLine, form: EntryForm): KpiEntryInput {
  return {
    lineId: line.id,
    checkpointId: line.kind === "DELIVERABLE" ? form.checkpointId : null,
    doneOn: form.doneOn,
    quantity: line.kind === "COUNT" ? form.quantity.trim() : null,
    part: line.kind === "RATE" ? Number(form.part) : null,
    whole: line.kind === "RATE" ? Number(form.whole) : null,
    proofUrl: form.proofUrl.trim(),
    note: form.note.trim() || null,
  }
}

export function entryText(line: NamedLine, entry: Pick<KpiEntry, "quantity" | "part" | "whole" | "checkpointId">): string {
  if (entry.quantity !== null) return withUnit(entry.quantity, line)
  if (entry.part !== null) return `${entry.part} of ${entry.whole}`
  return line.checkpoints.find((point) => point.id === entry.checkpointId)?.label ?? "Due date"
}

/* ---- monthly checks and the final score ---- */

const LONG_MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

/** "2026-12" is "December 2026". */
export function monthLabel(month: string): string {
  const [year, number] = month.split("-").map(Number)
  return `${LONG_MONTHS[number - 1]} ${year}`
}

/** `today` is a day like 2027-01-04. */
export function monthStatus(month: KpiReviewMonth, today: string): { label: string; tone: "neutral" | "yellow" | "red" | "green" } {
  if (month.latest) return month.changed ? { label: "Changed after check", tone: "yellow" } : { label: "Checked", tone: "green" }
  if (!month.isFinished) return { label: "Not finished yet", tone: "neutral" }
  return today > month.checkBy ? { label: "Late to check", tone: "red" } : { label: `Check by ${dayLabel(month.checkBy)}`, tone: "yellow" }
}

/** The first thing to do before the final score. Null when HR can save it. */
export function finalStep({ months, final }: Pick<KpiReviews, "months" | "final">, period: KpiPeriod): string | null {
  if (!final.isPeriodOver) return `You can save the final score after ${dayLabel(period.to)}, when every month is checked.`
  const unchecked = months.filter((month) => !month.latest).map((month) => monthLabel(month.month))
  if (unchecked.length > 0) return `Check every month first. Not checked yet: ${unchecked.join(", ")}.`
  if (final.waitingCount > 0) {
    return `${final.waitingCount} ${final.waitingCount === 1 ? "result is" : "results are"} still waiting for HR. Accept or refuse ${final.waitingCount === 1 ? "it" : "them"} first.`
  }
  return null
}
