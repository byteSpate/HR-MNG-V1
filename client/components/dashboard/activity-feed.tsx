import Link from "next/link"

import { Tag } from "@/components/dashboard/tag"
import { tones } from "@/components/dashboard/types"
import type { DashboardActivityItem } from "@/lib/api/types"

/**
 * "2026-08-14T10:00:00.000Z" → "Aug 14".
 *
 * An absolute stamp rather than "2h ago": a relative one has to read the
 * clock during render, which makes the component impure and its output
 * dependent on when React happened to re-render it.
 */
const stamp = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" })

export function ActivityFeed({
  items,
  viewAllHref,
}: {
  items: DashboardActivityItem[]
  viewAllHref: string
}) {
  return (
    <div className="min-w-0 rounded-md border border-line bg-surface px-4 py-4 sm:px-5 sm:py-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="text-lead font-bold">Recent activity</div>
        <Link href={viewAllHref} className="text-caption font-semibold hover:underline inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">
          View all
        </Link>
      </div>

      {items.length === 0 ? (
        // An empty state, not a spinner that never resolves. A new employee
        // genuinely has no history, and that is a fact rather than a failure.
        <div className="py-6 text-body-sm text-ink-muted">
          Nothing has happened yet. Activity shows up here as you use the system.
        </div>
      ) : (
        <div className="flex flex-col">
          {items.map((item, i) => (
            <div
              key={`${item.time}-${item.title}`}
              className="flex items-center gap-4 py-2"
              style={{ borderTop: i === 0 ? "none" : "1px solid var(--color-surface-sunken)" }}
            >
              <div
                className="grid size-9 shrink-0 place-items-center rounded-sm text-body-sm font-extrabold"
                style={{ background: tones[item.tone].bg, color: tones[item.tone].color }}
              >
                {item.initial}
              </div>
              <div className="min-w-0 flex-1 leading-snug">
                <div className="text-body-sm font-semibold">{item.title}</div>
                <div className="text-caption text-ink-muted">{item.meta}</div>
              </div>
              {item.status ? <Tag label={item.status} tone={item.statusTone ?? "neutral"} /> : null}
              <span className="w-14 shrink-0 text-right text-caption text-ink-muted">
                {stamp(item.time)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
