"use client"

import { useMemo, useState, useSyncExternalStore } from "react"
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAlarmWarningLine, RiArrowRightLine, RiBriefcaseLine, RiCalendarCloseLine, RiHourglassLine, RiLayoutColumnLine } from "@remixicon/react"

import {
  getOpportunity,
  getOpportunityOverview,
  getOpportunitySummary,
  listOpportunities,
  listOpportunityOwners,
  type ListOpportunitiesQuery,
  type OpportunitySort,
} from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { TRACK_LABEL } from "@/lib/api/sales/stages"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { useSession } from "@/lib/auth/session-context"
import { todayIso } from "@/lib/quotes"
import type { OpportunityStage, OpportunitySummary } from "@/lib/api/types"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, PanelTable, TONE, toMessage } from "@/components/dashboard/record-kit"
import { sized } from "@/components/sales/shared/sized-cell"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  OPPORTUNITY_STATUS_LABEL,
  OPPORTUNITY_STATUS_TONE,
  STAGE_LABEL,
  daysSince,
  stageSentence,
  taka,
} from "@/components/sales/shared/sales-shared"
import { FORECASTS, ForecastTag } from "@/components/sales/shared/forecast"
import { ForecastBar } from "@/components/sales/shared/forecast-bar"
import { CountChips, CountTabs, SortHeading, SortSelect, oneOf, useListParams, useRowIntent, type SortColumn } from "@/components/sales/shared/list-controls"
import { ALL_QUARTERS, quarterFilterChoices } from "@/components/sales/shared/quarters"
import { BeforeQuotationView } from "@/components/sales/opportunities/before-quotation-view"
import { PhoneRow } from "@/components/sales/shared/phone-row"
import { dueWords as dayWords } from "@/components/sales/tasks/day-plan"
import { onDay } from "@/components/sales/shared/sales-shared"
import { FilterSheet } from "@/components/sales/shared/filter-sheet"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import type { TableCell } from "@/components/dashboard/types"
import { cn } from "@/lib/utils"
import { salesRoleFlags } from "@/lib/sales-role"

const TOGGLE_ON = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const TOGGLE_OFF =
  "h-9 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"

type OpportunityView = "ALL" | "BEFORE"
const VIEW_KEY = "sales.opportunities.view"
const VIEW_EVENT = "sales:opportunities-view"
/** Kept in memory too, so the switch still works when the browser blocks storage. */
let rememberedView: OpportunityView | null = null

function readView(): OpportunityView {
  try {
    const stored = window.localStorage.getItem(VIEW_KEY)
    if (stored === "ALL" || stored === "BEFORE") return stored
  } catch {
    // Storage can be blocked. The in-memory choice below still holds.
  }
  return rememberedView ?? "ALL"
}

function subscribeView(onChange: () => void) {
  window.addEventListener("storage", onChange)
  window.addEventListener(VIEW_EVENT, onChange)
  return () => {
    window.removeEventListener("storage", onChange)
    window.removeEventListener(VIEW_EVENT, onChange)
  }
}

function chooseView(next: OpportunityView) {
  rememberedView = next
  try {
    window.localStorage.setItem(VIEW_KEY, next)
  } catch {
    // Not saved for next time. Nothing else depends on it.
  }
  window.dispatchEvent(new Event(VIEW_EVENT))
}

/**
 * The column picker exists on this list and nowhere else (R11). Six columns by
 * default and the rest a tick away: somebody chasing close dates wants a
 * different table from somebody tracking the forecast.
 */
type ColumnKey = "name" | "owner" | "stage" | "nextStep" | "value" | "close" | "status" | "salesStage" | "forecast" | "lastActivity" | "track"

const COLUMNS: Record<ColumnKey, { label: string; width: string; sort?: SortColumn<OpportunitySort> }> = {
  name: { label: "Opportunity", width: "minmax(0,2fr)", sort: { key: "name", label: "Opportunity", first: "asc" } },
  owner: { label: "Owner", width: "minmax(0,1fr)", sort: { key: "owner", label: "Owner", first: "asc" } },
  stage: { label: "Technical Stage", width: "minmax(0,1.2fr)", sort: { key: "stage", label: "Technical Stage", first: "asc" } },
  nextStep: { label: "Next step", width: "minmax(0,1.5fr)", sort: { key: "nextStep", label: "Next step", first: "asc" } },
  value: { label: "Value", width: "minmax(0,1fr)", sort: { key: "value", label: "Value", first: "desc" } },
  close: { label: "Tentative closing", width: "minmax(0,1fr)", sort: { key: "close", label: "Tentative closing", first: "asc" } },
  status: { label: "Status", width: "auto" },
  salesStage: { label: "Sales stage", width: "minmax(0,1fr)" },
  forecast: { label: "Forecast", width: "auto" },
  lastActivity: { label: "Last activity", width: "auto" },
  track: { label: "Track", width: "auto" },
}
const ALL_COLUMNS = Object.keys(COLUMNS) as ColumnKey[]
const DEFAULT_COLUMNS: ColumnKey[] = ["name", "owner", "stage", "nextStep", "value", "close"]
const SORTS: OpportunitySort[] = ["name", "owner", "stage", "nextStep", "value", "close"]

