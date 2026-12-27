"use client"

import type { ReactNode } from "react"
import Link from "next/link"

import { Heading } from "@/components/ds/heading"
import { Text } from "@/components/ds/text"
import { FORECAST_LABEL } from "@/components/sales/shared/forecast"
import type { ForecastKey } from "@/lib/api/types"
import { shareOf } from "@/lib/sales-overview"
import { cn } from "@/lib/utils"

/** The chart pieces of the Overview pages. What each color means is in DESIGN.md, "Color". */

export const FOCUS = "focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"

/** How sure we are, in plain words, and the fill for it. */
export const FORECAST_FILL: Record<ForecastKey, { fill: string; words: string; label: string }> = {
  PIPELINE: { fill: "bg-chart-early text-ink", words: "early, not sure", label: FORECAST_LABEL.PIPELINE },
  BEST_CASE: { fill: "bg-chart-likely text-ink", words: "good chance", label: FORECAST_LABEL.BEST_CASE },
  COMMIT: { fill: "bg-info-ink text-on-dark", words: "almost certain", label: FORECAST_LABEL.COMMIT },
  NOT_SET: { fill: "bg-ink-faint text-ink", words: "no sales stage yet", label: FORECAST_LABEL.NOT_SET },
}

export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className={cn("inline-flex items-center rounded-sm text-body-sm font-semibold hover:underline pointer-coarse:min-h-11", FOCUS)}>
      {children}
      <span aria-hidden className="ml-1">→</span>
    </Link>
  )
}

export function ChartCard({
  title,
  sub,
  link,
  className,
  children,
}: {
  title: string
  sub?: string
  link?: { href: string; label: string }
  className?: string
  children: ReactNode
}) {
  return (
    <section className={cn("flex min-w-0 flex-col gap-4 rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5", className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
        <div className="min-w-0">
          <Heading level="card" as="h2">{title}</Heading>
          {sub ? <Text variant="muted">{sub}</Text> : null}
        </div>
        {link ? <MoreLink href={link.href}>{link.label}</MoreLink> : null}
      </div>
      {children}
    </section>
  )
}

export function Legend({ items }: { items: { fill: string; label: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-muted">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", item.fill)} />
          {item.label}
        </li>
      ))}
    </ul>
  )
}

/** One bar. The number is always written next to it, so the bar itself is hidden from a screen reader. */
export function Bar({ share, fill, className, track = true }: { share: number; fill: string; className?: string; track?: boolean }) {
  return (
    <span aria-hidden className={cn("block h-3 w-full rounded-r-sm", track && "bg-surface-sunken", className)}>
      <span className={cn("block h-full rounded-r-sm", fill)} style={{ width: `${share}%` }} />
    </span>
  )
}

/** Money won, with a line where the target is. */
export function TargetBar({ won, target, max }: { won: number; target: number | null; max: number }) {
  return (
    <span aria-hidden className="relative block">
      <Bar share={shareOf(won, max)} fill="bg-info" />
      {target !== null ? (
        <span className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${shareOf(target, max)}%` }} />
      ) : null}
    </span>
  )
}

export interface Segment { value: number; fill: string; text?: string; label: string }

/** Parts of one bar, side by side. A part too narrow for its number still says it in the label. */
export function Segments({ parts, total, className }: { parts: Segment[]; total: number; className?: string }) {
  const shown = parts.filter((part) => part.value > 0)
  return (
    <span
      role="img"
      aria-label={shown.map((part) => `${part.text ?? part.value} ${part.label}`).join(", ") || "None"}
      className={cn("flex h-7 min-w-0 gap-0.5 text-caption font-semibold", className)}
    >
      {shown.map((part) => {
        const share = shareOf(part.value, total)
        return (
          <span
            key={part.label}
            title={`${part.label}: ${part.text ?? part.value}`}
            className={cn("flex items-center justify-center overflow-hidden rounded-sm tabular-nums", part.fill)}
            style={{ width: `${share}%` }}
          >
            {share >= 6 ? (part.text ?? part.value) : null}
          </span>
        )
      })}
    </span>
  )
}

/** The words after a chart: what is left out of it, or the total. */
export function ChartNote({ children }: { children: ReactNode }) {
  return (
    <div className="mt-auto border-t border-line pt-3">
      <p className="max-w-[68ch] text-body-sm text-ink-soft">{children}</p>
    </div>
  )
}
