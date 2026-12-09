"use client"

import { useState } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { RiArrowRightSLine, RiLoader4Line, RiLogoutBoxRLine } from "@remixicon/react"

import { cn } from "@/lib/utils"
import { BrandLogo } from "@/components/brand/brand"
import { icons } from "@/components/dashboard/icons"
import { UserAvatar } from "@/components/dashboard/user-avatar"
import { getDashboard } from "@/lib/api/dashboard"
import { useSession } from "@/lib/auth/session-context"
import { useIdentity } from "@/lib/auth/use-identity"
import { useSignOut } from "@/lib/auth/use-sign-out"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Sidebar as UiSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar"
import type { NavGroup, NavItem } from "@/components/dashboard/types"

// One visual difference between the role dashboards and the Sales Hub: the
// hub's sidebar is a lighter black. Same temperature, same white text —
// enough that you can tell where you are from a glance. No new palette
// enters the codebase; two already run side by side here.
const GRADIENT = {
  default: "from-rail to-rail-deep",
  sales: "from-rail to-rail-deep",
} as const

/** Shared so a parent row and a leaf row are the same control at a glance. */
function itemClasses(active: boolean) {
  return cn(
    "h-auto rounded px-3 py-2 text-body-sm transition-colors hover:bg-rail-ink/10 hover:text-rail-ink active:bg-rail-ink/10 active:text-rail-ink",
    active
      ? "bg-rail-active font-bold text-rail-active-ink data-active:bg-rail-active data-active:font-bold data-active:text-rail-active-ink"
      : "font-medium text-rail-muted"
  )
}

function NavBadge({ count }: { count?: number }) {
  if (!count) return null
  return (
    <span className="grid h-[17px] min-w-4.5 place-items-center rounded bg-line-strong px-1 text-caption font-extrabold text-ink-strong">
      {count}
    </span>
  )
}

function NavLeaf({
  item,
  active,
  badge,
  onNavigate,
}: {
  item: NavItem
  active: boolean
  badge?: number
  onNavigate: () => void
}) {
  const Icon = icons[item.icon]
  return (
    <SidebarMenuItem>
      {/* base-nova is Base UI under the hood: composition is the `render`
          prop, not `asChild`. */}
      <SidebarMenuButton
        render={<Link href={item.href} />}
        isActive={active}
        onClick={onNavigate}
        className={itemClasses(active)}
      >
        <Icon className={cn("size-[17px] shrink-0", active ? "opacity-100" : "opacity-75")} />
        <span className="flex-1">{item.label}</span>
        <NavBadge count={badge} />
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}

/**
 * An item that holds several pages, each with its own route.
 *
 * The parent expands rather than navigating: giving it a page of its own
 * would mean writing an overview that exists only to hold links. Its `href`
 * is used for the React key and nothing else.
 *
 * Nothing is persisted. One remembered accordion is not worth a storage key
 * that can come back empty and render a nav that looks broken.
 */
function NavParent({
  item,
  pathname,
  badges,
  onNavigate,
}: {
  item: NavItem
  pathname: string
  badges: Record<string, number>
  onNavigate: () => void
}) {
  const children = item.children ?? []
  const holdsCurrent = children.some(
    (child) => pathname === child.href || pathname.startsWith(`${child.href}/`)
  )
  const [open, setOpen] = useState(holdsCurrent)
  const [routeWasInside, setRouteWasInside] = useState(holdsCurrent)

  // Navigating into the group opens it. Deliberately one-way: it never
  // force-closes a group the reader opened on purpose.
  //
  // React's documented "adjusting state when a prop changes" — a setState
  // during render, which React applies before it commits. An effect here
  // would render the group closed and then immediately re-render it open,
  // which is both a flicker and what `react-hooks/set-state-in-effect`
  // exists to stop.
  if (holdsCurrent !== routeWasInside) {
    setRouteWasInside(holdsCurrent)
    if (holdsCurrent) setOpen(true)
  }

  const Icon = icons[item.icon]
  const panelId = `nav-${item.href.replace(/\W+/g, "-")}`
  // Counted from the same payload the children read. Two sources drift, and
  // a parent badge that disagrees with its children is the exact defect the
  // no-literals rule exists to prevent.
  const total = children.reduce((sum, child) => sum + (badges[child.href] ?? 0), 0)

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        onClick={() => setOpen((wasOpen) => !wasOpen)}
        aria-expanded={open}
        aria-controls={panelId}
        className={itemClasses(holdsCurrent)}
      >
        <Icon className={cn("size-[17px] shrink-0", holdsCurrent ? "opacity-100" : "opacity-75")} />
        <span className="flex-1 text-left">{item.label}</span>
        <NavBadge count={total} />
        <RiArrowRightSLine
          className={cn(
            "size-4 shrink-0 opacity-60 transition-transform duration-150 ease-out-quint motion-reduce:transition-none",
            open && "rotate-90"
          )}
          aria-hidden="true"
        />
      </SidebarMenuButton>

      {open ? (
        <SidebarMenuSub
          id={panelId}
          className="animate-in fade-in slide-in-from-top-1 mx-0 border-rail-ink/12 pl-3 duration-200 motion-reduce:animate-none"
        >
          {children.map((child) => {
            const active = pathname === child.href
            return (
              <SidebarMenuSubItem key={child.href}>
                <SidebarMenuSubButton
                  render={<Link href={child.href} />}
                  isActive={active}
                  onClick={onNavigate}
                  className={cn(
                    "h-auto rounded px-2.5 py-1.5 text-caption transition-colors hover:bg-rail-ink/10 hover:text-rail-ink active:bg-rail-ink/10 active:text-rail-ink",
                    active
                      ? "bg-rail-active font-bold text-rail-active-ink data-active:bg-rail-active data-active:font-bold data-active:text-rail-active-ink"
                      : "font-medium text-rail-muted"
                  )}
                >
                  <span className="flex-1">{child.label}</span>
                  <NavBadge count={badges[child.href]} />
                </SidebarMenuSubButton>
              </SidebarMenuSubItem>
            )
          })}
        </SidebarMenuSub>
      ) : null}
    </SidebarMenuItem>
  )
}

