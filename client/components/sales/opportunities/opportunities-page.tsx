"use client"

import { useMemo, useState, useSyncExternalStore } from "react"
import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import {
  RiArrowRightLine,
  RiBriefcaseLine,
  RiCloseCircleLine,
  RiCoinsLine,
  RiFilterOffLine,
  RiLayoutColumnLine,
  RiTimeLine,
  RiTrophyLine,
} from "@remixicon/react"

import {
  getOpportunityForecast,
  listOpportunities,
  listOpportunityOwners,
  type ListOpportunitiesQuery,
} from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { TRACK_LABEL } from "@/lib/api/sales/stages"
import { SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import { useSession } from "@/lib/auth/session-context"
import type { ForecastKey, OpportunityStage, OpportunityStatus, OpportunitySummary } from "@/lib/api/types"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelTable, TONE, toMessage } from "@/components/dashboard/record-kit"
import { opportunityStats } from "@/components/sales/shared/sales-stats"
import { sized } from "@/components/sales/shared/sized-cell"
import { SalesStatRow, type SalesStat } from "@/components/sales/shared/stat-row"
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
import { ForecastSelect, ForecastTag, ForecastTotalsRow } from "@/components/sales/shared/forecast"
import { ALL_QUARTERS, quarterFilterChoices } from "@/components/sales/shared/quarters"
import { BeforeQuotationView } from "@/components/sales/opportunities/before-quotation-view"
import { StageBar } from "@/components/sales/opportunities/stage-bar"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import type { TableCell } from "@/components/dashboard/types"
import { Heading } from "@/components/ds/heading"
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

const STAGGER_STEP_MS = 40
const STAGGER_MAX_STEPS = 6

/**
 * The column picker exists on this list and nowhere else (R11).
 *
 * Eight columns by default and seven more available: this list is wide enough
 * that somebody tracking the offer wants different columns from somebody
 * chasing close dates. A picker over a five-column table would be furniture,
 * which is why no other table here has one.
 */
type ColumnKey =
  | "serial"
  | "account"
  | "name"
  | "stage"
  | "salesStage"
  | "forecast"
  | "status"
  | "value"
  | "close"
  | "owner"
  | "nextStep"
  | "nextStepDue"
  | "daysInStage"
  | "lastActivity"
  | "track"

const COLUMN_LABEL: Record<ColumnKey, string> = {
  serial: "Serial",
  account: "Account",
  name: "Opportunity",
  stage: "Technical Stage",
  salesStage: "Sales stage",
  forecast: "Forecast",
  status: "Status",
  value: "Value",
  close: "Expected close",
  owner: "Owner",
  nextStep: "Next step",
  nextStepDue: "Next step due",
  daysInStage: "Days in stage",
  lastActivity: "Last activity",
  track: "Track",
}

/** Grid width per column, so the table keeps its rhythm as columns come and go. */
const COLUMN_WIDTH: Record<ColumnKey, string> = {
  serial: "auto",
  account: "minmax(0,1.2fr)",
  name: "minmax(0,1.4fr)",
  stage: "minmax(0,1fr)",
  salesStage: "minmax(0,1fr)",
  forecast: "auto",
  status: "auto",
  value: "auto",
  close: "auto",
  owner: "minmax(0,1fr)",
  nextStep: "minmax(0,1.2fr)",
  nextStepDue: "auto",
  daysInStage: "auto",
  lastActivity: "auto",
  track: "auto",
}

const ALL_COLUMNS = Object.keys(COLUMN_LABEL) as ColumnKey[]
const DEFAULT_COLUMNS: ColumnKey[] = [
  "serial",
  "account",
  "name",
  "stage",
  "forecast",
  "status",
  "value",
  "close",
]

const STAGES = Object.keys(STAGE_LABEL) as OpportunityStage[]
const STATUSES = Object.keys(OPPORTUNITY_STATUS_LABEL) as OpportunityStatus[]

/** Date-only, read as written. A close date is a calendar day, not an instant. */
function onDate(value: string | null): string {
  if (!value) return "Not set"
  const [year, month, day] = value.slice(0, 10).split("-")
  return `${day}/${month}/${year}`
}

