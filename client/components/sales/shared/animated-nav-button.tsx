"use client"

import { useEffect, useRef } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import type { RemixiconComponentType } from "@remixicon/react"

import { celebrate } from "@/components/sales/shared/celebrate"
import { FILL } from "@/lib/design/fills"
import { cn } from "@/lib/utils"

// Holding the page change back this long lets the press register before the
// page swaps. Short enough that it never reads as waiting. The click effect
// itself lives on <body>, so it keeps playing after the page has changed.
const NAVIGATE_DELAY_MS = 160

/**
 * The pill behind SalesHubButton and BackToDashboardButton: the way into the
 * Sales Hub and the way back. Each caller decides whether to show it and where
 * it goes; this owns the look, the hover and the click.
 *
 * - The fill is the theme's main button colour (FILL.action), so it is green
 *   in Deep green and Light menu and black in Legacy, and hovers the same way
 *   every other button does.
 * - Hover adds a soft glow in the same colour and lifts the pill 1px. It is
 *   still at rest: this sits in the header of every page.
 * - A plain left click plays `celebrate` (a ripple and confetti from under the
 *   button), then changes the page. A modified click (new tab, new window) is
 *   left alone, so it keeps working like a link. With less motion asked for,
 *   there is no effect and no wait.
 * - The label collapses to the icon below `sm`, where the header has no room.
 */
export function AnimatedNavButton({
  href,
  ariaLabel,
  label,
  icon: Icon,
}: {
  href: string
  ariaLabel: string
  label: string
  icon: RemixiconComponentType
}) {
  const router = useRouter()
  const navigateTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (navigateTimer.current) clearTimeout(navigateTimer.current)
    }
  }, [])

  function handleClick(event: React.MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return
    }
    event.preventDefault()
    if (navigateTimer.current) clearTimeout(navigateTimer.current)

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      router.push(href)
      return
    }

    celebrate(event.currentTarget)
    navigateTimer.current = setTimeout(() => router.push(href), NAVIGATE_DELAY_MS)
  }

  return (
    <Link
      href={href}
      aria-label={ariaLabel}
      onClick={handleClick}
      className={cn(
        FILL.action,
        "inline-flex h-8.5 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-caption font-bold",
        "shadow-[0_1px_2px_color-mix(in_srgb,var(--color-ink)_20%,transparent)]",
        "transition-[background-color,transform,box-shadow] duration-150 ease-out-quint",
        "hover:-translate-y-px hover:shadow-[0_0_0_4px_color-mix(in_srgb,var(--color-action)_22%,transparent),0_8px_18px_-8px_color-mix(in_srgb,var(--color-action)_70%,transparent)]",
        "active:translate-y-0 active:scale-97",
        "outline-offset-3 focus-visible:outline-2 focus-visible:outline-action",
        "motion-reduce:transition-[background-color,box-shadow] motion-reduce:hover:translate-y-0 motion-reduce:active:scale-100"
      )}
    >
      <Icon className="size-4" aria-hidden />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  )
}