const STAGES = Object.keys(STAGE_LABEL) as OpportunityStage[]
const TABS = ["ongoing", "won", "closed"] as const
const TAB_STATUS = { ongoing: "ONGOING", won: "WON", closed: "CLOSED_OTHER" } as const
type Warning = "late" | "stuck" | "closePassed"
/** A stage held this long starts to show. Past the Sales Hub's own "stuck" number it turns red. */
const SLOW_DAYS = 14

/** Date-only, read as written. A close date is a calendar day, not an instant. */
function onDate(value: string | null): string {
  if (!value) return "Not set"
  const [year, month, day] = value.slice(0, 10).split("-")
  return `${day}/${month}/${year}`
}

/** Whole days from today to a calendar day. Negative once it has passed. */
function daysTo(day: string): number {
  return Math.round((Date.parse(day.slice(0, 10)) - Date.parse(todayIso())) / 86_400_000)
}

function dueWords(day: string): { words: string; tone: string } {
  const days = daysTo(day)
  if (days < 0) return { words: `${-days} ${days === -1 ? "day" : "days"} late`, tone: "font-semibold text-danger" }
  if (days === 0) return { words: "Due today", tone: "font-semibold text-warning" }
  return { words: days === 1 ? "Due tomorrow" : `Due in ${days} days`, tone: "text-ink-muted" }
}

function Two({ top, below, tone = "text-ink-muted" }: { top: React.ReactNode; below: React.ReactNode; tone?: string }) {
  return (
    <span className="block min-w-0">
      <span className="block [overflow-wrap:anywhere]">{top}</span>
      <span className={cn("block text-caption tabular-nums", tone)}>{below}</span>
    </span>
  )
}

function cellFor(column: ColumnKey, deal: OpportunitySummary, stuckDays: number): TableCell {
  const open = deal.status === "ONGOING"
  switch (column) {
    case "name":
      return { node: <Two top={<span className="font-semibold">{deal.name}</span>} below={`${deal.serial} · ${deal.salesAccountName}`} /> }
    case "owner":
      return { node: <span className="block truncate">{deal.ownerName}</span> }
    case "stage": {
      // A closed deal keeps the stage it ended at, in the past tense, and its
      // days stopped counting when it closed.
      if (!open) return { node: <span className="block">{stageSentence(deal.status, deal.stage)}</span> }
      const days = daysSince(deal.stageChangedAt)
      return {
        node: (
          <Two
            top={STAGE_LABEL[deal.stage]}
            below={`${days} ${days === 1 ? "day" : "days"} in this stage`}
            tone={days > stuckDays ? "font-semibold text-danger" : days > SLOW_DAYS ? "font-semibold text-warning" : undefined}
          />
        ),
      }
    }
    case "nextStep": {
      if (!deal.nextStep) return { node: <span className={open ? "font-semibold text-danger" : TONE.muted}>{open ? "No next step" : "None set"}</span> }
      const due = open && deal.nextStepDueOn ? dueWords(deal.nextStepDueOn) : null
      return { node: <Two top={deal.nextStep} below={due?.words ?? (open ? "No date" : "")} tone={due?.tone} /> }
    }
    case "value":
      // `taka` returns "No price yet" for a null amount, never ৳0.
      return { node: <span className={deal.amount === null ? TONE.muted : "font-semibold tabular-nums"}>{taka(deal.amount)}</span> }
    case "close": {
      const passed = open && !!deal.expectedCloseDate && daysTo(deal.expectedCloseDate) < 0
      return { node: <span className={passed ? "font-semibold text-danger tabular-nums" : deal.expectedCloseDate ? "tabular-nums" : TONE.muted}>{onDate(deal.expectedCloseDate)}</span> }
    }
    case "status":
      return { tag: OPPORTUNITY_STATUS_LABEL[deal.status], tone: OPPORTUNITY_STATUS_TONE[deal.status] }
    case "salesStage":
      return { node: <span className={cn("block", deal.salesStage ? "" : TONE.muted)}>{deal.salesStage ? SALES_STAGE_LABEL[deal.salesStage] : "Not set"}</span> }
    case "forecast":
      return { node: <ForecastTag forecast={deal.forecast} /> }
    case "lastActivity":
      return { node: <span>{`${daysSince(deal.lastActivityAt)}d ago`}</span> }
    case "track":
      return { node: <span>{TRACK_LABEL[deal.track]}</span> }
  }
}

