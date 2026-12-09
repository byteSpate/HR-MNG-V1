import type { ReactNode } from "react"

import type { IconName } from "@/components/dashboard/icons"

export type Tone = "green" | "yellow" | "red" | "neutral"

export const tones: Record<Tone, { bg: string; color: string }> = {
  green: { bg: "var(--color-success-soft)", color: "var(--color-success)" },
  yellow: { bg: "var(--color-warning-soft)", color: "var(--color-warning)" },
  red: { bg: "var(--color-danger-soft)", color: "var(--color-danger)" },
  neutral: { bg: "var(--color-neutral-soft)", color: "var(--color-ink)" },
}

export type Stat = {
  label: string
  value: string
  sub: string
  tag: string
  tone: Tone
  /**
   * Absent when the stat has no real history — which is most of them. Only
   * headcount, payroll totals and attendance rate have anything stored to
   * draw from; everything else is current-state. Absent means "no series
   * exists", never "not loaded", and the server sends no array of zeros: a
   * fake sparkline is worse than none, being indistinguishable from a real
   * one.
   */
  bars?: number[]
  hotBar?: number
  href?: string
  /** This card's query failed. Its siblings still rendered. */
  failed?: boolean
  /**
   * What the stat is about, as a meaning the server sends ("target",
   * "margin"). The card maps it to an icon; an unknown or absent one renders
   * no icon, so the role dashboards that send none look as they did.
   */
  icon?: string
}

export type ActivityItem = {
  initial: string
  tone: Tone
  title: string
  meta: string
  status?: string
  statusTone?: Tone
  time: string
}

export type TableCell = {
  text?: string
  sub?: string
  weight?: number
  tag?: string
  tone?: Tone
  /**
   * A glyph key from the server (an `AuditEntity` name), resolved to a real
   * icon by `data-table`. Unknown keys render nothing rather than a fallback
   * glyph, so a new entity server-side degrades quietly.
   */
  icon?: string
  /** Rendered instead of text/tag — the escape hatch for per-row action buttons. */
  node?: ReactNode
}

export type SubpageData = {
  kicker: string
  title: string
  sub: string
  cta: string
  stats: { label: string; value: string; sub: string }[]
  tableTitle: string
  cols: string
  headers: string[]
  rows: TableCell[][]
}

export type ChartBar = {
  label: string
  display: string
  height: number
}

export type NavChild = {
  label: string
  href: string
}

/**
 * No `badge` here. Counts come from the dashboard payload, keyed by `href` —
 * a literal in a nav config is a number that was true once and drifts
 * silently forever after. A parent's badge is the sum of its children's,
 * counted from that same payload for the same reason.
 */
export type NavItem = {
  label: string
  href: string
  icon: IconName
  /**
   * Present only where an item genuinely holds several different pages, each
   * with its own route. A page that holds three things as tabs behind one URL
   * cannot be linked to, and the back button does not move between them.
   *
   * Never one child: an item with a single child is worse than a plain link,
   * hiding a page behind a click for no reason. A parent with children
   * expands rather than navigating, so its own `href` is used only to decide
   * which group opens on load.
   */
  children?: NavChild[]
}

export type NavGroup = {
  label: string
  items: NavItem[]
}
