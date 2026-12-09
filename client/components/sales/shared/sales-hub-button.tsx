"use client"

import { usePathname } from "next/navigation"
import { RiBuilding2Line } from "@remixicon/react"

import { AnimatedNavButton } from "@/components/sales/shared/animated-nav-button"
import { useSession } from "@/lib/auth/session-context"

/**
 * The one entry point into the Techno Sales Hub, in the header's icon cluster next
 * to the notification bell. Hidden while already inside the hub — see
 * `BackToDashboardButton`, which takes over the same slot there. The look,
 * hover and click effect live in `AnimatedNavButton`; this component is only
 * the eligibility check.
 *
 * Self-gated, the same way NotificationBell and HelpTrigger already are:
 * renders nothing for anyone without hub access, rather than a disabled
 * button advertising a room they cannot enter. One check, every dashboard —
 * a Super Admin passes without a salesRole, exactly as requireSales does
 * server-side; everyone else needs a granted salesRole.
 */
export function SalesHubButton() {
  const pathname = usePathname()
  const { user } = useSession()
  const canEnter = !!user && (user.role === "SUPER_ADMIN" || !!user.salesRole)
  if (!canEnter || pathname.startsWith("/sales")) return null

  return (
    <AnimatedNavButton
      href="/sales"
      ariaLabel="Open Techno Sales Hub"
      label="Techno Sales Hub"
      icon={RiBuilding2Line}
    />
  )
}
