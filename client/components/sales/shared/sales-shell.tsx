"use client"

import { useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"

import { DashboardShell } from "@/components/dashboard/dashboard-shell"
import { navGroups } from "@/components/sales/shared/nav-config"
import { OverviewPersonProvider } from "@/components/sales/dashboard/overview-person"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { IDidThisButton } from "@/components/sales/tasks/i-did-this-dialog"
import { ROLE_ROUTES } from "@/lib/auth/role-routes"
import { loginPathFor } from "@/lib/auth/return-to"
import { useSession } from "@/lib/auth/session-context"
import { useTrackInAppMoves } from "@/lib/nav/in-app-back"
import { getSalesDashboardPart } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import { salesRoleFlags } from "@/lib/sales-role"

/**
 * Turns the signed-in session into the hub's nav tree.
 *
 * A Server Component layout — the shape every role layout uses — has no
 * access to the session: it resolves client-side, after the silent refresh
 * on mount. The nav tree here depends on `salesRole`, which only exists in
 * that session, so this stays a client component even though the five role
 * layouts mount `DashboardShell` directly.
 *
 * This is also the only route-group shell of the five that gates on
 * anything beyond "signed in" — `client/proxy.ts` is a cookie-presence
 * check, the same UX-only guard every role route already relies on, and it
 * cannot read `salesRole` (an opaque refresh-token cookie, not a decodable
 * claim) without a second network round trip. `requireSales` on the server
 * is the actual authorization boundary and was never in question — this
 * redirect exists so a signed-in employee typing /sales into the address
 * bar lands somewhere real instead of staring at an empty hub shell with
 * no way in, which is a materially worse experience here than it is on
 * /admin or /finance: `salesRole` is optional and most employees do not
 * hold it, where a role mismatch on the other five routes is not a path
 * anyone reaches by anything other than a typo.
 */
export function SalesShell({ children }: { children: React.ReactNode }) {
  const { accessToken, user, status } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  useTrackInAppMoves()
  const canEnter = !!user && (user.role === "SUPER_ADMIN" || !!user.salesRole)

  // Two ways to be in the wrong place, needing different destinations. The
  // second was missing: when the silent refresh fails — a stale or expired
  // refresh cookie, which `client/proxy.ts` cannot catch because it only
  // checks the cookie is *present* — status settles on "unauthenticated" and
  // nothing moved, leaving a visitor inside an empty hub shell whose every
  // panel then failed to load.
  const wrongRole = status === "authenticated" && !!user && !canEnter
  const signedOut = status === "unauthenticated"
  const { isAdmin, isLead: isSalesAdmin } = salesRoleFlags(user)
  const { can } = useSalesPermissions()
  // Only the counts for the menu. This runs on every Sales page.
  const dashboard = useQuery({
    queryKey: salesKeys.dashboard("actions", isSalesAdmin ? "all" : undefined),
    queryFn: () => getSalesDashboardPart(accessToken!, "actions", isSalesAdmin ? "all" : undefined),
    enabled: status === "authenticated" && !!accessToken && canEnter,
  })
  // Summed by prefix from the overview's badges, which are keyed by each row's
  // own link, so a nav badge and the row it came from cannot disagree.
  const badgeFor = (prefix: string) =>
    Object.entries(dashboard.data?.badges ?? {})
      .filter(([href]) => href.startsWith(prefix))
      .reduce((sum, [, count]) => sum + count, 0)
  const opportunityBadge = badgeFor("/opportunities")

  useEffect(() => {
    if (wrongRole && user) router.replace(ROLE_ROUTES[user.role])
    else if (signedOut) router.replace(loginPathFor(pathname, window.location.search))
  }, [wrongRole, signedOut, user, router, pathname])

  if (wrongRole || signedOut) {
    return null
  }

  return (
    <DashboardShell
      // `employeeCode` is the session's one signal for "this login has an
      // Employee row" — attached on login and re-attached on refresh for
      // staff, absent for the three administrative roles, which have no
      // Employee row at all. Accounts are owned by employees, so its absence
      // means this person can never own one.
      navGroups={navGroups({ canOwnAccounts: !!user?.employeeCode, canTeam: isSalesAdmin || can("team.dashboard"), isAdmin })}
      rootHref="/sales"
      headerAction={salesRoleFlags(user).isSeller ? <IDidThisButton place="top-bar" /> : null}
      tone="sales"
      systemLabel="Techno Sales Hub"
      // A Super Admin holds no salesRole but is treated as a Sales Admin by
      // requireSales, so the rail names what they can actually do here rather
      // than what their row happens to store.
      accessLabel={
        user?.salesRole === "SALES_ADMIN" || user?.role === "SUPER_ADMIN"
          ? "Sales Admin"
          : user?.salesRole === "SALES_MANAGER"
            ? "Sales Manager"
            : user?.salesRole === "SALES_USER"
            ? "Sales User"
            : undefined
      }
      badges={{
        "/sales/opportunities": opportunityBadge,
        // Exact keys for these two: "/meetings/minutes" starts with
        // "/meetings", so a prefix sum would count the minutes row into Meetings.
        "/sales/meetings": dashboard.data?.badges["/meetings"] ?? 0,
        "/sales/meetings/minutes": dashboard.data?.badges["/meetings/minutes"] ?? 0,
        // The same for the funnel: an admin's number is the people not yet
        // walked last week, while a writer's is a count of their own live
        // deals, which is information rather than work, so it gets no badge.
        // Keyed "/funnel" for both, so the read is gated here, not on the key.
        "/sales/funnel": isSalesAdmin ? (dashboard.data?.badges["/funnel"] ?? 0) : 0,
        "/sales/tasks": badgeFor("/tasks"),
        // Only a Sales Admin has a number: the Owners' removal requests wait
        // for them in a panel on Sales Settings. Keyed "/settings" on the
        // overview's badges like every other nav badge, so the card and this
        // number are one count.
        "/sales/settings": isSalesAdmin ? (dashboard.data?.badges["/settings"] ?? 0) : 0,
      }}
      // Wider than a role dashboard's cap on a normal screen: the accounts table
      // (Day 5) and, later, the Opportunities pipeline want more columns
      // than a role dashboard's panels ever did.
      mainClassName="max-w-page-wide"
      // The hub has no profile page of its own — this is the person's real
      // role dashboard's profile, the same page every other route's account
      // menu already points at.
      profileHref={user ? `${ROLE_ROUTES[user.role]}/profile` : undefined}
    >
      <OverviewPersonProvider>{children}</OverviewPersonProvider>
      {/* One tap from every Sales page (owner, 2026-11-02). Only a Sales User logs
          work this way. A Sales Admin or Super Admin reads the logs instead. */}
      {salesRoleFlags(user).isSeller ? <IDidThisButton place="floating" /> : null}
    </DashboardShell>
  )
}
