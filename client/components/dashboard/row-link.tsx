"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { createIntent } from "@/lib/query/intent"

/** Told when a row is about to be opened, so a list can load its record early. */
export interface RowIntent {
  enter: (id: string) => void
  leave: () => void
  now: (id: string) => void
}

/**
 * A link stretched over the whole row or card (owner, 2026-10-18), so a click
 * anywhere opens the record. It is a real link, so a right-click or Ctrl+click
 * still opens a new tab. Buttons inside the row sit above it (`relative z-10`,
 * as RowActions does), so they keep their own job.
 *
 * With an `intent`, resting on the row also fetches the page behind it, which
 * would otherwise wait for the click. Only then: a list of 300 rows must not
 * fetch 300 pages.
 */
export function RowLink({ href, label, intent }: { href: string; label: string; intent?: RowIntent }) {
  const [warm, setWarm] = useState(false)
  const [page] = useState(() => createIntent(() => setWarm(true)))
  useEffect(() => page.leave, [page])

  return (
    <Link
      href={href}
      aria-label={label}
      prefetch={warm ? true : undefined}
      onPointerEnter={intent ? (e) => { if (e.pointerType === "mouse") { intent.enter(href); page.enter(href) } } : undefined}
      onPointerLeave={intent ? () => { intent.leave(); page.leave() } : undefined}
      onFocus={intent ? () => { intent.now(href); page.now(href) } : undefined}
      // z-1 (owner, 2026-12-10): a cell with an entrance animation (rise-in,
      // fill-mode both) paints in its own layer above a z-auto link, so a
      // click right on an account name or an Opportunity number did nothing.
      // Buttons and links inside a row sit higher still, at z-10.
      className="absolute inset-0 z-1 rounded-md focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
    />
  )
}