/**
 * The one leaf the page belongs to: the longest link the path sits at or
 * under. A plain prefix test lit two items at once as soon as one route
 * nested under another, as Meeting Minutes (/sales/meetings/minutes) does
 * under Meetings. The rail's own root is active on itself only, or it would
 * sit over every page.
 */
function activeLeafHref(groups: NavGroup[], pathname: string, rootHref: string): string | null {
  let best: string | null = null
  for (const item of groups.flatMap((group) => group.items)) {
    if (item.children?.length) continue
    const inside =
      item.href === rootHref
        ? pathname === item.href
        : pathname === item.href || pathname.startsWith(`${item.href}/`)
    if (inside && (best === null || item.href.length > best.length)) best = item.href
  }
  return best
}

export function Sidebar({
  navGroups,
  rootHref,
  profileHref,
  tone = "default",
  systemLabel = "HR & Payroll",
  accessLabel,
  externalBadges,
}: {
  navGroups: NavGroup[]
  rootHref: string
  profileHref: string
  tone?: "default" | "sales"
  /** Which system this rail belongs to. The five role dashboards are all
      "HR & Payroll"; the hub overrides it with its own name. */
  systemLabel?: string
  /** The viewer's standing *within* that system, when it is a second axis
      the role label does not cover — "Sales Admin" or "Sales User". Omitted
      everywhere else, where `role` already says it. */
  accessLabel?: string
  externalBadges?: Record<string, number>
}) {
  const pathname = usePathname()
  const activeHref = activeLeafHref(navGroups, pathname, rootHref)
  const { accessToken, status } = useSession()
  const { name, avatarUrl, subtitle, loading } = useIdentity()
  const { signOut, signingOut } = useSignOut()
  // Closing the drawer on navigation is ours to do — the sidebar primitive has
  // no router awareness, so without this the overlay stays sitting over the
  // page you just navigated to.
  const { setOpenMobile } = useSidebar()

  // The same `["dashboard"]` query the landing page uses, so a badge and the
  // card it mirrors are always the same number. Two sources drift, and the
  // one that drifts is always the one nobody is looking at.
  const { data } = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => getDashboard(accessToken!),
    enabled: externalBadges === undefined && status === "authenticated" && !!accessToken,
    // The sidebar only needs the badge counts, and the dashboard page keeps
    // this same data fresh. A minute is enough, and it stops a full dashboard
    // fetch on every focus and every remount.
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })
  const badges =externalBadges ?? data?.badges ?? {}

  return (
    <UiSidebar collapsible="offcanvas" className="border-r-0">
      <div className={cn("flex h-full flex-col border-r border-rail-edge bg-linear-to-b px-3 pt-[18px] pb-3.5 text-rail-ink", GRADIENT[tone])}>
        <SidebarHeader className="mb-1.5 gap-4 p-0 px-2.5 pt-1 pb-4">
          {/* The lockup already carries the tagline, so the only line worth
              adding here is which system you are in. */}
          <div className="grid gap-2">
            {/* The Light menu theme puts the logo on white, so it needs the light-surface file. */}
            <BrandLogo tone="dark" width={172} className="theme-light:hidden" />
            <BrandLogo tone="light" width={172} className="hidden theme-light:inline-flex" />
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 px-0.5">
              <span className="text-caption tracking-widest text-rail-muted">{systemLabel}</span>
              {/* Not decoration: a Sales Admin and a Sales User see the same
                  screens with different controls on them, and until now the
                  only way to tell which you held was to notice what was
                  missing. */}
              {accessLabel ? (
                <span className="rounded-full bg-rail-ink/12 px-2 py-0.5 text-caption font-bold tracking-wide text-rail-muted uppercase">
                  {accessLabel}
                </span>
              ) : null}
            </div>
          </div>
          <Separator className="bg-rail-ink/10" />
        </SidebarHeader>

        <SidebarContent className="flex-1 gap-0 overflow-y-auto">
          {navGroups.map((group) => (
            <SidebarGroup key={group.label} className="p-0">
              <SidebarGroupLabel className="h-auto px-3 pt-3.5 pb-1.5 text-caption font-bold tracking-[1.2px] text-rail-muted uppercase">
                {group.label}
              </SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu className="gap-0.5">
                  {group.items.map((item) =>
                    item.children?.length ? (
                      <NavParent
                        key={item.href}
                        item={item}
                        pathname={pathname}
                        badges={badges}
                        onNavigate={() => setOpenMobile(false)}
                      />
                    ) : (
                      <NavLeaf
                        key={item.href}
                        item={item}
                        active={item.href === activeHref}
                        badge={badges[item.href]}
                        onNavigate={() => setOpenMobile(false)}
                      />
                    )
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
        </SidebarContent>

        <SidebarFooter className="mt-3 flex-row items-center gap-1 rounded-md border border-rail-ink/[0.09] bg-rail-ink/[0.07] p-1.5 transition-colors duration-200 ease-out-quint hover:border-rail-ink/15 motion-reduce:transition-none">
          {loading ? (
            <div className="flex flex-1 items-center gap-2.5 px-1.5 py-1">
              <Skeleton className="size-8 shrink-0 rounded-full bg-rail-ink/12" />
              <div className="grid flex-1 gap-1.5">
                <Skeleton className="h-2.5 w-24 bg-rail-ink/12" />
                <Skeleton className="h-2 w-14 bg-rail-ink/12" />
              </div>
            </div>
          ) : (
            // The identity block was inert, which made "where do I edit my
            // details" a question the sidebar answered only via a nav item
            // five rows up. It is the most obvious thing to press here, so
            // now it goes where people expect.
            <Link
              href={profileHref}
              onClick={() => setOpenMobile(false)}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded px-1.5 py-1 transition-[transform,background-color] duration-150 ease-out-quint hover:bg-rail-ink/10 focus-visible:ring-2 focus-visible:ring-rail-ink/60 focus-visible:outline-none active:scale-99 motion-reduce:transition-none"
            >
              <UserAvatar name={name} avatarUrl={avatarUrl} className="size-8" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-caption font-semibold">{name}</div>
                <div className="truncate text-caption text-rail-muted">{subtitle}</div>
              </div>
            </Link>
          )}
          {/* Stays a raw button: a 28px icon-only control with bespoke dark
              styling gains nothing from ui/button and would fight it. */}
          <button
            type="button"
            onClick={signOut}
            disabled={signingOut}
            title="Sign out"
            aria-label="Sign out"
            className="grid size-7 shrink-0 place-items-center rounded text-rail-muted transition-[transform,color,background-color] duration-150 ease-out-quint hover:bg-rail-ink/10 hover:text-rail-ink focus-visible:ring-2 focus-visible:ring-rail-ink/60 focus-visible:outline-none active:scale-92 disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none"
          >
            {signingOut ? (
              <RiLoader4Line className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <RiLogoutBoxRLine className="size-4" aria-hidden="true" />
            )}
          </button>
        </SidebarFooter>
      </div>
    </UiSidebar>
  )
}
