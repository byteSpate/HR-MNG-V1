"use client"

import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { MoneySection } from "@/components/money/money-section"
import { Input } from "@/components/ui/input"
import { opportunityWriteKeys, salesKeys } from "@/lib/api/sales/keys"
import { getOpportunity, listDocumentLinks, updateDelivery } from "@/lib/api/sales/opportunities"
import type { OpportunityLineSummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { officeDay, expiryLabel } from "@/lib/product-delivery"
import { SaleActions } from "../opportunities/opportunity-project-panel"
import { Panel, PanelHeading } from "../shared/panel"
import { taka } from "../shared/sales-shared"
import { useSalesPermissions } from "../shared/use-sales-permissions"

function ProductRow({ line, editable }: { line: OpportunityLineSummary; editable: boolean }) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: (body: Parameters<typeof updateDelivery>[2]) => updateDelivery(accessToken!, line.id, body),
    onSuccess: async () => {
      await Promise.all(opportunityWriteKeys(line.opportunityId).map((queryKey) => client.invalidateQueries({ queryKey })))
    },
  })
  const today = officeDay()
  const expiry = expiryLabel(line.warrantyEndsOn, today)
  const disabled = !editable || save.isPending
  return (
    <tr className="border-b border-line align-top">
      {[line.product, line.oemBrand, line.model, line.partNo, line.quantity, line.supplier?.name].map((value, i) => (
        <td key={i} className="py-3 pr-4">{value ?? "—"}</td>
      ))}
      <td className="py-3 pr-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" disabled={disabled} checked={!!line.deliveredOn} aria-label={`Delivered ${line.product}`}
            onChange={(e) => save.mutate({ delivered: e.target.checked })} />
          {line.deliveredOn ? "Delivered" : "Pending"}
        </label>
        {line.deliveredOn && (
          <Input type="date" max={today} aria-label={`Delivery date for ${line.product}`} disabled={disabled}
            key={`${line.deliveredOn}-${save.isError}`} defaultValue={line.deliveredOn}
            onBlur={(e) => {
              const deliveredOn = e.target.value
              if (deliveredOn && deliveredOn !== line.deliveredOn) save.mutate({ deliveredOn })
            }} />
        )}
        <span className="text-caption text-ink-muted">{line.deliveredByName}</span>
        {save.isError && <PanelAlert>{toMessage(save.error)}</PanelAlert>}
      </td>
      <td className="space-y-1 py-3">
        <Input type="date" aria-label={`Warranty or licence end for ${line.product}`} disabled={disabled}
          key={`${line.warrantyEndsOn}-${save.isError}`} defaultValue={line.warrantyEndsOn ?? ""}
          onBlur={(e) => {
            const warrantyEndsOn = e.target.value || null
            if (warrantyEndsOn !== line.warrantyEndsOn) save.mutate({ warrantyEndsOn })
          }} />
        {expiry && <Tag label={expiry} tone={expiry === "Ended" ? "red" : "yellow"} />}
      </td>
    </tr>
  )
}

function GeneralDocuments({ id }: { id: string }) {
  const { accessToken } = useSession()
  const links = useQuery({
    queryKey: salesKeys.opportunityDocuments(id),
    queryFn: () => listDocumentLinks(accessToken!, id),
    enabled: !!accessToken,
    select: (rows) => rows.filter((row) => row.kind === "GENERAL" && row.url),
  })
  return (
    <Panel>
      <PanelHeading title="Documents" />
      {links.isPending ? "Loading…" : links.isError ? <PanelAlert>{toMessage(links.error)}</PanelAlert> :
        links.data.length ? links.data.map((link) => (
          <a className="block text-body-sm underline" key={link.id} href={link.url!} target="_blank" rel="noopener noreferrer">{link.name}</a>
        )) : "No documents yet."}
    </Panel>
  )
}

export function ProductSalePage({ opportunityId }: { opportunityId: string }) {
  const { accessToken } = useSession()
  const { can } = useSalesPermissions()
  const query = useQuery({
    queryKey: salesKeys.opportunity(opportunityId),
    queryFn: () => getOpportunity(accessToken!, opportunityId),
    enabled: !!accessToken,
  })
  const link = <Link className="text-body-sm font-semibold underline" href={`/sales/opportunities/${opportunityId}`}>Open the opportunity</Link>
  if (query.isPending) return <p>Loading products…</p>
  if (query.isError) return <PanelAlert>{toMessage(query.error)}</PanelAlert>
  const deal = query.data
  if (deal.status !== "WON" || deal.saleType !== "PRODUCT") return <p>This opportunity is not a Won product sale. {link}</p>
  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <PageHeader kicker={deal.serial} title={deal.name}
        sub={`${deal.salesAccountName} · Owner ${deal.ownerName} · Won ${deal.closedAt ? officeDay(new Date(deal.closedAt)) : "—"} · ${taka(deal.amount)}`} />
      <div className="flex flex-wrap items-center gap-3">
        <Tag label="Product" tone="neutral" />
        {link}
        {deal.canManage && can("project.start") && <SaleActions id={deal.id} projectLabel="Start project" />}
      </div>
      <Panel>
        <PanelHeading title="Products" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-body-sm">
            <thead><tr className="border-b border-line text-caption text-ink-muted">
              {["Product", "Brand", "Model", "Part number", "Quantity", "Supplier", "Delivered", "Warranty or licence end"].map((label) => (
                <th key={label} className="py-2 pr-4 whitespace-nowrap">{label}</th>
              ))}
            </tr></thead>
            <tbody>{deal.lines.map((line) => <ProductRow key={line.id} line={line} editable={deal.canManage} />)}</tbody>
          </table>
        </div>
        {!deal.lines.length && <p>No products recorded.</p>}
      </Panel>
      <GeneralDocuments id={deal.id} />
      <MoneySection opportunityId={deal.id} />
    </div>
  )
}
