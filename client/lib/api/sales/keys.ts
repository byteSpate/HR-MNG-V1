import type { QueryClient } from "@tanstack/react-query"

import type { SalesDashboardPartName } from "../types"

/**
 * TanStack Query keys for the Sales Hub.
 *
 * Phase 1 wrote these inline at each call site. This collects them without
 * changing a single one: every function below returns **exactly** the array
 * that page already builds, so a component still using an inline key and a
 * component using this factory invalidate each other correctly. That
 * compatibility is the point — a factory producing a slightly different shape
 * would silently stop invalidation working across the boundary, and the stale
 * panel would be the one nobody was looking at.
 *
 * The prefixes nest deliberately: `salesKeys.account(id)` is a prefix of
 * `salesKeys.accountContacts(id)`, so invalidating the account invalidates
 * everything hanging off it, and there is no list of children to keep in step.
 */

export const salesKeys = {
  all: ["sales"] as const,

  // ── accounts ────────────────────────────────────────────────────────────
  /** The list. `scope` is "mine" or "all", matching the page that reads it. */
  accounts: (scope: string) => ["sales", "accounts", scope] as const,
  /** A Payments table (Sales Admins): one account, one Opportunity, or every open invoice. */
  payments: (filter: { accountId?: string; opportunityId?: string; open?: boolean }) =>
    ["sales", "payments", filter.accountId ?? "", filter.opportunityId ?? "", filter.open ? "open" : "all"] as const,
  /** The Contacts page: every visible contact, searched, sorted and paged. */
  contactDirectory: (q: string, industry: string, status: string, role: string, accountId: string, page: number, sort: string, dir: string) =>
    ["sales", "contacts", q, industry, status, role, accountId, page, sort, dir] as const,
  /** The list numbers. Under "accounts", so any account write refreshes them. */
  accountFacts: (scope: string) => ["sales", "accounts", "facts", scope] as const,
  accountOverview: (id: string) => ["sales", "accounts", id, "overview"] as const,
  accountChallenges: (id: string) => ["sales", "accounts", id, "challenges"] as const,
  account: (id: string) => ["sales", "accounts", id] as const,
  accountContacts: (id: string) => ["sales", "accounts", id, "contacts"] as const,
  accountTimeline: (id: string) => ["sales", "accounts", id, "timeline"] as const,
  accountHistory: (id: string) => ["sales", "accounts", id, "history"] as const,
  /** Under the account's prefix, so invalidating the account refreshes it too. */
  accountProfile: (id: string) => ["sales", "accounts", id, "profile"] as const,
  /** Under the account's prefix, like the profile. */
  accountHeatmap: (id: string) => ["sales", "accounts", id, "heatmap"] as const,
  heatmapList: () => ["sales", "settings", "heatmap-list"] as const,
  /**
   * Under its own prefix rather than the account's: it moves when a deal on
   * the account is won or its value or margin changes, so every deal write
   * refreshes it through `opportunityWriteKeys`.
   */
  accountMargin: (id: string) => ["sales", "account-margin", id] as const,

  // ── permission switches ─────────────────────────────────────────────────
  permissions: () => ["sales", "permissions"] as const,
  /** Under `permissions`, so saving a switch refreshes the caller's own answers too. */
  myPermissions: () => ["sales", "permissions", "me"] as const,
  /** Under `permissions`, so a save refreshes the change list too. */
  permissionHistory: () => ["sales", "permissions", "history"] as const,

  // ── collaborators and removal requests ──────────────────────────────────
  /** All of them, or one Sales Account's. Under "sales" so a write can refresh both. */
  removals: (accountId?: string) => ["sales", "removals", accountId ?? "all"] as const,
  collaboratorOptions: (accountId: string) => ["sales", "accounts", accountId, "collaborator-options"] as const,

  // ── opportunities ───────────────────────────────────────────────────────
  /** Who may own a Software Opportunity, for the Hand-over dialog (spec §2.5). */
  handOverOwners: (id: string) => ["sales", "opportunities", id, "handover-owners"] as const,

  /**
   * Filters are part of the key, so two filter settings are two cache entries
   * rather than one that flickers between answers.
   */
  opportunities: (filters: Record<string, unknown> = {}) =>
    ["sales", "opportunities", filters] as const,
  /** Under "opportunities", so any Opportunity write also refreshes the Before Quotation counters. */
  beforeQuotationSummary: (filters: Record<string, unknown> = {}) =>
    ["sales", "opportunities", "before-quotation-summary", filters] as const,
  /** The loaded pages of the All Opportunities list. Not the plain list's key: the data has another shape. */
  opportunityPages: (filters: Record<string, unknown>) => ["sales", "opportunities", "pages", filters] as const,
  /** Under "opportunities", so any Opportunity write also refreshes the tabs, the forecast and the total. */
  opportunitySummary: (filters: Record<string, unknown> = {}) =>
    ["sales", "opportunities", "summary", filters] as const,
  opportunity: (id: string) => ["sales", "opportunities", id] as const,
  /** Under the Opportunity, so every Opportunity write refreshes it too. */
  stageDates: (id: string) => ["sales", "opportunities", id, "stage-dates"] as const,
  opportunityOverview: (id: string) => ["sales", "opportunities", id, "overview"] as const,
  opportunityTimeline: (id: string) => ["sales", "opportunities", id, "timeline"] as const,
  opportunityHistory: (id: string) => ["sales", "opportunities", id, "history"] as const,
  /** Product, brand and model values already used on deals the viewer can see. */
  lineSuggestions: (field: string, q: string) => ["sales", "suggestions", field, q] as const,
  /** Document links on one Opportunity. */
  opportunityDocuments: (id: string) => ["sales", "opportunities", id, "documents"] as const,

  moduleTemplates: () => ["sales", "module-templates"] as const,

  // ── projects (2026-09-28) ───────────────────────────────────────────────
  wonSales: (filters: Record<string, unknown>) => ["sales", "projects", "won-sales", filters] as const,
  projects: (filters: Record<string, unknown> = {}) => ["sales", "projects", filters] as const,
  project: (id: string) => ["sales", "projects", id] as const,
  // Under the Project prefix, so `salesKeys.project(id)` invalidates them too.
  projectTasks: (id: string) => ["sales", "projects", id, "tasks"] as const,
  projectActivity: (id: string) => ["sales", "projects", id, "activity"] as const,
  projectDailyLog: (id: string, week: string | null) => ["sales", "projects", id, "daily-log", week] as const,

  // ── comments ────────────────────────────────────────────────────────────
  comments: (entity: string, entityId: string) => ["sales", "comments", entity, entityId] as const,

  // ── targets and the dashboard ───────────────────────────────────────────
  targets: (calendarYear: number, employeeId?: string) =>
    ["sales", "targets", calendarYear, employeeId ?? "me"] as const,
  /** One Overview page's part. A write refreshes all of them through ["sales", "dashboard"]. */
  dashboard: (part: SalesDashboardPartName, employeeId?: string) => ["sales", "dashboard", part, employeeId ?? "me"] as const,
  /** The list under one line of "What needs doing". */
  work: (key: string, employeeId?: string) => ["sales", "dashboard", "work", key, employeeId ?? "me"] as const,
  workload: () => ["sales", "dashboard", "workload"] as const,
  salesPeople: () => ["sales", "dashboard", "people"] as const,
  /** The Heatmap band. Under the dashboard prefix, so refreshing the dashboard refreshes it. */
  heatmapOverview: (employeeId?: string) => ["sales", "dashboard", "heatmap", employeeId ?? "me"] as const,
  /** Every Heatmap band, for a Heatmap tab write to refresh. */
  heatmapOverviewAll: () => ["sales", "dashboard", "heatmap"] as const,

  // ── meetings and tasks ──────────────────────────────────────────────────
  meetings: (filters: Record<string, unknown> = {}) => ["sales", "meetings", filters] as const,
  tasks: (filters: Record<string, unknown> = {}) => ["sales", "tasks", filters] as const,
  /** Who may attend a meeting on our side. Outside "meetings", so a meeting write does not refetch it. */
  meetingAttendees: () => ["sales", "meeting-attendees"] as const,

  // ── meeting minutes (phase 4) ───────────────────────────────────────────
  minutesList: (filters: Record<string, unknown> = {}) => ["sales", "minutes", "list", filters] as const,
  minutesWaiting: (mine: boolean) => ["sales", "minutes", "waiting", mine] as const,
  /**
   * One document. Under "doc" and not beside "list" and "waiting", so a write
   * refreshes the lists without refetching the document under its writer:
   * the editor takes what the server sends back instead.
   */
  minutes: (id: string) => ["sales", "minutes", "doc", id] as const,

  /** Sales Settings. Outside "minutes", so writing a document does not refetch it. */
  minutesTemplate: () => ["sales", "settings", "minutes-template"] as const,
} as const

