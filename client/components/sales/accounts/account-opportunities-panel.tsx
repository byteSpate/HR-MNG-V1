"use client"

import { useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"

import { getAccountMargin } from "@/lib/api/sales/accounts"
import { listOpportunities } from "@/lib/api/sales/opportunities"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import type { SalesAccountSummary } from "@/lib/api/types"
import { taka } from "@/components/sales/shared/sales-shared"
import { OPPORTUNITY_STATUS_LABEL, OPPORTUNITY_STATUS_TONE, stageSentence } from "@/components/sales/shared/sales-shared"
import { Tag } from "@/components/dashboard/tag"
import { Panel, PanelError, PanelHeading, PanelSkeleton } from "@/components/sales/shared/panel"
import { OpportunityFormDialog } from "@/components/sales/opportunities/opportunity-form-dialog"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/**
 * "Margin won": the profit on the account's won deals, added up by the
 * server. Loading, broken and "nothing won yet" each get their own line, so a
 * failed read never passes for an account that has made nothing.
 */
function MarginWon({ accountId }: { accountId: string }) {
  const { accessToken } = useSession()
  const marginQuery = useQuery({
    queryKey: salesKeys.accountMargin(accountId),
    queryFn: () => getAccountMargin(accessToken!, accountId),
    enabled: !!accessToken,
  })

  if (marginQuery.isPending) return <Skeleton className="mb-3 h-4 w-48" />
  if (marginQuery.isError) {
    return (
      <p className="mb-3 flex flex-wrap items-center gap-2 text-caption text-danger">
        Margin won could not be loaded.
        <button type="button" onClick={() => marginQuery.refetch()} className="font-bold underline">
          Try again
        </button>
      </p>
    )
  }

  const { value, counted, missing, dealsWithoutProducts } = marginQuery.data
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`
  const amount = Number(value) < 0 ? `a loss of ${taka(String(-Number(value)))}` : taka(value)
  // What could not be counted, named rather than folded in as zero.
  const gaps = [
    missing > 0 ? `${count(missing, "product")} with no margin yet` : null,
    dealsWithoutProducts > 0 ? `${count(dealsWithoutProducts, "won Opportunity")} with no products` : null,
  ]
    .filter(Boolean)
    .join(", and ")
  const nothingWon = counted === 0 && missing === 0 && dealsWithoutProducts === 0
  return (
    <p className="mb-3 text-caption leading-relaxed text-ink-muted">
      <span className="font-semibold text-ink-body">Margin won: </span>
      {nothingWon
        ? "no Opportunities won on this account yet."
        : counted === 0
          ? `no margin yet (${gaps}).`
          : `${amount} from ${count(counted, "product")} on won Opportunities${gaps ? `, not counting ${gaps}` : ""}.`}
    </p>
  )
}

/**
 * The account's deals, and the one place a new deal is started from.
 *
 * Deals are open only to the people who work the account. Asking the server
 * on behalf of anybody else returns an empty list, which would read as "this
 * account has no deals" — a claim nobody checked — so the list is not
 * requested for a read-only viewer at all, and the panel says why instead.
 */
export function AccountOpportunitiesPanel({ account }: { account: SalesAccountSummary }) {
  const { accessToken } = useSession()
  const [createOpen, setCreateOpen] = useState(false)

  const dealsQuery = useQuery({
    queryKey: salesKeys.opportunities({ salesAccountId: account.id }),
    queryFn: () => listOpportunities(accessToken!, { salesAccountId: account.id }),
    enabled: !!accessToken && account.canManage,
  })

  // A Sales Admin can switch creating Opportunities off for Sales Users. For
  // looks only: the server refuses it either way.
  const { can } = useSalesPermissions()

  if (!account.canManage) {
    return (
      <Panel>
        <PanelHeading title="Opportunities" />
        <p className="text-caption leading-relaxed text-ink-muted">
          Only the owner, the collaborators and Sales Admins can open the Opportunities on this account.
        </p>
      </Panel>
    )
  }
  if (dealsQuery.isPending) return <PanelSkeleton />
  if (dealsQuery.isError) return <PanelError onRetry={() => dealsQuery.refetch()} />

  const deals = dealsQuery.data.items

  return (
    <Panel>
      <PanelHeading
        title="Opportunities"
        action={
          <Button
            onClick={() => setCreateOpen(true)}
            disabled={!can("opportunity.create")}
            title={can("opportunity.create") ? undefined : "A Sales Admin has turned this off for Sales Users."}
            className="h-auto rounded-md bg-action px-2.5 py-1.5 text-caption font-bold text-on-dark hover:bg-action-hover"
          >
            New opportunity
          </Button>
        }
      />
      {deals.length > 0 ? <MarginWon accountId={account.id} /> : null}
      {deals.length === 0 ? (
        <p className="text-caption leading-relaxed text-ink-muted">
          No Opportunities on this account yet. An Opportunity is one thing we may sell here, like a
          firewall upgrade or a switching refresh. It has its own stage, value and next step.
        </p>
      ) : (
        <ul className="-mx-2 divide-y divide-surface-sunken">
          {deals.map((deal) => (
            <li key={deal.id}>
              <Link
                href={`/sales/opportunities/${deal.id}`}
                className="flex items-center justify-between gap-3 rounded-md px-2 py-2.5 transition-colors hover:bg-surface-subtle focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
              >
                <div className="min-w-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 font-mono text-caption text-ink-muted">{deal.serial}</span>
                    <span className="truncate text-body-sm font-semibold">{deal.name}</span>
                  </div>
                  <div className="mt-0.5 truncate text-caption text-ink-muted">
                    {stageSentence(deal.status, deal.stage)} · {deal.ownerName}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {/* No price yet, never ৳0. */}
                  <span className={deal.amount === null ? "text-caption text-ink-muted" : "text-caption font-semibold"}>
                    {taka(deal.amount)}
                  </span>
                  <Tag label={OPPORTUNITY_STATUS_LABEL[deal.status]} tone={OPPORTUNITY_STATUS_TONE[deal.status]} />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {/* The list is one page. Said rather than implied, so a long-running
          account does not look like it has exactly fifty deals. */}
      {dealsQuery.data.nextCursor ? (
        <p className="mt-2 text-caption text-ink-muted">Showing the 50 newest Opportunities on this account.</p>
      ) : null}
      <OpportunityFormDialog accountId={account.id} open={createOpen} onOpenChange={setCreateOpen} />
    </Panel>
  )
}
