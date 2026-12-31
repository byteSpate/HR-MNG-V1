/**
 * Where each KPI that the app counts gets its numbers. A source gives a list of
 * records, never a bare number, so the number and the list behind it cannot
 * disagree. A new KPI needs one entry here and one in `kpi.metrics.ts`.
 */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { formatDateOnly, parseDateOnly } from "../../utils/dates"
import { officeDateOf, officeInstantOf } from "../attendance/attendance.time"
import { dec, sum, toMoneyString } from "../payroll/payroll.money"
import {
  ACCOUNTS_VISITED,
  CUSTOMER_MEETINGS,
  CUSTOMER_VISITS,
  FOLLOW_UPS_ON_TIME,
  OPPORTUNITIES_OPENED,
  OPPORTUNITIES_WON,
  VALUE_OF_DEALS_WON,
} from "./kpi.metrics"
import type { KpiPeriodRange } from "./kpi.period"
import {
  accountsVisitedByEmployee,
  countOpenedWithNoOwner,
  countUnsureFollowUps,
  countUnsureMeetings,
  countUnsureVisits,
  followUpsByEmployee,
  meetingsByEmployee,
  openedByEmployee,
  visitsByEmployee,
} from "./kpi.source.sales"
import { countWinsWithMissingData, countWinsWithNoPrice, winsByEmployee, type WinEvidence } from "./kpi.source.won"

export type Db = Prisma.TransactionClient | typeof prisma

/** One record behind a number. */
export interface EvidenceItem {
  /** The deal, the meeting or the task. */
  id: string
  /** The deal number, for the records that have one. */
  serial: string | null
  /** The Dhaka day that decides which month it belongs to, like 2026-12-31. */
  on: string
  /** For a percentage: false when it was due but not done well. Always true for a count. */
  counted: boolean
  /** For a follow-up: the day Done was pressed, or null when it is not done. */
  doneOn?: string | null
  /**
   * For a KPI that adds up money: the price, or null when the deal has none.
   * Private. Send it only to somebody who can open the deal in the Sales Hub.
   */
  amount?: string | null
}

/** The money of these records. A deal with no price adds 0. */
export const moneyOf = (items: readonly EvidenceItem[]) => sum(items.map((item) => dec(item.amount ?? 0)))

/** By `evidenceKey`. A key that is present with an empty list is a real zero. */
export type EvidenceByMetric = Map<string, EvidenceItem[]>

export interface SourceInput {
  employeeIds: string[]
  period: KpiPeriodRange
  /** The office day today. */
  today: Date
}

interface Source {
  /** One query, however many people there are. */
  read: (input: SourceInput, db: Db) => Promise<Map<string, EvidenceItem[]>>
  /** Records that nobody gets credit for, because something in them is missing. */
  countMissing: (employeeId: string, period: KpiPeriodRange) => Promise<number>
}

const winItem = (win: WinEvidence): EvidenceItem => ({
  id: win.opportunityId, serial: win.serial, on: formatDateOnly(officeDateOf(win.wonAt)), counted: true,
})

const winsAs = (toItem: (win: WinEvidence) => EvidenceItem, shared: boolean): Source["read"] => async (input, db) =>
  new Map([...(await winsByEmployee({ ...input, shared }, db))].map(([id, { evidence }]) => [id, evidence.map(toItem)]))

const SOURCES: Record<string, Source> = {
  [OPPORTUNITIES_WON]: {
    read: winsAs(winItem, true),
    // The whole company: without a winner or a date we cannot say whose or when.
    countMissing: () => countWinsWithMissingData(),
  },
  [VALUE_OF_DEALS_WON]: {
    read: winsAs((win) => ({ ...winItem(win), amount: win.amount && toMoneyString(win.amount) }), false),
    countMissing: countWinsWithNoPrice,
  },
  [OPPORTUNITIES_OPENED]: { read: openedByEmployee, countMissing: (_employeeId, period) => countOpenedWithNoOwner(period) },
  [ACCOUNTS_VISITED]: { read: accountsVisitedByEmployee, countMissing: countUnsureVisits },
  [CUSTOMER_MEETINGS]: { read: meetingsByEmployee, countMissing: countUnsureMeetings },
  [CUSTOMER_VISITS]: { read: visitsByEmployee, countMissing: countUnsureVisits },
  [FOLLOW_UPS_ON_TIME]: { read: followUpsByEmployee, countMissing: countUnsureFollowUps },
}

interface CountedLine {
  metricKey: string | null
  countFrom: Date | string | null
}

const dayOf = (day: Date | string) => (typeof day === "string" ? day : formatDateOnly(day))

/**
 * Two lines can count the same thing from different days, so each needs its own
 * list: "OPPORTUNITIES_OPENED", or "OPPORTUNITIES_OPENED@2026-11-01" from an earlier day.
 */
export const evidenceKey = ({ metricKey, countFrom }: CountedLine): string | null =>
  metricKey && (countFrom ? `${metricKey}@${dayOf(countFrom)}` : metricKey)

const metricOf = (key: string) => key.split("@")[0]

const rangeFor = (key: string, period: KpiPeriodRange): KpiPeriodRange => {
  const from = key.split("@")[1]
  return from ? { ...period, start: officeInstantOf(parseDateOnly(from), "00:00") } : period
}

export const evidenceKeysOf = (lines: readonly CountedLine[]): string[] => [
  ...new Set(lines.flatMap((line) => (line.metricKey && SOURCES[line.metricKey] ? [evidenceKey(line)!] : []))),
]

/** Everything found for one metric, whatever day it was counted from. Each record once. */
export function evidenceOfMetric(evidence: EvidenceByMetric, metricKey: string): EvidenceItem[] {
  const items = [...evidence].flatMap(([key, list]) => (metricOf(key) === metricKey ? list : []))
  return [...new Map(items.map((item) => [item.id, item])).values()]
}

/** Reads one query for each key, one after the other: a transaction has only one connection. */
export async function readEvidence(
  { keys, period, ...input }: SourceInput & { keys: string[] },
  db: Db = prisma
): Promise<Map<string, EvidenceByMetric>> {
  const byEmployee = new Map<string, EvidenceByMetric>(input.employeeIds.map((id) => [id, new Map()]))
  if (byEmployee.size === 0) return byEmployee
  for (const key of keys) {
    const items = await SOURCES[metricOf(key)].read({ ...input, period: rangeFor(key, period) }, db)
    for (const [id, evidence] of byEmployee) evidence.set(key, items.get(id) ?? [])
  }
  return byEmployee
}

export async function countMissing(keys: string[], employeeId: string, period: KpiPeriodRange) {
  // A win with no winner is missing from the value too.
  const metrics = keys.map(metricOf)
  const metricKeys = [...new Set(metrics.includes(VALUE_OF_DEALS_WON) ? [OPPORTUNITIES_WON, ...metrics] : metrics)]
  // One notice for each metric, over the longest time that a line counts it.
  const longest = (metricKey: string) =>
    keys.filter((key) => metricOf(key) === metricKey).map((key) => rangeFor(key, period)).reduce((a, b) => (b.start < a.start ? b : a), period)
  const counts = await Promise.all(metricKeys.map((key) => SOURCES[key].countMissing(employeeId, longest(key))))
  return metricKeys.map((metricKey, i) => ({ metricKey, count: counts[i] })).filter((row) => row.count > 0)
}