function cellFor(column: ColumnKey, deal: OpportunitySummary, index: number): TableCell {
  switch (column) {
    case "serial":
      return {
        node: (
          <span
            className="rise-in font-mono text-caption text-ink-muted motion-reduce:animate-none"
            style={{ animationDelay: `${Math.min(index, STAGGER_MAX_STEPS) * STAGGER_STEP_MS}ms` }}
          >
            {deal.serial}
          </span>
        ),
      }
    case "account":
      return { node: <span className="block truncate">{deal.salesAccountName}</span> }
    case "name":
      return {
        node: (
          <div className="flex min-w-0 items-center gap-1.5">
            <RiBriefcaseLine className="size-3.5 shrink-0 text-ink-muted" aria-hidden />
            <span className="truncate font-semibold">{deal.name}</span>
          </div>
        ),
      }
    case "stage":
      // Past tense on a closed deal, and the stage is kept rather than
      // cleared — "Lost, at Bid & Submission" is a different fact from "Lost".
      return {
        node: (
          <span className="block min-w-0">
            <span className="block truncate">{stageSentence(deal.status, deal.stage)}</span>
            <StageBar status={deal.status} stage={deal.stage} track={deal.track} className="mt-1 max-w-[9rem]" />
          </span>
        ),
      }
    case "salesStage":
      // Where the customer is in buying (spec 2026-11-05). "Not set" is a real
      // answer for an Opportunity nobody has placed yet, so it is never blank.
      return {
        node: (
          <span className={`block truncate ${deal.salesStage ? "" : TONE.muted}`}>
            {deal.salesStage ? SALES_STAGE_LABEL[deal.salesStage] : "Not set"}
          </span>
        ),
      }
    case "status":
      return {
        tag: OPPORTUNITY_STATUS_LABEL[deal.status],
        tone: OPPORTUNITY_STATUS_TONE[deal.status],
      }
    case "value":
      // `taka` returns "No price yet" for a null amount. Never ৳0: a
      // deal nobody has costed is not a deal worth nothing.
      return {
        node: <span className={deal.amount === null ? TONE.muted : undefined}>{taka(deal.amount)}</span>,
      }
    case "forecast":
      return { node: <ForecastTag forecast={deal.forecast} /> }
    case "close":
      return { node: <span>{onDate(deal.expectedCloseDate)}</span> }
    case "owner":
      return { node: <span className="block truncate">{deal.ownerName}</span> }
    case "nextStep":
      return {
        node: (
          <span className={deal.nextStep ? "block truncate" : `block truncate ${TONE.muted}`}>
            {deal.nextStep ?? "None set"}
          </span>
        ),
      }
    case "nextStepDue":
      return { node: <span>{onDate(deal.nextStepDueOn)}</span> }
    case "daysInStage":
      // Only meaningful while the deal is open. A closed deal's stage froze
      // when it closed, so counting from then would read as neglect.
      return {
        node: (
          <span className={deal.status === "ONGOING" ? undefined : TONE.muted}>
            {deal.status === "ONGOING" ? `${daysSince(deal.stageChangedAt)}d` : "—"}
          </span>
        ),
      }
    case "lastActivity":
      return { node: <span>{`${daysSince(deal.lastActivityAt)}d ago`}</span> }
    case "track":
      return { node: <span>{TRACK_LABEL[deal.track]}</span> }
  }
}

