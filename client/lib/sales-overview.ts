import type { HeatmapOverviewProduct, PaymentRow, SalesActionRow } from "@/lib/api/types"

const LAKH = 100_000

/**
 * "৳12.5 lakh", or the full amount under one lakh. For reading only: a rounded
 * figure is never added up or sent back. Five decimals show every taka.
 */
export function lakh(amount: string | number, decimals = 2): string {
  const value = Number(amount)
  if (Math.abs(value) < LAKH) return `৳${value.toLocaleString("en-IN", { maximumFractionDigits: 0 })}`
  return `৳${lakhNumber(value, decimals)} lakh`
}

/** The number alone, for a label over a bar in a chart that says "in lakh taka". */
export const lakhNumber = (amount: string | number, decimals = 1): string =>
  (Number(amount) / LAKH).toLocaleString("en-IN", { maximumFractionDigits: Number(amount) < LAKH ? 2 : decimals })

export function gapText(won: string | number, target: string | number): string {
  const gap = Number(target) - Number(won)
  if (gap === 0) return "on target"
  return gap > 0 ? `${lakh(gap)} to go` : `${lakh(-gap)} over`
}

/** 0 to 100, for the width or height of a bar. */
export const shareOf = (part: number, whole: number): number =>
  whole > 0 ? Math.min(100, Math.max(0, (part / whole) * 100)) : 0

export const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`
export const opportunities = (count: number) => plural(count, "Opportunity", "Opportunities")

const URGENT_FIRST = ["closing", "tasks", "quiet", "stuck", "minutes", "removals", "funnel", "unverified"]

/**
 * The lines with work, most urgent first, and the lines with none. A line the
 * server marks as information only (a full diary) comes after the real work, and
 * says nothing when it is empty: an empty funnel is not good news.
 */
export function workToDo(rows: SalesActionRow[]): { todo: SalesActionRow[]; clear: SalesActionRow[] } {
  const place = (row: SalesActionRow) => {
    const at = URGENT_FIRST.indexOf(row.key)
    return (row.tone === "neutral" ? 100 : 0) + (at === -1 ? URGENT_FIRST.length : at)
  }
  return {
    todo: rows.filter((row) => row.count > 0).sort((a, b) => place(a) - place(b)),
    clear: rows.filter((row) => row.count === 0 && row.tone !== "neutral"),
  }
}

/** Whole days after the due day. 0 on the due day and before it. Both are "YYYY-MM-DD". */
export const daysLate = (dueDate: string, today: string): number =>
  Math.max(0, Math.round((Date.parse(today) - Date.parse(dueDate)) / 86_400_000))

const LATE = [
  { name: "Not due yet", from: 0, to: 0 },
  { name: "1 to 30 days late", from: 1, to: 30 },
  { name: "31 to 60 days late", from: 31, to: 60 },
  { name: "More than 60 days late", from: 61, to: Infinity },
]

/** Money still owed, by how late it is. Added in paisa, so no taka is lost. */
export function lateBuckets(rows: PaymentRow[], today: string) {
  return LATE.map(({ name, from, to }) => {
    const here = rows.filter((row) => {
      const late = daysLate(row.dueDate, today)
      return late >= from && late <= to
    })
    return { name, rows: here, balance: here.reduce((total, row) => total + Math.round(Number(row.balance) * 100), 0) / 100 }
  })
}

/** Products under their group's title, in the list's own order. */
export function byGroup(products: HeatmapOverviewProduct[]) {
  const groups = new Map<string, HeatmapOverviewProduct[]>()
  for (const product of products) groups.set(product.groupTitle, [...(groups.get(product.groupTitle) ?? []), product])
  const add = (list: HeatmapOverviewProduct[], key: "green" | "red" | "notChecked") => list.reduce((n, p) => n + p[key], 0)
  return [...groups].map(([title, list]) => ({
    title, products: list, green: add(list, "green"), red: add(list, "red"), notChecked: add(list, "notChecked"),
  }))
}
