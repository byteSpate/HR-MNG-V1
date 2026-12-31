"use client"

import { dayText } from "@/lib/day"
import { useMemo, useState } from "react"
import {
  RiAlarmWarningLine,
  RiCalendar2Line,
  RiErrorWarningLine,
  RiFolder3Line,
  RiPauseCircleLine,
  RiPlayCircleLine,
} from "@remixicon/react"
import { useQuery } from "@tanstack/react-query"

import { wonRowHref } from "@/lib/product-delivery"
import { listWonSales } from "@/lib/api/sales/projects"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { ProjectListRow, SalesTrack, WonSaleRow, SaleType } from "@/lib/api/types"
import {
  daysLeftText, finishDateLine, HEALTH_LABEL, HEALTH_TONE,
  overviewScope, overviewStats, progressText, quietText, type ProjectHealth,
} from "@/lib/project-overview"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelTable, TONE } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import { sized } from "@/components/sales/shared/sized-cell"
import { SalesStatRow, type SalesStat } from "@/components/sales/shared/stat-row"
import { TRACK_LABEL } from "@/lib/api/sales/stages"
import type { TableCell } from "@/components/dashboard/types"
import {
  PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, PROJECT_STATUSES,
} from "@/components/sales/projects/project-shared"

import { AppDialog } from "@/components/ds/app-dialog"
import { Button } from "@/components/ui/button"
import { SaleActions } from "../opportunities/opportunity-project-panel"
import { taka } from "../shared/sales-shared"
import { useSalesPermissions } from "../shared/use-sales-permissions"

/** The two parts of the page, by team (owner, 2026-12-31). */
const SECTIONS: { track: SalesTrack; title: string }[] = [
  { track: "SOFTWARE_DEVELOPMENT", title: "Development" },
  { track: "NETWORKING", title: "Deployment" },
]

const HEALTHS: ProjectHealth[] = ["ON_TRACK", "AT_RISK", "LATE"]

function rowCells(row: WonSaleRow, choose: () => void): TableCell[] {
  const p = row.project
  const quiet = p && quietText(p.quietDays)
  const delivery = row.delivery
  const dash = { text: "—" }
  const common: TableCell[] = [
    { text: row.name, sub: [row.serial, p?.serial, TRACK_LABEL[row.track]].filter(Boolean).join(" · "), weight: 600 },
    { text: row.salesAccountName },
    row.saleType
      ? { tag: row.saleType === "PRODUCT" ? "Product" : "Project", tone: "neutral" }
      : { node: <div><Tag label="Not sorted" tone="neutral" /><Button variant="link" className="block h-auto p-0 text-caption" onClick={choose}>Choose type</Button></div> },
    { text: p?.managerName ?? row.ownerName },
    { text: dayLabel(row.wonOn) },
    { text: taka(row.value) },
  ]
  if (!p) {
    const progress = delivery ? { node: <span>{delivery.delivered} of {delivery.total} delivered</span> } : dash
    return [...common, dash, dash, progress, dash, dash, dash]
  }
  return [
    ...common,
    {
      node: (
        <div className="min-w-0">
          <Tag label={PROJECT_STATUS_LABEL[p.status]} tone={PROJECT_STATUS_TONE[p.status]} />
          {/* One line, so every row keeps the same height (owner, 2026-10-19). */}
          {quiet ? <div title={quiet} className="mt-0.5 truncate text-caption font-semibold text-warning">{quiet}</div> : null}
        </div>
      ),
    },
    // No health for a Project that is finished, cancelled or not started: the
    // server sends null and a dash says so, rather than a made-up "On track".
    p.health
      ? { tag: HEALTH_LABEL[p.health], tone: HEALTH_TONE[p.health] }
      : { node: <span className={TONE.muted}>—</span> },
    {
      node: (
        <span className={p.progressPercent === null ? TONE.muted : undefined}>{progressText(p.progressPercent)}</span>
      ),
    },
    {
      node: (
        <div className="min-w-0">
          <span className={p.daysLeft !== null && p.daysLeft < 0 ? "font-semibold text-danger" : undefined}>
            {daysLeftText(p.daysLeft, p.status)}
          </span>
          {finishDateLine(p.dueOn) ? <div className={`text-caption ${TONE.muted}`}>{finishDateLine(p.dueOn)}</div> : null}
        </div>
      ),
    },
    {
      node: (
        <span>
          {p.openTasks}
          {p.lateTasks > 0 ? <span className="font-semibold text-danger"> · {p.lateTasks} late</span> : null}
        </span>
      ),
    },
    // Only subscription projects have one (owner, 2026-10-18).
    { node: <span className={p.nextRenewalOn ? undefined : TONE.muted}>{dayLabel(p.nextRenewalOn)}</span> },
  ]
}

