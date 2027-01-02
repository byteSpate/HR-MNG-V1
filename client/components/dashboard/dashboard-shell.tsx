"use client"

import { Suspense, useEffect } from "react"
import { usePathname, useRouter } from "next/navigation"

import { cn } from "@/lib/utils"
import { ROLE_ROUTES } from "@/lib/auth/role-routes"
import { guardDecision, roleMayOpen } from "@/lib/auth/return-to"
import { useSession } from "@/lib/auth/session-context"
import { Header } from "@/components/dashboard/header"
import { Sidebar } from "@/components/dashboard/sidebar"
import { GuideProvider } from "@/components/guide/guide-provider"
import { ImportantAnnouncementDialog } from "@/components/announcements/important-announcement-dialog"
import { WhatsNewDialog } from "@/components/guide/whats-new-dialog"
import { SidebarProvider } from "@/components/ui/sidebar"
import type { NavGroup } from "@/components/dashboard/types"
import { useTrackInAppMoves } from "@/lib/nav/in-app-back"

export function DashboardShell({
  navGroups,
  rootHref,
  tone = "default",
  systemLabel,
  accessLabel,
  badges,
  mainClassName = "max-w-page 2xl:max-w-page-wide",
  profileHref: profileHrefOverride,
  headerAction,
  children,
}: {
  navGroups: NavGroup[]
  rootHref: string
  /** The one visual difference between the role dashboards and the Sales
      Hub: a lighter sidebar. Defaults to today's value, so the five role
      layouts render unchanged. */
  tone?: "default" | "sales"
  /** The content cap. Defaults to today's value; the Sales Hub passes a
      wider one — its tables want more columns than a role dashboard's. */
  mainClassName?: string
  /** Overrides the derived `${rootHref}/profile`. The Sales Hub has no
      profile page of its own — the account menu there needs to point at
      the person's actual role dashboard's profile instead, which is not
      derivable from `rootHref="/sales"`. */
  profileHref?: string
  /** Which system the rail belongs to. Defaults to "HR & Payroll" inside
      Sidebar; the hub passes its own name. */
  systemLabel?: string
  /** A second permission axis worth naming on screen — the hub's "Sales
      Admin" / "Sales User". Nothing else passes it. */
  accessLabel?: string
  /** Optional module-specific badge payload. When present, Sidebar does not
      ask the HR dashboard endpoint for unrelated counts. */
  badges?: Record<string, number>
  /** A button in the top bar, left of the bell. The Sales Hub's "+ Add" on a phone. */
  headerAction?: React.ReactNode
  children: React.ReactNode
}) {
  // Lets a detail page's Back return to the list as it was left.
  useTrackInAppMoves()
  // Every role group has a `/profile` route under its own root, so this is
  // derivable rather than another prop each layout has to remember to pass —
  // true for all five role dashboards, not for the Sales Hub above.
  const profileHref = profileHrefOverride ?? `${rootHref}/profile`

  // The five role areas guard themselves. `proxy.ts` only sees that a cookie
  // exists, so a spent cookie and a wrong role are caught here. The Sales Hub is
  // not one of them: it is entered by sales role, and its own shell decides.
  const { user, status } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const isRoleArea = Object.values(ROLE_ROUTES).includes(rootHref)
  const blocked =
    isRoleArea &&
    (status === "unauthenticated" || (status === "authenticated" && !!user && !roleMayOpen(user, rootHref)))

  useEffect(() => {
    if (!isRoleArea) return
    const decision = guardDecision({ status, user, area: rootHref, pathname, search: window.location.search })
    if (decision.action === "go") router.replace(decision.to)
  }, [isRoleArea, status, user, rootHref, pathname, router])

  // Nothing is drawn while the person is being sent elsewhere, so an employee
  // never sees an admin page's frame flash up on the way out.
  if (blocked) return null

  return (
    // The primitive's default width is 16rem; ours is 236px. It sets the
    // variable as an inline style on its own wrapper, so this style prop —
    // spread after the defaults — is the override point. Editing the vendored
    // constant would be undone by the next `shadcn add`.
    <SidebarProvider style={{ "--sidebar-width": "236px" } as React.CSSProperties}>
      <Sidebar
        navGroups={navGroups}
        rootHref={rootHref}
        profileHref={profileHref}
        tone={tone}
        systemLabel={systemLabel}
        accessLabel={accessLabel}
        externalBadges={badges}
      />
      {/* Deliberately not SidebarInset: that renders its own <main>, and the
          content area below already is one. Nested <main> is invalid. */}
      <GuideProvider>
        <div className="flex min-w-0 flex-1 flex-col">
          <Header profileHref={profileHref} action={headerAction} />
          <main className={cn("mx-auto flex w-full flex-1 flex-col px-4 pb-8 sm:px-6 lg:px-8", mainClassName)}>
            {children}
          </main>
        </div>
        <WhatsNewDialog />
        <Suspense fallback={null}>
          <ImportantAnnouncementDialog />
        </Suspense>
      </GuideProvider>
    </SidebarProvider>
  )
}