/** A day count from a Dashboard link, or nothing when the address is not one. */
function days(value: string | null): number | undefined {
  const parsed = Number(value)
  return value !== null && Number.isInteger(parsed) && parsed > 0 && parsed <= 365 ? parsed : undefined
}

export function OpportunitiesPage() {
  const { accessToken, user, status: sessionStatus } = useSession()
  const isSalesLead = salesRoleFlags(user).isLead
  // Two views (owner, 2026-11-02): everything, or the ones waiting for their
  // first quote. The choice is remembered in this browser only; the page works
  // the same without it.
  const view = useSyncExternalStore(subscribeView, readView, () => "ALL" as OpportunityView)

  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Opportunities"
        sub={
          isSalesLead
            ? "The shared pipeline. Press a status, a forecast group or a warning to filter."
            : "The Opportunities on the accounts you work. Press a status, a forecast group or a warning to filter."
        }
      />

      <div role="tablist" aria-label="Which Opportunities" className="mb-3 flex flex-wrap gap-2">
        <Button type="button" role="tab" aria-selected={view === "ALL"} onClick={() => chooseView("ALL")} className={view === "ALL" ? TOGGLE_ON : TOGGLE_OFF}>
          All Opportunities
        </Button>
        <Button type="button" role="tab" aria-selected={view === "BEFORE"} onClick={() => chooseView("BEFORE")} className={view === "BEFORE" ? TOGGLE_ON : TOGGLE_OFF}>
          Before Quotation
        </Button>
      </div>

      {view === "BEFORE" ? <BeforeQuotationView /> : <AllOpportunities accessToken={sessionStatus === "authenticated" ? accessToken : null} />}
    </>
  )
}

