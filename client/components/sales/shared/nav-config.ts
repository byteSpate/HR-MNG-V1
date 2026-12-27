import type { NavGroup } from "@/components/dashboard/types"

/**
 * A function rather than a constant: the tree depends on what the person may see.
 *
 * Deliberately thin for now. "Communication Log" has no route of its own
 * (it lives inside the account detail page), and a
 * Sales Admin "Hub Access" screen is not built either (access is still
 * granted with a direct PATCH). A nav item pointing at a page that says
 * nothing is exactly what this rule exists to stop, so only the two account
 * lists are listed until a real page backs anything more.
 *
 * A hidden nav item is not access control — the server still refuses.
 *
 * The landing page's own nav item reads "Overview", not "Dashboard": the
 * header's BackToDashboardButton already uses "Dashboard" for the way back
 * to the person's role dashboard, and the landing page itself says plainly
 * that there is no dashboard here yet (that arrives with Phase 2) — calling
 * both "Dashboard" would read as two different destinations for one word,
 * on screen at the same time.
 */
export function navGroups({
  canOwnAccounts,
  canTeam,
  isAdmin,
}: {
  canOwnAccounts: boolean
  /** May see the whole team's figures. */
  canTeam: boolean
  isAdmin: boolean
}): NavGroup[] {
  return [
    {
      label: "Sales",
      items: [
        // One page for each part (owner, 2026-12-27), so opening one does not
        // load the others.
        {
          label: "Overview",
          href: "/sales",
          icon: "RiDashboardLine",
          children: [
            { label: "Summary", href: "/sales" },
            { label: "What needs doing", href: "/sales/overview/to-do" },
            { label: "Targets", href: "/sales/overview/targets" },
            ...(canTeam ? [{ label: "Team", href: "/sales/overview/team" }] : []),
            { label: "Heatmap", href: "/sales/overview/heatmap" },
            ...(isAdmin ? [{ label: "Payments", href: "/sales/overview/payments" }] : []),
          ],
        },
        // Hidden from a login that cannot own an account at all. Super Admin
        // and HR Admin are seeded with no Employee row, and accounts are
        // owned by and assigned to *employees* — so "My Accounts" is
        // permanently empty for them by construction, not by circumstance.
        // A nav item onto a page that can never hold anything is the same
        // defect as one onto a page that says nothing.
        ...(canOwnAccounts
          ? [{ label: "My Accounts", href: "/sales/my-accounts", icon: "RiBuilding2Line" } as const]
          : []),
        // The working list for an admin, and the shared directory for
        // everyone else. It owns the bare /sales/accounts path so that an
        // account's own page nests beneath it: the sidebar marks a link
        // active by path prefix, so the directory and the records inside it
        // must share a root, and nothing else may sit above that root. When
        // "My Accounts" lived at /sales/accounts, opening All Accounts lit
        // both — which is the bug this arrangement removes rather than
        // special-cases.
        { label: "All Accounts", href: "/sales/accounts", icon: "RiApps2Line" },
        // Every contact of every account the viewer may see, with search
        // (owner, 2026-10-18). Right after the accounts it belongs to.
        { label: "Contacts", href: "/sales/contacts", icon: "RiContactsBook2Line" },
        // Every live deal. Sits beside the account lists rather than under
        // one: a deal belongs to an account, but the funnel is read across
        // all of them at once.
        { label: "Opportunities", href: "/sales/opportunities", icon: "RiBriefcaseLine" },
        // Delivery work for Won Opportunities (spec 2026-09-28 §1.8). Named
        // "Won Projects" by the owner (2026-10-18, corrected 2026-10-19); the route stays.
        { label: "Won Projects", href: "/sales/projects", icon: "RiFolderChartLine" },
        // Meetings and follow-up tasks across every account (revision §24.21).
        // Each carries a count badge from the overview's own figures.
        { label: "Meetings", href: "/sales/meetings", icon: "RiCalendar2Line" },
        // The written record of each meeting (revision §25.32), right after
        // Meetings, with a badge for meetings still waiting for their minutes.
        // The menu stays flat: §22's tree is not adopted in this phase.
        { label: "Meeting Minutes", href: "/sales/meetings/minutes", icon: "RiFileList3Line" },
        // Tasks, and the daily logs, in one place (owner, 2026-12-20).
        { label: "Tasks and Logs", href: "/sales/tasks", icon: "RiTaskLine" },
        // Every quoted deal, per person, reviewed each Saturday (§27.14), with
        // the person's take-outs above it.
        // One item: the team list and one person's grid are the same page,
        // and the meeting is a panel on it rather than a route of its own.
        { label: "Funnel", href: "/sales/funnel", icon: "RiFilter3Line" },
        // The hub's settings, the minutes template first (§25.30). Everyone in
        // the hub since 2026-09-15: the template's format changes often, and
        // waiting for an admin slowed people down.
        { label: "Sales Settings", href: "/sales/settings", icon: "RiSettingsLine" },
      ],
    },
  ]
}
