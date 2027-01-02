"use client"

import { useState } from "react"

import type { OpportunitySummary } from "@/lib/api/types"
import { dayText } from "@/lib/day"
import { AppDialog } from "@/components/ds/app-dialog"
import { MoreLink } from "@/components/sales/dashboard/charts"
import { DayBox, FactRow, NextStepFact } from "@/components/sales/shared/deal-facts"
import { Button } from "@/components/ui/button"

/** The two things a person changes from the Before Quotation list, with the same editors as the Opportunity page. */
export function QuickChangeDialog({ deal, onClose }: { deal: OpportunitySummary; onClose: () => void }) {
  const [isPicking, setPicking] = useState(false)
  return (
    <AppDialog open onOpenChange={(open) => !open && onClose()} title={deal.name} description={`${deal.salesAccountName} · ${deal.serial}`}>
      <div className="-mx-4 -my-3">
        <NextStepFact deal={deal} canManage={deal.canManage} />
        <FactRow
          label="Quote planned"
          actions={deal.canManage && !isPicking ? <Button type="button" variant="outline" onClick={() => setPicking(true)} className="h-8 px-3 text-caption font-bold">Change day</Button> : null}
          box={isPicking ? <DayBox deal={deal} kind="quote" onClose={() => setPicking(false)} /> : null}
        >
          {deal.expectedQuoteOn ? dayText(deal.expectedQuoteOn.slice(0, 10)) : <span className="text-ink-muted">No day yet</span>}
        </FactRow>
        <div className="border-t border-line px-4 py-3 sm:px-5">
          <MoreLink href={`/sales/opportunities/${deal.id}`}>Open the Opportunity</MoreLink>
        </div>
      </div>
    </AppDialog>
  )
}
