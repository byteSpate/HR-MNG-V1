"use client"

import { usePathname } from "next/navigation"
import { RiArrowLeftLine } from "@remixicon/react"

import { AnimatedNavButton } from "@/components/sales/shared/animated-nav-button"
import { ROLE_ROUTES } from "@/lib/auth/role-routes"
import { useSession } from "@/lib/auth/session-context"

/**
 * The way back to a role dashboard, shown only inside the Sales Hub — the
 * mirror image of SalesHubButton, which hides itself in exactly this slot
 * for the same reason: a door back to where you already are is dead weight
 * in the header everywhere else. Same `AnimatedNavButton` underneath; this
 * component is only the route and session check.
 *
 * Destination is computed from the person's role, not from browser history,
 * which is empty on a fresh tab and wrong after a refresh. Shown whenever
 * the route is under /sales and the session has resolved, regardless of
 * salesRole — if you are on the page at all, you need a way back.
 */
export function BackToDashboardButton() {
  const pathname = usePathname()
  const { user } = useSession()
  if (!pathname.startsWith("/sales") || !user) return null

  return (
    <AnimatedNavButton
      href={ROLE_ROUTES[user.role]}
      ariaLabel="Back to your dashboard"
      label="Dashboard"
      icon={RiArrowLeftLine}
    />
  )
}