/**
 * Everything a meeting or task write can make stale: both lists, the overview
 * and its nav badges, and the Timelines of the account and the deal it sits
 * on. The account and deal prefixes are wide on purpose; the write does not
 * always know which account's Timeline it touched.
 */
export function planWriteKeys() {
  return [
    ["sales", "meetings"] as const,
    ["sales", "tasks"] as const,
    ["sales", "dashboard"] as const,
    ["sales", "accounts"] as const,
    ["sales", "opportunities"] as const,
    // Completing a meeting puts it on "Waiting for minutes"; starting, saving
    // or sending minutes moves them on the list. Never the open document.
    ["sales", "minutes", "waiting"] as const,
    ["sales", "minutes", "list"] as const,
    // The Funnel shows next steps, take-outs and each person's week.
    ["sales", "funnel"] as const,
  ]
}

/**
 * Everything a write to one opportunity can make stale.
 *
 * Collected here rather than spelled out at each mutation, because the list
 * grew every time a panel was added and the one that got forgotten was always
 * the dashboard — the page furthest from the edit and the least likely to be
 * noticed going stale.
 */
export function opportunityWriteKeys() {
  return [
    // Everything about Opportunities: this one with its timeline and history,
    // every list, and the numbers around them. Not `salesKeys.opportunities()`,
    // whose empty filters match only a key that also has filters in that place.
    ["sales", "opportunities"] as const,
    ["sales", "projects"] as const,
    ["sales", "dashboard"] as const,
    // Every account's list numbers and overview, for the same reason as the margin.
    ["sales", "accounts"] as const,
    // Every account's margin, because this write does not know the account.
    // One small read per open account page is cheaper than a stale total.
    ["sales", "account-margin"] as const,
    // One fact, many pages (owner, 2027-01-02): the Funnel and Tasks show the same
    // closing day, quotes, stages, need and next step.
    ["sales", "funnel"] as const,
    ["sales", "tasks"] as const,
  ]
}

/** After any change to an Opportunity, from any page: every page that shows it loads it again. */
export function invalidateOpportunity(queryClient: QueryClient) {
  return Promise.all(opportunityWriteKeys().map((queryKey) => queryClient.invalidateQueries({ queryKey })))
}

/**
 * Everything a Project write can make stale: the Project, the lists, and its
 * Opportunity's page. Every Project write returns the whole `ProjectSummary`,
 * so the open Project is usually set from the response rather than refetched.
 */
export function projectWriteKeys(projectId: string, opportunityId: string) {
  return [salesKeys.project(projectId), ["sales", "projects"] as const, salesKeys.opportunity(opportunityId)]
}
