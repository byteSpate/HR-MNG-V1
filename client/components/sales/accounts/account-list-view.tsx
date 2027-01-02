"use client"

import { useMemo, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { RiAlertLine, RiArrowRightLine, RiBriefcaseLine, RiBuilding2Line, RiPhoneLine, RiTimeLine, RiUserUnfollowLine } from "@remixicon/react"

import { ACCOUNT_NEEDS, ACCOUNT_SORTS, ACCOUNT_TABS, inAccountTab, isCold, matchesNeed, sortAccounts, yourPart, type AccountNeed, type AccountSort, type AccountTab, type FactsById } from "@/lib/account-list"
import { getAccountListFacts, getAccountOverview, getSalesAccount } from "@/lib/api/sales/accounts"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesAccountSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { matchesAccount } from "@/lib/sales-search"
import { PanelAlert, PanelTable, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { TableCell } from "@/components/dashboard/types"
import { PhoneRow } from "@/components/sales/shared/phone-row"
import { CountChips, CountTabs, SortHeading, SortSelect, oneOf, useListParams, useRowIntent, type SortColumn } from "@/components/sales/shared/list-controls"
import { ACCOUNT_STATUS_LABEL, ACCOUNT_STATUS_TONE, daysSince, meetingWhen, taka } from "@/components/sales/shared/sales-shared"
import { FilterSheet } from "@/components/sales/shared/filter-sheet"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"

const TAB_LABEL: Record<AccountTab, string> = { all: "All", active: "Active", notActive: "Not active", needOwner: "Need owner" }
const NEED_CHIP = {
  cold: { label: "No activity in 30 days", icon: RiTimeLine, tone: "danger" },
  open: { label: "Has open Opportunities", icon: RiBriefcaseLine },
  noChampion: { label: "No Champion yet", icon: RiUserUnfollowLine, tone: "warning" },
  unverified: { label: "Unverified contacts", icon: RiPhoneLine },
} as const

const FULL: SortColumn<AccountSort>[] = [
  { key: "name", label: "Sales Account", first: "asc" },
  { key: "owner", label: "Owner", first: "asc" },
  { key: "open", label: "Open Opportunities", first: "desc" },
  { key: "won", label: "Won this year", first: "desc" },
  { key: "activity", label: "Last activity", first: "desc" },
  { key: "meeting", label: "Next meeting", first: "asc" },
]
const SIMPLE: SortColumn<AccountSort>[] = [
  { key: "name", label: "Sales Account", first: "asc" },
  { key: "owner", label: "Owner", first: "asc" },
  { key: "status", label: "Status", first: "asc" },
  { key: "you", label: "You", first: "asc" },
]

const PART = ["You own it", "You help on it", null] as const
const NONE = <span className="text-body-sm text-ink-muted">None</span>

function ago(iso: string): string {
  const days = daysSince(iso)
  return days === 0 ? "Today" : days === 1 ? "Yesterday" : `${days} days ago`
}

function NameCell({ account, note }: { account: SalesAccountSummary; note: string | null }) {
  return (
    <div className="min-w-0 text-body-sm">
      <span className="block font-semibold [overflow-wrap:anywhere]">{account.name}</span>
      {account.industry || note ? (
        <span className="block text-caption text-ink-muted">{[account.industry, note].filter(Boolean).join(" · ")}</span>
      ) : null}
    </div>
  )
}

function OwnerCell({ account }: { account: SalesAccountSummary }) {
  return (
    <div className="min-w-0 text-body-sm">
      <span className="block truncate">{account.ownerName}</span>
      {account.ownerActive ? null : (
        <span className="mt-0.5 flex items-center gap-1 text-caption font-semibold text-danger">
          <RiAlertLine className="size-3 shrink-0" aria-hidden />
          Needs a new owner
        </span>
      )}
    </div>
  )
}

/**
 * The account lists (owner, 2026-12-31).
 *
 * Full, for My Accounts and for a Sales Manager or Sales Admin on All
 * Accounts: tabs, "Needs you", and what is going on at each account. Simple,
 * for a Sales User on All Accounts: a list to look a company up in. The gaps
 * and the money of other people's accounts are not theirs to chase, and the
 * server does not send them.
 */
export function AccountListView({
  scope,
  full,
  accounts,
  isLoading,
  isError,
  onRetry,
  empty,
}: {
  scope: "mine" | "all"
  full: boolean
  accounts: SalesAccountSummary[]
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  /** What an unfiltered empty list says and offers. */
  empty: { title: string; body: string; action?: string; onAction?: () => void; arrow?: boolean }
}) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const params = useListParams()
  // Read once per visit: "30 days ago" must not move while somebody reads the list.
  const [now] = useState(() => new Date())
  const search = useSearch((q) => params.set({ q }), params.get("q") ?? "")

  const tabs = ACCOUNT_TABS.filter((t) => scope === "all" || t !== "needOwner")
  const tab = full ? oneOf(params.get("tab"), tabs, "all" as const) : "all"
  const need = full ? oneOf(params.get("need"), ACCOUNT_NEEDS, null) : null
  const role = scope === "mine" ? oneOf(params.get("role"), ["owner", "collaborator"] as const, null) : null
  const owner = params.get("owner")
  const industry = params.get("industry")
  const columns = full ? FULL : SIMPLE
  const sort = oneOf(params.get("sort"), ACCOUNT_SORTS.filter((s) => columns.some((c) => c.key === s)), full ? ("open" as const) : ("name" as const))
  const dir = params.get("dir") === "asc" || params.get("dir") === "desc" ? (params.get("dir") as "asc" | "desc") : columns.find((c) => c.key === sort)!.first

  const factsQuery = useQuery({
    queryKey: salesKeys.accountFacts(scope),
    queryFn: () => getAccountListFacts(accessToken!, scope),
    enabled: !!accessToken && full,
  })
  const facts: FactsById = useMemo(() => factsQuery.data ?? {}, [factsQuery.data])

  const intent = useRowIntent((href) => {
    if (!accessToken) return
    const id = href.split("/").pop()!
    void client.prefetchQuery({ queryKey: salesKeys.account(id), queryFn: () => getSalesAccount(accessToken, id) })
    void client.prefetchQuery({ queryKey: salesKeys.accountOverview(id), queryFn: () => getAccountOverview(accessToken, id) })
  })

  const owners = useMemo(() => [...new Map(accounts.map((a) => [a.ownerEmployeeId, a.ownerName])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [accounts])
  const industries = useMemo(() => [...new Set(accounts.flatMap((a) => (a.industry ? [a.industry] : [])))].sort((a, b) => a.localeCompare(b)), [accounts])

  // Search, owner and industry narrow everything, the counts too. A tab narrows
  // the "Needs you" counts. So each number is what pressing it would show.
  const found = useMemo(
    () =>
      accounts.filter(
        (a) =>
          matchesAccount(a, search.q) &&
          (!owner || a.ownerEmployeeId === owner) &&
          (!industry || a.industry === industry) &&
          (!role || (role === "owner") === a.viewerIsOwner)
      ),
    [accounts, search.q, owner, industry, role]
  )
  const inTab = found.filter((a) => inAccountTab(a, tab))
  const rows = sortAccounts(need ? inTab.filter((a) => matchesNeed(facts[a.id], need, now)) : inTab, facts, sort, dir)

  const filtered = !!(search.q || owner || industry || role || need) || tab !== "all"
  const clear = () => {
    search.clear()
    params.set({ q: null, tab: null, need: null, owner: null, industry: null, role: null })
  }

  const cells = (a: SalesAccountSummary): TableCell[] => {
    if (!full) {
      const part = PART[yourPart(a)]
      return [
        { node: <NameCell account={a} note={null} /> },
        { node: <OwnerCell account={a} /> },
        { tag: ACCOUNT_STATUS_LABEL[a.status], tone: ACCOUNT_STATUS_TONE[a.status] },
        { node: <span className={part ? "text-body-sm font-semibold text-action-ink" : "text-body-sm text-ink-muted"}>{part ?? "-"}</span> },
      ]
    }
    const f = facts[a.id]
    const name = {
      node: (
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <NameCell account={a} note={f && !f.hasChampion ? "No Champion yet" : null} />
          {a.status === "ACTIVE" ? null : <Tag label={ACCOUNT_STATUS_LABEL[a.status]} tone={ACCOUNT_STATUS_TONE[a.status]} />}
        </div>
      ),
    }
    // The list draws before its numbers arrive. A gap is honest; a dash would read as an answer.
    if (!f) return [name, { node: <OwnerCell account={a} /> }, ...Array.from({ length: 4 }, () => ({ node: <span aria-hidden>&nbsp;</span> }))]
    return [
      name,
      { node: <OwnerCell account={a} /> },
      {
        node: f.openDealCount === 0 ? NONE : (
          <span className="block text-body-sm tabular-nums">
            <span className="block font-semibold">{taka(f.openDealAmount)}</span>
            <span className="block text-caption text-ink-muted">{f.openDealCount} open</span>
          </span>
        ),
      },
      { node: f.wonThisYearAmount === null ? NONE : <span className="text-body-sm tabular-nums">{taka(f.wonThisYearAmount)}</span> },
      { node: <span className={isCold(f.lastActivityAt, now) ? "text-body-sm font-semibold text-danger" : "text-body-sm"}>{f.lastActivityAt ? ago(f.lastActivityAt) : "Never"}</span> },
      { node: f.nextMeetingAt ? <span className="text-body-sm">{meetingWhen(f.nextMeetingAt)}</span> : NONE },
    ]
  }

  /** Two lines on a phone: who it is, then what is going on there. */
  const phoneRow = (a: SalesAccountSummary) => {
    const f = facts[a.id]
    const warn = !a.ownerActive ? "Needs a new owner" : f && !f.hasChampion ? "No Champion yet" : null
    return (
      <PhoneRow key={a.id} name={a.name} figure={f && f.openDealCount > 0 ? taka(f.openDealAmount) : null}>
        <span className="block">
          {[a.status === "ACTIVE" ? null : ACCOUNT_STATUS_LABEL[a.status], a.ownerName, full ? null : a.industry, full ? null : PART[yourPart(a)], f?.openDealCount ? `${f.openDealCount} open` : null].filter(Boolean).join(" · ")}
        </span>
        {f || warn ? (
          <span className="block">
            {f ? <span className={isCold(f.lastActivityAt, now) ? "font-semibold text-danger" : undefined}>{f.lastActivityAt ? `Last activity ${ago(f.lastActivityAt).toLowerCase()}` : "No activity yet"}</span> : null}
            {f?.nextMeetingAt ? ` · Meeting ${meetingWhen(f.nextMeetingAt)}` : null}
            {warn ? <span className="font-semibold text-warning">{f ? " · " : ""}{warn}</span> : null}
          </span>
        ) : null}
      </PhoneRow>
    )
  }

  const ready = !isLoading && !isError && accounts.length > 0
  return (
    <section className="rounded-md border border-line bg-surface">
      {/* Hidden while the list loads: a count beside a skeleton reads as an answer. */}
      {ready ? (
        <>
          {full ? (
            <CountTabs
              label="Account status"
              value={tab}
              onChange={(next) => params.set({ tab: next === "all" ? null : next })}
              tabs={tabs.map((t) => ({ value: t, label: TAB_LABEL[t], count: found.filter((a) => inAccountTab(a, t)).length, alert: t === "needOwner" }))}
            />
          ) : null}
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
            <SearchBox value={search.typed} onChange={search.setTyped} label="Search accounts" placeholder="Name, industry, owner or collaborator" />
            <FilterSheet active={[owner, industry, role].filter(Boolean).length} onClear={() => params.set({ owner: null, industry: null, role: null })}>
            {owners.length > 1 ? (
              <Select value={owner ?? "ANY"} onValueChange={(v) => params.set({ owner: v === "ANY" ? null : v })}>
                <SelectTrigger aria-label="Account owner" className="h-9 w-auto min-w-36">
                  <SelectValue>{() => owners.find(([id]) => id === owner)?.[1] ?? "Any owner"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ANY">Any owner</SelectItem>
                  {owners.map(([id, name]) => <SelectItem key={id} value={id}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : null}
            {industries.length > 1 ? (
              <Select value={industry ?? "ANY"} onValueChange={(v) => params.set({ industry: v === "ANY" ? null : v })}>
                <SelectTrigger aria-label="Industry" className="h-9 w-auto min-w-36">
                  <SelectValue>{() => industry ?? "Any industry"}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ANY">Any industry</SelectItem>
                  {industries.map((name) => <SelectItem key={name} value={name}>{name}</SelectItem>)}
                </SelectContent>
              </Select>
            ) : null}
            {scope === "mine" ? (
              <Select value={role ?? "ANY"} onValueChange={(v) => params.set({ role: v === "ANY" ? null : v })}>
                <SelectTrigger aria-label="Whose accounts" className="h-9 w-auto min-w-36">
                  <SelectValue>{() => (role === "owner" ? "I own" : role === "collaborator" ? "I am a collaborator" : "I own or help on")}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ANY">I own or help on</SelectItem>
                  <SelectItem value="owner">I own</SelectItem>
                  <SelectItem value="collaborator">I am a collaborator</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <SortSelect columns={columns} sort={sort} dir={dir} onSort={(s, d) => params.set({ sort: s, dir: d })} />
            </FilterSheet>
            <span className="ml-auto flex items-center gap-3 text-caption text-ink-muted tabular-nums">
              {filtered ? `Showing ${rows.length} of ${accounts.length}` : `${accounts.length} ${accounts.length === 1 ? "account" : "accounts"}`}
              {filtered ? (
                <Button type="button" variant="link" onClick={clear} className="h-auto p-0 text-caption font-bold">
                  Clear filters
                </Button>
              ) : null}
            </span>
          </div>
          {full && factsQuery.data ? (
            <CountChips<AccountNeed>
              title="Needs you"
              value={need}
              onChange={(next) => params.set({ need: next })}
              chips={ACCOUNT_NEEDS.map((n) => ({ value: n, ...NEED_CHIP[n], count: inTab.filter((a) => matchesNeed(facts[a.id], n, now)).length }))}
            />
          ) : null}
          {full && factsQuery.isError ? (
            <div className="px-4 pt-3 sm:px-5">
              <PanelAlert>
                {toMessage(factsQuery.error)}{" "}
                <Button type="button" variant="link" onClick={() => factsQuery.refetch()} className="h-auto p-0 text-caption font-bold text-danger underline">
                  Try again
                </Button>
              </PanelAlert>
            </div>
          ) : null}
        </>
      ) : null}

      <PanelTable
        bare
        emptyIcon={RiBuilding2Line}
        cols={full ? "minmax(0,2.2fr) minmax(0,1.2fr) minmax(0,1.1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.1fr)" : "minmax(0,2fr) minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr)"}
        headers={columns.map((c) => c.label)}
        headerNodes={columns.map((c) => (
          <SortHeading key={c.key} column={c} sort={sort} dir={dir} onSort={(s, d) => params.set({ sort: s, dir: d })} />
        ))}
        rows={rows.map(cells)}
        rowHrefs={rows.map((a) => `/sales/accounts/${a.id}`)}
        rowIntent={intent}
        phoneRows={rows.map(phoneRow)}
        isLoading={isLoading}
        isError={isError}
        onRetry={onRetry}
        emptyTitle={filtered ? "No accounts match" : empty.title}
        emptyBody={filtered ? "No account matches the search and every filter at once. Clear a filter to see more." : empty.body}
        emptyAction={filtered ? "Clear filters" : empty.action}
        emptyActionIcon={filtered || empty.arrow ? <RiArrowRightLine className="size-4" aria-hidden /> : undefined}
        onEmptyAction={filtered ? clear : empty.onAction}
      />
    </section>
  )
}
