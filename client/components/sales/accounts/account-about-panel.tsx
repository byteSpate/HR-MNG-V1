"use client"

import { useQuery, type UseQueryResult } from "@tanstack/react-query"

import { listContacts } from "@/lib/api/sales/accounts"
import type { AccountOverview, SalesAccountSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { dayOfMoment } from "@/lib/day"
import { roleLabels } from "@/lib/help/contact-roles"
import { Tag } from "@/components/dashboard/tag"
import { UserAvatar } from "@/components/dashboard/user-avatar"
import { AccountChallengesPanel } from "@/components/sales/accounts/account-challenges-panel"
import { CompanyProfilePanel } from "@/components/sales/accounts/company-profile-panel"
import { FactStrip } from "@/components/sales/shared/fact-strip"
import { Panel, PanelError, PanelHeading, PanelSkeleton, RetryNote } from "@/components/sales/shared/panel"
import { daysSince, meetingWhen, taka } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const COLD_DAYS = 30

function Facts({ facts }: { facts: NonNullable<AccountOverview["facts"]> }) {
  const quiet = facts.lastActivityAt ? daysSince(facts.lastActivityAt) : null
  return (
    <FactStrip
      facts={[
        { label: "Open Opportunities", value: facts.openDealCount === 0 ? "None" : taka(facts.openDealAmount), sub: facts.openDealCount === 0 ? undefined : count(facts.openDealCount, "Opportunity", "Opportunities"), tone: facts.openDealCount === 0 ? "muted" : undefined },
        { label: "Won this year", value: facts.wonThisYearCount === 0 ? "None" : taka(facts.wonThisYearAmount), sub: facts.wonThisYearCount === 0 ? undefined : count(facts.wonThisYearCount, "sale", "sales"), tone: facts.wonThisYearCount === 0 ? "muted" : undefined },
        {
          label: "Last activity",
          value: quiet === null ? "Never" : quiet === 0 ? "Today" : quiet === 1 ? "Yesterday" : `${quiet} days ago`,
          sub: facts.lastActivityAt ? dayOfMoment(facts.lastActivityAt) : undefined,
          tone: quiet === null || quiet > COLD_DAYS ? "danger" : undefined,
        },
        { label: "Next meeting", value: facts.nextMeeting ? meetingWhen(facts.nextMeeting.scheduledAt) : "None", sub: facts.nextMeeting?.title, tone: facts.nextMeeting ? undefined : "muted" },
      ]}
    />
  )
}

/** The Champion and the Economic Buyer, then the main contact: who to call first. */
function KeyPeople({ accountId, onOpenContacts }: { accountId: string; onOpenContacts: () => void }) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: ["sales", "accounts", accountId, "contacts"],
    queryFn: () => listContacts(accessToken!, accountId),
    enabled: !!accessToken,
  })
  if (query.isPending) return <PanelSkeleton />
  if (query.isError) return <PanelError onRetry={() => query.refetch()} />
  const key = query.data.filter((c) => c.isChampion || c.isEconomicBuyer || c.isPrimary)
  const gaps = [query.data.some((c) => c.isChampion) ? null : "Champion", query.data.some((c) => c.isEconomicBuyer) ? null : "Economic Buyer"].filter(Boolean)
  return (
    <Panel>
      <PanelHeading
        title="Key people"
        action={
          <Button type="button" variant="link" onClick={onOpenContacts} className="h-auto p-0 text-caption font-bold">
            {query.data.length === 0 ? "Contacts" : `All ${count(query.data.length, "contact", "contacts")}`}
          </Button>
        }
      />
      {key.length > 0 ? (
        <ul>
          {key.map((c) => (
            <li key={c.id} className="flex items-start gap-3 border-b border-surface-sunken py-3 first:pt-0 last:border-b-0 last:pb-0">
              <UserAvatar name={c.name} className="size-8" textClassName="text-caption" />
              <div className="min-w-0">
                <div className="text-body-sm font-semibold [overflow-wrap:anywhere]">{c.name}</div>
                <div className="text-caption text-ink-muted [overflow-wrap:anywhere]">{[c.designation, c.isPrimary ? "Main contact" : null].filter(Boolean).join(" · ")}</div>
                {roleLabels(c).length > 0 ? <div className="mt-1 flex flex-wrap gap-1">{roleLabels(c).map((label) => <Tag key={label} label={label} tone="green" />)}</div> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      {gaps.length > 0 ? <p className="mt-3 text-caption font-semibold text-warning first:mt-0">No {gaps.join(" or ")} marked yet.</p> : null}
    </Panel>
  )
}

function Relationship({ facts }: { facts: NonNullable<AccountOverview["facts"]> }) {
  const rows = [
    { label: "Won so far", value: facts.wonCount === 0 ? "Nothing yet" : `${taka(facts.wonAmount)} from ${count(facts.wonCount, "sale", "sales")}` },
    ...(facts.lastSale ? [{ label: "Last sale", value: `${facts.lastSale.name}${facts.lastSale.closedAt ? `, ${dayOfMoment(facts.lastSale.closedAt)}` : ""}` }] : []),
    { label: "Meetings held this year", value: String(facts.meetingsThisYear) },
  ]
  return (
    <Panel>
      <PanelHeading title="Relationship" />
      <dl className="divide-y divide-surface-sunken text-body-sm">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-4 py-2 first:pt-0 last:pb-0">
            <dt className="shrink-0 text-caption text-ink-muted">{row.label}</dt>
            <dd className="text-right font-semibold tabular-nums [overflow-wrap:anywhere]">{row.value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  )
}

/**
 * How the account is doing and what the customer needs (owner, 2026-12-31).
 * Who and where are in the page's header, so they are not said again here.
 */
export function AccountAboutPanel({ account, overview, onOpenContacts }: { account: SalesAccountSummary; overview: UseQueryResult<AccountOverview>; onOpenContacts: () => void }) {
  const facts = overview.data?.facts
  return (
    <div className="grid gap-4">
      {overview.isPending ? <Skeleton className="h-20 w-full" /> : overview.isError ? (
        <Panel><RetryNote onRetry={() => overview.refetch()}>The numbers for this account could not be loaded.</RetryNote></Panel>
      ) : facts ? <Facts facts={facts} /> : null}
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-4">
          <AccountChallengesPanel accountId={account.id} canManage={account.canManage} />
          <CompanyProfilePanel accountId={account.id} />
        </div>
        <div className="grid min-w-0 gap-4">
          <KeyPeople accountId={account.id} onOpenContacts={onOpenContacts} />
          {facts ? <Relationship facts={facts} /> : null}
        </div>
      </div>
    </div>
  )
}
