import { STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { stagesFor } from "@/lib/api/sales/stages"
import type { OpportunitySummary } from "@/lib/api/types"
import { cn } from "@/lib/utils"

/**
 * Our own work, one step after another, so it is a numbered row. Technical Win
 * and Technical Loss are the two ends of the last step.
 */
export function TechnicalSteps({ deal }: { deal: OpportunitySummary }) {
  const lost = deal.stage === "TECHNICAL_LOSS"
  const steps = stagesFor(deal.track).filter((s) => s !== (lost ? "TECHNICAL_WIN" : "TECHNICAL_LOSS"))
  const at = steps.indexOf(deal.stage)
  return (
    <ol className="grid gap-y-2 sm:grid-flow-col sm:auto-cols-fr">
      {steps.map((stage, i) => {
        const done = i < at
        const now = i === at
        return (
          <li key={stage} aria-current={now ? "step" : undefined} className="flex min-w-0 items-center gap-2 sm:flex-col sm:items-start">
            <span className="flex items-center sm:w-full">
              <span
                className={cn(
                  "grid size-6 shrink-0 place-items-center rounded-full border-2 text-caption font-bold tabular-nums",
                  now && lost ? "border-danger text-danger" : done ? "border-action bg-action text-on-dark" : now ? "border-action text-action-ink" : "border-line bg-surface-sunken text-ink-muted"
                )}
              >
                {i + 1}
              </span>
              {i < steps.length - 1 ? <span aria-hidden className={cn("mx-1.5 hidden h-0.5 flex-1 rounded-full sm:block", done ? "bg-action" : "bg-line")} /> : null}
            </span>
            <span className={cn("text-caption sm:pr-2", now ? "font-bold text-ink" : done ? "text-ink-body" : "text-ink-muted")}>{STAGE_LABEL[stage]}</span>
          </li>
        )
      })}
    </ol>
  )
}
