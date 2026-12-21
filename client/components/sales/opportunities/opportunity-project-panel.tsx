"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { useState } from "react"

import { saleHref } from "@/lib/product-delivery"
import { changeSaleType } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SaleType, OpportunitySummary } from "@/lib/api/types"
import { PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import { Panel, PanelHeading } from "@/components/sales/shared/panel"
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE } from "@/components/sales/projects/project-shared"
import { Button } from "@/components/ui/button"

export function SaleActions({ id, projectLabel, productLabel }: {
  id: string
  projectLabel?: string
  productLabel?: string
}) {
  const { accessToken } = useSession()
  const router = useRouter()
  const queryClient = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const start = useMutation({
    mutationFn: (type: SaleType) => changeSaleType(accessToken!, id, type),
    onSuccess: (p) => {
      for (const key of opportunityWriteKeys(id)) queryClient.invalidateQueries({ queryKey: key })
      router.push(saleHref(id, p.saleType, p.project) ?? `/sales/opportunities/${id}?tab=project`)
    },
    onError: (err) => setError(toMessage(err)),
  })

  return (
    <div className="flex flex-wrap gap-2">
      {productLabel && <Button variant="outline" disabled={start.isPending} onClick={() => start.mutate("PRODUCT")}>{productLabel}</Button>}
      {projectLabel && <Button disabled={start.isPending} onClick={() => start.mutate("PROJECT")}>{projectLabel}</Button>}
      {error && <PanelAlert>{error}</PanelAlert>}
    </div>
  )
}

export function OpportunityProjectPanel({ deal, canStart }: { deal: OpportunitySummary; canStart: boolean }) {
  return (
    <Panel>
      <PanelHeading title={deal.saleType === "PRODUCT" ? "Product" : deal.saleType ? "Project" : deal.status === "WON" ? "Not sorted" : "Project"} />
      {deal.project ? (
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/sales/projects/${deal.project.id}`} className="text-body-sm font-semibold hover:underline pointer-coarse:inline-block pointer-coarse:py-3">
            {deal.project.name}
          </Link>
          <span className={`text-caption ${TONE.muted}`}>{deal.project.serial}</span>
          <Tag label={PROJECT_STATUS_LABEL[deal.project.status]} tone={PROJECT_STATUS_TONE[deal.project.status]} />
        </div>
      ) : deal.status !== "WON" ? (
        <p className={`text-caption ${TONE.muted}`}>A Project can start once this Opportunity is Won.</p>
      ) : deal.saleType === "PRODUCT" ? (
        <Link className="text-body-sm underline" href={`/sales/projects/product/${deal.id}`}>Open the product page</Link>
      ) : (
        <p className={`text-caption ${TONE.muted}`}>
          {deal.canManage && (canStart || deal.track === "NETWORKING")
            ? "Choose if this sale is products only or a project."
            : "This sale has no type yet. Ask the deal owner or a Sales Admin to choose one."}
        </p>
      )}
      {deal.status === "WON" && deal.canManage && (
        <div className="mt-3">
          <SaleActions
            id={deal.id}
            projectLabel={canStart && deal.saleType !== "PROJECT" ? "Change to project" : undefined}
            productLabel={deal.track === "NETWORKING" && deal.saleType !== "PRODUCT" ? "Change to product" : undefined}
          />
        </div>
      )}
    </Panel>
  )
}