const dayLabel = (day: string | null) => dayText(day, "—")

export function WonSalesPage() {
  const { accessToken } = useSession()
  const [status, setStatus] = useState<string>("")
  const [track, setTrack] = useState<string>("")
  const [health, setHealth] = useState<string>("")
  const [type, setType] = useState("")
  const [choosing, setChoosing] = useState<WonSaleRow | null>(null)
  const { can } = useSalesPermissions()
  const search = useSearch()

  const filters = {
    ...(type ? { type: type as SaleType | "NOT_SORTED" } : {}),
    ...(status ? { status: status as ProjectListRow["status"] } : {}),
    ...(track ? { track: track as SalesTrack } : {}),
    ...(search.q ? { q: search.q } : {}),
  }
  const query = useQuery({
    queryKey: salesKeys.wonSales(filters),
    queryFn: () => listWonSales(accessToken!, filters),
    enabled: !!accessToken,
    // Keeps the rows, and the search box, on screen while a new search loads.
    placeholderData: (previous) => previous,
  })

  const isFiltered = type !== "" || status !== "" || track !== "" || health !== "" || search.q !== ""


  // Counted from the rows on the table, so a tile always agrees with it. The
  // server sends at most 200, and the tiles say so at that point.
  const loaded = useMemo(() => query.data?.rows ?? [], [query.data])
  const rows = useMemo(() => health ? loaded.filter((row) => row.project?.health === health) : loaded, [loaded, health])
  const stats = useMemo<SalesStat[]>(() => {
    const c = overviewStats(rows.flatMap((row) => row.project ?? []))
    const scope = overviewScope(loaded.length)
    return [
      { label: "Not sorted", value: String(rows.filter((row) => !row.saleType).length), sub: "Choose a sale type", icon: RiFolder3Line },
      { label: "Active", value: String(c.active), sub: `Work is moving. ${scope}.`, icon: RiPlayCircleLine },
      { label: "Late", value: String(c.late), sub: "Past a date they owed", icon: RiAlarmWarningLine },
      { label: "At risk", value: String(c.atRisk), sub: "A task is due within 3 days", icon: RiErrorWarningLine },
      { label: "Blocked", value: String(c.blocked), sub: "Waiting on something", icon: RiPauseCircleLine },
      { label: "Due this week", value: String(c.dueThisWeek), sub: "Our target date in the next 7 days", icon: RiCalendar2Line },
    ]
  }, [rows, loaded.length])

  const selectClass =
    "h-9 rounded-md border border-line bg-surface px-2 text-body-sm focus:outline-none focus:ring-2 focus:ring-ink/20"

  // A person in a team has their own section. The other one shows only when it
  // holds a deal they own themselves.
  const team = query.data?.team ?? null
  const sections = SECTIONS.filter(({ track: section }) =>
    track ? section === track : team === null || team === section || loaded.some((row) => row.track === section)
  )

  return (
    <>
      <PageHeader kicker="Sales" title="Won Projects" sub="Development is the app team's work. Deployment is the network team's work." />

      <SalesStatRow stats={stats} isLoading={query.isPending} isError={query.isError} />

      {/* Hidden while the first page loads (UI rule 4): a filter that appears
          after the data and changes it under the reader is a jump, not a
          control. */}
      {!query.isPending ? (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <SearchBox value={search.typed} onChange={search.setTyped} label="Search Won sales" placeholder="Number, name or account" />
          {query.data && team === null ? (
          <div className="flex max-w-full items-center gap-1.5">
          <label htmlFor="project-section" className={`text-caption font-semibold ${TONE.muted}`}>
            Section
          </label>
          <select id="project-section" value={track} onChange={(e) => setTrack(e.target.value)} className={selectClass}>
            <option value="">Both</option>
            {SECTIONS.map((section) => (
              <option key={section.track} value={section.track}>
                {section.title}
              </option>
            ))}
          </select>
          </div>
          ) : null}
          <div className="flex max-w-full items-center gap-1.5">
          <label htmlFor="sale-type" className={`text-caption font-semibold ${TONE.muted}`}>Type</label>
          <select id="sale-type" value={type} onChange={(e) => setType(e.target.value)} className={selectClass}>
            <option value="">All</option>
            <option value="PROJECT">Project</option>
            <option value="PRODUCT">Product</option>
            <option value="NOT_SORTED">Not sorted</option>
          </select>
          </div>
          <div className="flex max-w-full items-center gap-1.5">
          <label htmlFor="project-status" className={`text-caption font-semibold ${TONE.muted}`}>
            Status (Projects only)
          </label>
          <select id="project-status" value={status} onChange={(e) => setStatus(e.target.value)} className={selectClass}>
            <option value="">All</option>
            {PROJECT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {PROJECT_STATUS_LABEL[s]}
              </option>
            ))}
          </select>
          </div>
          <div className="flex max-w-full items-center gap-1.5">
          <label htmlFor="project-health" className={`text-caption font-semibold ${TONE.muted}`}>
            Health (Projects only)
          </label>
          <select id="project-health" value={health} onChange={(e) => setHealth(e.target.value)} className={selectClass}>
            <option value="">All</option>
            {HEALTHS.map((h) => (
              <option key={h} value={h}>
                {HEALTH_LABEL[h]}
              </option>
            ))}
          </select>
          </div>
        </div>
      ) : null}

      {choosing && (
        <AppDialog open title="Choose type" description={choosing.name} onOpenChange={(open) => !open && setChoosing(null)}>
          <SaleActions id={choosing.opportunityId} productLabel={choosing.track === "NETWORKING" ? "Product" : undefined} projectLabel={can("project.start") ? "Project" : undefined} />
          {!can("project.start") && <p className="text-body-sm">Ask a Sales Admin to start a project.</p>}
        </AppDialog>
      )}
      {query.data?.truncated && <p className="text-caption">Showing the newest 200 matching sales. Health filters these sales only.</p>}
      <div className="space-y-6">
        {sections.map((section) => {
          const own = rows.filter((row) => row.track === section.track)
          return (
            <div key={section.track} className="overflow-x-auto">
              <div className="md:min-w-7xl">
                <PanelTable
                  title={section.title}
                  emptyIcon={RiFolder3Line}
                  cols="1.8fr 1.2fr 1fr 1.2fr 1fr 1fr 1.2fr 0.9fr 1fr 1fr 0.7fr 1fr"
                  headers={["Name and number", "Account", "Type", "Owner or manager", "Won date", "Value", "Status", "Health", "Progress", "Days left", "Open tasks", "Next renewal"]}
                  rows={own.map((row) => rowCells(row, () => setChoosing(row)).map(sized))}
                  rowHrefs={own.map((row) => wonRowHref(row.opportunityId, row.saleType, row.project))}
                  isLoading={query.isPending}
                  isError={query.isError}
                  onRetry={() => query.refetch()}
                  emptyTitle={isFiltered ? "Nothing here matches" : `Nothing won in ${section.title} yet`}
                  emptyBody={isFiltered ? "Change the search or filters." : "Mark an opportunity as Won to see it here."}
                  emptyAction={isFiltered ? "Clear search and filters" : undefined}
                  onEmptyAction={() => {
                    setType("")
                    setStatus("")
                    setTrack("")
                    setHealth("")
                    search.clear()
                  }}
                />
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}
