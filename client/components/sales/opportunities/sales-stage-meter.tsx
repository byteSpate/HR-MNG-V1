import { FORECAST_LABEL } from "@/components/sales/shared/forecast"
import { FORECAST_FILL } from "@/components/sales/shared/forecast-bar"
import { SALES_STAGE_HELP, SALES_STAGE_LABEL } from "@/lib/api/sales/sales-stage-help"
import type { OpportunitySummary } from "@/lib/api/types"
import { salesStageMeter } from "@/lib/sales-stage-meter"
import { cn } from "@/lib/utils"

/** Wider for the four Pipeline stages, so every block is the same size. */
const GRID = "grid grid-cols-[4fr_3fr_3fr] gap-2"

/**
 * Where the customer is in buying. Ten stages with long names do not fit in a
 * row of steps, so it is a meter: ten blocks in the three forecast groups, in
 * the same greens as the forecast bar on the list.
 */
export function SalesStageMeter({ deal }: { deal: OpportunitySummary }) {
  const meter = salesStageMeter(deal.track, deal.salesStage)
  const open = deal.status === "ONGOING"
  return (
    <div>
      <div role="img" aria-label={meter.position === 0 ? "No sales stage set" : `Sales stage ${meter.position} of 10`} className={GRID}>
        {meter.groups.map((group) => (
          <div key={group.forecast} className="min-w-0">
            <div className="flex gap-1">
              {group.stages.map((s) => (
                <span
                  key={s.stage}
                  title={`${s.number}. ${SALES_STAGE_LABEL[s.stage]}`}
                  className={cn("h-2.5 flex-1 rounded-sm", s.reached ? FORECAST_FILL[group.forecast] : "bg-surface-sunken", s.current ? "outline-2 outline-offset-2 outline-action" : "")}
                />
              ))}
            </div>
            <div className={cn("mt-2 text-caption", meter.forecast === group.forecast ? "font-bold text-ink" : "text-ink-muted")}>
              {FORECAST_LABEL[group.forecast]} <span className="font-normal whitespace-nowrap text-ink-muted tabular-nums">{group.range}</span>
            </div>
          </div>
        ))}
      </div>
      {open && meter.next ? (
        <p className="mt-3 text-caption leading-relaxed text-ink-muted">
          {meter.position === 0 ? "First stage: " : "Next for the customer: "}
          <span className="font-bold text-ink">{SALES_STAGE_LABEL[meter.next]}</span>. {SALES_STAGE_HELP[meter.next].meaning}
        </p>
      ) : null}
    </div>
  )
}

/** "Stage 2 of 10. Counts as Pipeline in the forecast." Only an ongoing Opportunity has a forecast. */
export function salesStagePlace(deal: OpportunitySummary): string | null {
  const meter = salesStageMeter(deal.track, deal.salesStage)
  if (meter.position === 0) return null
  return `Stage ${meter.position} of 10.${deal.status === "ONGOING" ? ` Counts as ${FORECAST_LABEL[meter.forecast]} in the forecast.` : ""}`
}