function AllOpportunities({ accessToken }: { accessToken: string | null }) {
  const client = useQueryClient()
  const params = useListParams()
  const search = useSearch((q) => params.set({ q }), params.get("q") ?? "")
  const [columns, setColumns] = useState<ColumnKey[]>(DEFAULT_COLUMNS)
  const [pickerOpen, setPickerOpen] = useState(false)
  const quarters = useMemo(() => quarterFilterChoices(new Date()), [])

  const tab = oneOf(params.get("tab"), TABS, "ongoing" as const)
  const open = tab === "ongoing"
  const forecast = open ? oneOf(params.get("forecast"), FORECASTS, null) : null
  const warning = open ? oneOf(params.get("warn"), ["late", "closePassed"] as const, params.get("stuck") ? ("stuck" as const) : null) : null
  const stage = oneOf(params.get("stage"), STAGES, null)
  const quarter = quarters.find((q) => q.value === params.get("quarter"))?.value ?? ALL_QUARTERS
  const mine = params.get("mine") === "true"
  const ownerEmployeeId = params.get("ownerEmployeeId") ?? ""
  const closing = open ? days(params.get("closing")) : undefined
  const quiet = open ? days(params.get("quiet")) : undefined
  const stuck = open ? days(params.get("stuck")) : undefined
  const sort = oneOf(params.get("sort"), SORTS, "value" as const)
  const dir = params.get("dir") === "asc" || params.get("dir") === "desc" ? (params.get("dir") as "asc" | "desc") : COLUMNS[sort].sort!.first

  // Without the sort: the numbers around the list do not change with it.
  const filters: ListOpportunitiesQuery = useMemo(
    () => ({
      status: TAB_STATUS[tab],
      ...(stage ? { stage } : {}),
      ...(mine ? { mine: true } : {}),
      ...(ownerEmployeeId ? { ownerEmployeeId } : {}),
      ...(closing ? { closing } : {}),
      ...(quiet ? { quiet } : {}),
      ...(stuck ? { stuck } : {}),
      ...(warning === "late" ? { late: true } : {}),
      ...(warning === "closePassed" ? { closePassed: true } : {}),
      ...(search.q ? { q: search.q } : {}),
      ...(quarter !== ALL_QUARTERS ? { quarter } : {}),
      ...(forecast ? { forecast } : {}),
    }),
    [tab, stage, mine, ownerEmployeeId, closing, quiet, stuck, warning, search.q, quarter, forecast]
  )
  const listQuery: ListOpportunitiesQuery = useMemo(() => ({ ...filters, sort, dir }), [filters, sort, dir])

  const query = useInfiniteQuery({
    queryKey: salesKeys.opportunityPages(listQuery as Record<string, unknown>),
    queryFn: ({ pageParam }) => listOpportunities(accessToken!, { ...listQuery, ...(pageParam ? { offset: pageParam } : {}) }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.nextCursor ? pages.reduce((n, page) => n + page.items.length, 0) : undefined),
    enabled: !!accessToken,
    // Keeps the rows, and the search box, on screen while a new answer loads.
    placeholderData: keepPreviousData,
  })
  const summaryQuery = useQuery({
    queryKey: salesKeys.opportunitySummary(filters as Record<string, unknown>),
    queryFn: () => getOpportunitySummary(accessToken!, filters),
    enabled: !!accessToken,
    placeholderData: keepPreviousData,
  })
  const ownersQuery = useQuery({
    queryKey: ["sales", "opportunity-owners"],
    queryFn: () => listOpportunityOwners(accessToken!),
    enabled: !!accessToken,
  })
  const intent = useRowIntent((href) => {
    if (!accessToken) return
    const id = href.split("/").pop()!
    void client.prefetchQuery({ queryKey: salesKeys.opportunity(id), queryFn: () => getOpportunity(accessToken, id) })
    void client.prefetchQuery({ queryKey: salesKeys.opportunityOverview(id), queryFn: () => getOpportunityOverview(accessToken, id) })
  })

  const deals = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data])
  const owners = ownersQuery.data ?? []
  const summary = summaryQuery.data
  const stuckDays = summary?.attention.stuckDays ?? 21
  const isLoading = !accessToken || query.isPending
  const isFiltered = !!(stage || mine || ownerEmployeeId || closing || quiet || stuck || warning || search.q || quarter !== ALL_QUARTERS || forecast)
  const rows = useMemo(() => deals.map((deal) => columns.map((column) => sized(cellFor(column, deal, stuckDays)))), [deals, columns, stuckDays])

  /** Two lines on a phone: what it is and its value, then the next step and its day. */
  const phoneRow = (deal: OpportunitySummary) => {
    const due = deal.nextStepDueOn?.slice(0, 10)
    const isOpen = deal.status === "ONGOING"
    const passed = isOpen && !!deal.expectedCloseDate && deal.expectedCloseDate.slice(0, 10) < todayIso()
    return (
      <PhoneRow key={deal.id} name={deal.name} figure={deal.amount === null ? <span className="text-caption font-normal text-ink-muted">No price</span> : taka(deal.amount)}>
        <span className="line-clamp-1">{deal.salesAccountName} · {stageSentence(deal.status, deal.stage)}</span>
        <span className="block">
          {isOpen ? (
            <>
              <span className={due && due < todayIso() ? "font-semibold text-danger" : deal.nextStep ? undefined : "font-semibold text-warning"}>
                {deal.nextStep ? `${deal.nextStep}${due ? `, ${dayWords(due, todayIso()).toLowerCase()}` : ""}` : "No next step"}
              </span>
              {" · "}
            </>
          ) : null}
          <span className={passed ? "font-semibold text-danger" : undefined}>{deal.expectedCloseDate ? `Closes ${onDay(deal.expectedCloseDate)}` : "No closing day"}</span>
        </span>
      </PhoneRow>
    )
  }

  const clearFilters = () => {
    search.clear()
    params.set({ q: null, stage: null, quarter: null, forecast: null, warn: null, stuck: null, quiet: null, closing: null, mine: null, ownerEmployeeId: null })
  }
  const ongoing = summary?.ongoing
  const emptyBody = isFiltered
    ? "No Opportunity matches the search and every filter at once. Change the search or clear a filter."
    : open
      ? "An Opportunity is live work on a Sales Account: what is being sold, at what stage, and what happens next. Open an account and press New opportunity."
      : tab === "won"
        ? "An Opportunity shows here once it is marked Won."
        : "An Opportunity shows here once it is marked Lost or Cancelled."

  return (
    <section className="rounded-md border border-line bg-surface">
      {/* Hidden while the first page loads. A filter row beside a skeleton
          reads as an answer about a list nobody has counted yet. */}
      {!isLoading && !query.isError ? (
        <>
          <CountTabs
            label="Opportunity status"
            value={tab}
            // The warnings and the forecast are about ongoing work, so they do not follow to a closed tab.
            onChange={(next) => params.set({ tab: next === "ongoing" ? null : next, forecast: null, warn: null, stuck: null, quiet: null, closing: null })}
            tabs={[
              { value: "ongoing", label: "Ongoing", count: ongoing?.count, extra: ongoing?.value ? taka(ongoing.value) : undefined },
              { value: "won", label: "Won", count: summary?.won.count },
              { value: "closed", label: "Lost or cancelled", count: summary?.closedOther.count },
            ]}
          />
          {summaryQuery.isError ? (
            <div className="border-b border-line px-4 py-3 sm:px-5">
              <PanelAlert>
                {toMessage(summaryQuery.error)}{" "}
                <Button type="button" variant="link" onClick={() => summaryQuery.refetch()} className="h-auto p-0 text-caption font-bold text-danger underline">
                  Try again
                </Button>
              </PanelAlert>
            </div>
          ) : null}
          {open && summary ? <ForecastBar totals={summary.forecast} value={forecast} onChange={(next) => params.set({ forecast: next })} /> : null}

          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
            <SearchBox value={search.typed} onChange={search.setTyped} label="Search Opportunities" placeholder="Number, name, account or owner" />
            <FilterSheet active={[stage, quarter !== ALL_QUARTERS, ownerEmployeeId, mine].filter(Boolean).length} onClear={() => params.set({ stage: null, quarter: null, ownerEmployeeId: null, mine: null })}>
            <Select value={stage ?? "ANY"} onValueChange={(v) => params.set({ stage: v === "ANY" ? null : v })}>
              <SelectTrigger aria-label="Technical Stage" className="h-9 w-auto min-w-44">
                <SelectValue>{() => (stage ? STAGE_LABEL[stage] : "Any Technical Stage")}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ANY">Any Technical Stage</SelectItem>
                {STAGES.map((s) => <SelectItem key={s} value={s}>{STAGE_LABEL[s]}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={quarter} onValueChange={(v) => params.set({ quarter: !v || v === ALL_QUARTERS ? null : v })}>
              <SelectTrigger aria-label="Closing in" className="h-9 w-auto min-w-36">
                <SelectValue>{() => quarters.find((q) => q.value === quarter)?.label ?? quarter}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {quarters.map((q) => <SelectItem key={q.value} value={q.value}>{q.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={ownerEmployeeId || "ANY"} onValueChange={(v) => params.set({ ownerEmployeeId: v === "ANY" ? null : v })}>
              <SelectTrigger aria-label="Opportunity owner" className="h-9 w-auto min-w-36">
                <SelectValue>{() => owners.find((owner) => owner.id === ownerEmployeeId)?.fullName ?? "Any owner"}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ANY">Any owner</SelectItem>
                {owners.map((owner) => <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>)}
              </SelectContent>
            </Select>
            <Button type="button" onClick={() => params.set({ mine: mine ? null : "true" })} aria-pressed={mine} className={mine ? TOGGLE_ON : TOGGLE_OFF}>
              Mine only
            </Button>
            <SortSelect columns={SORTS.map((s) => COLUMNS[s].sort!)} sort={sort} dir={dir} onSort={(s, d) => params.set({ sort: s, dir: d })} />
            </FilterSheet>
            <Button type="button" onClick={() => setPickerOpen((prev) => !prev)} aria-expanded={pickerOpen} className={cn("ml-auto hidden gap-1.5 md:inline-flex", TOGGLE_OFF)}>
              <RiLayoutColumnLine className="size-3.5" aria-hidden />
              {columns.length} columns
            </Button>
          </div>

          {pickerOpen ? (
            <div className="border-b border-line px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                {ALL_COLUMNS.map((column) => {
                  const checked = columns.includes(column)
                  // The last column cannot be removed: a table with no columns
                  // is not a narrower view, it is a broken one.
                  const isLast = checked && columns.length === 1
                  return (
                    <label key={column} className={cn("flex items-center gap-1.5 text-caption", isLast ? "opacity-50" : "cursor-pointer")}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isLast}
                        onChange={() => setColumns((prev) => (prev.includes(column) ? prev.filter((c) => c !== column) : ALL_COLUMNS.filter((c) => prev.includes(c) || c === column)))}
                        className="size-3.5 accent-ink"
                      />
                      {COLUMNS[column].label}
                    </label>
                  )
                })}
                <Button type="button" variant="link" onClick={() => setColumns(DEFAULT_COLUMNS)} className="h-auto p-0 text-caption font-bold text-ink-muted">
                  Reset to default
                </Button>
              </div>
            </div>
          ) : null}

          {open && summary ? (
            <CountChips<Warning>
              title="Needs attention"
              value={warning}
              onChange={(next) => params.set({ warn: next === "late" || next === "closePassed" ? next : null, stuck: next === "stuck" ? String(stuckDays) : null })}
              chips={[
                { value: "late", label: "Next step late", icon: RiAlarmWarningLine, tone: "danger", count: summary.attention.late },
                { value: "stuck", label: `Stuck over ${stuck ?? stuckDays} days`, icon: RiHourglassLine, tone: "danger", count: summary.attention.stuck },
                { value: "closePassed", label: "Close date passed", icon: RiCalendarCloseLine, tone: "danger", count: summary.attention.closePassed },
              ]}
            >
              {closing || quiet ? (
                <span className="rounded-md bg-surface-sunken px-2 py-1.5 text-caption font-semibold text-ink-muted">
                  {closing ? `Closing in ${closing} days` : `Quiet for ${quiet}+ days`}
                </span>
              ) : null}
              {isFiltered ? (
                <Button type="button" variant="link" onClick={clearFilters} className="ml-auto h-auto p-0 text-caption font-bold">
                  Clear filters
                </Button>
              ) : null}
            </CountChips>
          ) : isFiltered ? (
            <div className="border-b border-line px-4 py-2 text-right sm:px-5">
              <Button type="button" variant="link" onClick={clearFilters} className="h-auto p-0 text-caption font-bold">
                Clear filters
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      <div className={cn("transition-opacity duration-150", query.isPlaceholderData ? "opacity-60" : "")} aria-busy={query.isPlaceholderData}>
        <PanelTable
          bare
          emptyIcon={RiBriefcaseLine}
          cols={columns.map((c) => COLUMNS[c].width).join(" ")}
          headers={columns.map((c) => COLUMNS[c].label)}
          headerNodes={columns.map((c) => {
            const column = COLUMNS[c].sort
            return column ? <SortHeading key={c} column={column} sort={sort} dir={dir} onSort={(s, d) => params.set({ sort: s, dir: d })} /> : COLUMNS[c].label
          })}
          rows={rows}
          // A click anywhere on a row opens the Opportunity (owner, 2026-10-18).
          rowHrefs={deals.map((deal) => `/sales/opportunities/${deal.id}`)}
          rowIntent={intent}
        phoneRows={deals.map(phoneRow)}
          isLoading={isLoading}
          isError={query.isError}
          onRetry={() => query.refetch()}
          emptyTitle={isFiltered ? "Nothing matches" : open ? "No opportunities yet" : "None yet"}
          emptyBody={emptyBody}
          // An unfiltered empty list has nowhere to send anybody: an Opportunity
          // is created from its account, so a button here could not do anything.
          emptyAction={isFiltered ? "Clear filters" : undefined}
          emptyActionIcon={isFiltered ? <RiArrowRightLine className="size-4" aria-hidden /> : undefined}
          onEmptyAction={clearFilters}
          footer={
            summary ? (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 text-body-sm">
                <span className="tabular-nums">
                  <span className="font-semibold">
                    Total of {summary.shown.count} {summary.shown.count === 1 ? "Opportunity" : "Opportunities"}: {taka(summary.shown.value)}
                  </span>
                  {summary.shown.unpricedCount > 0 && summary.shown.value !== null ? <span className="text-ink-muted">, not counting {summary.shown.unpricedCount} with no price yet</span> : null}
                </span>
                {query.hasNextPage ? (
                  <Button type="button" variant="outline" disabled={query.isFetchingNextPage} onClick={() => query.fetchNextPage()} className="h-9 px-3 text-caption font-bold">
                    {query.isFetchingNextPage ? "Loading…" : `Show more (${deals.length} of ${summary.shown.count})`}
                  </Button>
                ) : null}
              </div>
            ) : null
          }
        />
      </div>
    </section>
  )
}