export function OpportunitiesPage({ actionFilters = {} }: { actionFilters?: { closing?: number; quiet?: number; stuck?: number; mine?: boolean; ownerEmployeeId?: string } }) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const router = useRouter()

  const [status, setStatus] = useState<OpportunityStatus | "">("")
  const [stage, setStage] = useState<OpportunityStage | "">("")
  const [quarter, setQuarter] = useState<string>(ALL_QUARTERS)
  const [forecast, setForecast] = useState<ForecastKey | undefined>(undefined)
  const quarters = useMemo(() => quarterFilterChoices(new Date()), [])
  const [mine, setMine] = useState(actionFilters.mine ?? false)
  const [ownerEmployeeId, setOwnerEmployeeId] = useState(actionFilters.ownerEmployeeId ?? "")
  const [columns, setColumns] = useState<ColumnKey[]>(DEFAULT_COLUMNS)
  const [pickerOpen, setPickerOpen] = useState(false)
  const search = useSearch()
  // Two views (owner, 2026-11-02): everything, as before, or the ones waiting
  // for their first quote. The choice is remembered in this browser only; the
  // page works the same without it.
  const view = useSyncExternalStore(subscribeView, readView, () => "ALL" as OpportunityView)

  const isAuthed = sessionStatus === "authenticated" && !!accessToken
  const { closing, quiet, stuck } = actionFilters

  // Everything but the forecast, so the totals of every group stay visible
  // while one is picked.
  const viewFilters: ListOpportunitiesQuery = useMemo(
    () => ({
      ...(status ? { status } : {}),
      ...(stage ? { stage } : {}),
      ...(mine ? { mine: true } : {}),
      ...(ownerEmployeeId ? { ownerEmployeeId } : {}),
      ...(closing ? { closing } : {}),
      ...(quiet ? { quiet } : {}),
      ...(stuck ? { stuck } : {}),
      ...(search.q ? { q: search.q } : {}),
      ...(quarter !== ALL_QUARTERS ? { quarter } : {}),
    }),
    [status, stage, mine, ownerEmployeeId, closing, quiet, stuck, search.q, quarter]
  )
  const filters: ListOpportunitiesQuery = useMemo(
    () => ({ ...viewFilters, ...(forecast ? { forecast } : {}) }),
    [viewFilters, forecast]
  )
  // A closed Opportunity has no forecast, so a closed status has no totals to show.
  const showsForecast = status === "" || status === "ONGOING"

  const query = useQuery({
    queryKey: salesKeys.opportunities(filters as Record<string, unknown>),
    queryFn: () => listOpportunities(accessToken!, filters),
    enabled: isAuthed && view === "ALL",
    // Keeps the rows, and the search box, on screen while a new search loads.
    placeholderData: (previous) => previous,
  })
  const forecastQuery = useQuery({
    queryKey: salesKeys.opportunityForecast(viewFilters as Record<string, unknown>),
    queryFn: () => getOpportunityForecast(accessToken!, viewFilters),
    enabled: isAuthed && view === "ALL" && showsForecast,
  })
  const ownersQuery = useQuery({
    queryKey: ["sales", "opportunity-owners"],
    queryFn: () => listOpportunityOwners(accessToken!),
    enabled: isAuthed && view === "ALL",
  })

  const deals = useMemo(() => query.data?.items ?? [], [query.data])
  const owners = ownersQuery.data ?? []
  const isLoading = sessionStatus === "loading" || (view === "ALL" && query.isPending)
  const isFiltered = Boolean(status || stage || mine || ownerEmployeeId || closing || quiet || stuck || search.q || quarter !== ALL_QUARTERS || forecast)
  const isSalesAdmin = salesRoleFlags(user).isLead
  const viewDescription = mine
    ? "Only opportunities you own"
    : ownerEmployeeId
      ? `Opportunities owned by ${owners.find((owner) => owner.id === ownerEmployeeId)?.fullName ?? "the selected person"}`
      : isSalesAdmin
        ? "The shared team pipeline"
        : "Opportunities across the accounts you can access"

  // Counted from the rows loaded. The list is read 50 at a time and this page
  // does not fetch the next batch, so when more exist the tiles say so instead
  // of claiming to describe the whole pipeline.
  const partial = query.data?.nextCursor != null
  const stats = useMemo<SalesStat[]>(() => {
    const c = opportunityStats(deals)
    const scope = partial ? `In the first ${deals.length} loaded` : null
    return [
      { label: "Ongoing", value: String(c.ongoing), sub: scope ?? "Still being worked", icon: RiTimeLine },
      {
        label: "Ongoing value",
        value: c.ongoingValue === null ? "No price yet" : taka(c.ongoingValue),
        sub: c.ongoingUnpriced > 0 ? `${c.ongoingUnpriced} Ongoing with no price yet` : (scope ?? "Priced Ongoing Opportunities"),
        icon: RiCoinsLine,
      },
      { label: "Won", value: String(c.won), sub: scope ?? "Closed as Won", icon: RiTrophyLine },
      { label: "Lost or cancelled", value: String(c.closedOther), sub: scope ?? "Closed without a sale", icon: RiCloseCircleLine },
    ]
  }, [deals, partial])

  const rows = useMemo(
    () =>
      deals.map((deal, index) => columns.map((column) => sized(cellFor(column, deal, index)))),
    [deals, columns]
  )

  const clearFilters = () => {
    setStatus("")
    setStage("")
    setQuarter(ALL_QUARTERS)
    setForecast(undefined)
    setMine(false)
    setOwnerEmployeeId("")
    search.clear()
    if (closing || quiet || stuck) router.replace("/sales/opportunities")
  }

  // A filtered list and an unused system are empty for different reasons, and
  // the way out of each differs. Collapsing them into one sentence sends
  // somebody looking for deals that were never there.
  const emptyTitle = isFiltered ? "Nothing matches" : "No opportunities yet"
  const emptyBody = isFiltered
    ? "No Opportunity matches the search and every filter at once. Change the search or clear a filter."
    : "An Opportunity is live work on a Sales Account: what is being sold, at what stage, and what happens next. Open an account and press New opportunity."

  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Opportunities"
        sub={
          isSalesAdmin
            ? "The shared pipeline, with each stage saying who the Opportunity is waiting on."
            : "The Opportunities across your accessible accounts, with each stage saying who is next."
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

      {view === "BEFORE" ? (
        <BeforeQuotationView />
      ) : (
      <>
      <SalesStatRow stats={stats} isLoading={isLoading} isError={query.isError} />

      {/* Hidden while the first page loads. A filter row beside a skeleton
          reads as an answer about a list nobody has counted yet. */}
      {!isLoading && !query.isError ? (
        <section className="mb-3 rounded-md border border-line bg-surface p-3 sm:p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Heading level="section">Refine the view</Heading>
              <p className={`mt-0.5 text-caption ${TONE.muted}`}>{viewDescription}</p>
            </div>
            <div className="flex items-center gap-2">
              {closing || quiet || stuck ? (
                <span className="rounded-md bg-surface-hover px-2.5 py-1.5 text-caption font-semibold text-ink-muted">
                  {closing ? `Closing in ${closing} days` : quiet ? `Quiet for ${quiet}+ days` : `Stuck for ${stuck}+ days`}
                </span>
              ) : null}
              <Button
                type="button"
                onClick={() => setPickerOpen((prev) => !prev)}
                aria-expanded={pickerOpen}
                className="h-8 gap-1.5 rounded-md border border-line bg-surface px-2.5 text-caption font-bold text-ink hover:bg-surface-subtle"
              >
                <RiLayoutColumnLine className="size-3.5" aria-hidden />
                {columns.length} columns
              </Button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-surface-sunken pt-3">
          <SearchBox
            value={search.typed}
            onChange={search.setTyped}
            label="Search Opportunities"
            placeholder="Number, name, account or owner"
          />
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus((v ?? "") as OpportunityStatus | "")
              // Forecast groups hold ongoing Opportunities only.
              if (v && v !== "ONGOING") setForecast(undefined)
            }}
          >
            <SelectTrigger aria-label="Opportunity status" className="h-9 w-auto min-w-[9rem]">
              <SelectValue>
                {(v: string | null) =>
                  v ? OPPORTUNITY_STATUS_LABEL[v as OpportunityStatus] : "Any status"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {OPPORTUNITY_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={stage} onValueChange={(v) => setStage((v ?? "") as OpportunityStage | "")}>
            <SelectTrigger aria-label="Technical Stage" className="h-9 w-auto min-w-[11rem]">
              <SelectValue>
                {(v: string | null) => (v ? STAGE_LABEL[v as OpportunityStage] : "Any Technical Stage")}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {STAGES.map((s) => (
                <SelectItem key={s} value={s}>
                  {STAGE_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={quarter} onValueChange={(v) => setQuarter(v ?? ALL_QUARTERS)}>
            <SelectTrigger aria-label="Closing in" className="h-9 w-auto min-w-[10rem]">
              <SelectValue>{() => quarters.find((q) => q.value === quarter)?.label ?? quarter}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              {quarters.map((q) => (
                <SelectItem key={q.value} value={q.value}>
                  {q.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <ForecastSelect
            value={forecast}
            onChange={(next) => {
              setForecast(next)
              if (next && status !== "" && status !== "ONGOING") setStatus("ONGOING")
            }}
            className="h-9 w-auto min-w-[9rem]"
          />

          <Button
            type="button"
            onClick={() => setMine((prev) => !prev)}
            aria-pressed={mine}
            className={
              mine
                ? "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
                : "h-9 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"
            }
          >
            Mine only
          </Button>

          <Select value={ownerEmployeeId} onValueChange={(v) => setOwnerEmployeeId(v ?? "")}>
            <SelectTrigger aria-label="Opportunity owner" className="h-9 w-auto min-w-[10rem]">
              <SelectValue>
                {(v: string | null) => owners.find((owner) => owner.id === v)?.fullName ?? "Any owner"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {owners.map((owner) => (
                <SelectItem key={owner.id} value={owner.id}>{owner.fullName}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {isFiltered ? (
            <Button
              type="button"
              variant="link"
              onClick={clearFilters}
              className="h-9 gap-1.5 p-0 text-caption font-bold text-ink-muted"
            >
              <RiFilterOffLine className="size-3.5" aria-hidden />
              Clear
            </Button>
          ) : null}

          </div>

          {pickerOpen ? (
            <div className="mt-3 border-t border-surface-sunken pt-3">
              <div className="mb-2 flex items-baseline justify-between gap-3">
                <span className="text-caption font-bold">Visible columns</span>
                <span className={`text-caption ${TONE.muted}`}>{columns.length} of {ALL_COLUMNS.length} shown</span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-2">
                {ALL_COLUMNS.map((column) => {
                  const checked = columns.includes(column)
                  // The last remaining column cannot be removed: a table with
                  // no columns is not a narrower view, it is a broken one.
                  const isLast = checked && columns.length === 1
                  return (
                    <label
                      key={column}
                      className={`flex items-center gap-1.5 text-caption ${
                        isLast ? "opacity-50" : "cursor-pointer"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={isLast}
                        onChange={() =>
                          setColumns((prev) =>
                            prev.includes(column)
                              ? prev.filter((c) => c !== column)
                              : ALL_COLUMNS.filter((c) => prev.includes(c) || c === column)
                          )
                        }
                        className="size-3.5 accent-ink"
                      />
                      {COLUMN_LABEL[column]}
                    </label>
                  )
                })}
              </div>
              <Button
                type="button"
                variant="link"
                onClick={() => setColumns(DEFAULT_COLUMNS)}
                className="mt-2 h-auto p-0 text-caption font-bold text-ink-muted"
              >
                Reset to default
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {showsForecast && !isLoading && !query.isError ? (
        <div className="mb-3">
          <ForecastTotalsRow
            totals={forecastQuery.data}
            error={forecastQuery.isError ? toMessage(forecastQuery.error) : null}
          />
        </div>
      ) : null}

      <PanelTable
        title="All Opportunities"
        emptyIcon={RiBriefcaseLine}
        cols={columns.map((c) => COLUMN_WIDTH[c]).join(" ")}
        headers={columns.map((c) => COLUMN_LABEL[c])}
        rows={rows}
        // A click anywhere on a row opens the Opportunity (owner, 2026-10-18).
        rowHrefs={deals.map((deal) => `/sales/opportunities/${deal.id}`)}
        isLoading={isLoading}
        isError={query.isError}
        onRetry={() => query.refetch()}
        emptyTitle={emptyTitle}
        emptyBody={emptyBody}
        // The only action a filtered empty state can offer is to widen the
        // filter. An unfiltered one has nowhere to send anybody: a deal is
        // created from its account, not from this list, so a button here
        // would be a control that cannot do anything.
        emptyAction={isFiltered ? "Clear filters" : undefined}
        emptyActionIcon={isFiltered ? <RiArrowRightLine className="size-4" aria-hidden /> : undefined}
        onEmptyAction={clearFilters}
      />
      </>
      )}
    </>
  )
}
