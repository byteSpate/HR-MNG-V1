import type { OpportunityStage, OpportunityStatus, SalesTrack } from "@/lib/api/types"
import { tones } from "@/components/dashboard/types"
import { cn } from "@/lib/utils"
import { OPPORTUNITY_STATUS_LABEL, STAGE_LABEL } from "@/components/sales/shared/sales-shared"
import { stagesFor } from "@/lib/api/sales/stages"

/**
 * How far along a deal is: one segment for each step, filled up to its stage.
 * Technical Win and Technical Loss share the last segment, the result. A
 * Technical Loss fills only that one, in red, because it can happen at any step.
 *
 * Otherwise colour carries the outcome. An open deal fills in the page's ink; a
 * won deal in green, a lost one in red, a cancelled one in grey. A closed deal
 * keeps the stage it ended at, the same rule `stageSentence` follows.
 */
export function StageBar({
  status,
  stage,
  track,
  className,
}: {
  status: OpportunityStatus
  stage: OpportunityStage
  /** The bar is the track's own stages, not a fixed set of six. */
  track: SalesTrack
  className?: string
}) {
  const steps = stagesFor(track).filter((s) => s !== "TECHNICAL_LOSS")
  const technicalLoss = stage === "TECHNICAL_LOSS"
  const reached = technicalLoss ? steps.length : steps.indexOf(stage) + 1
  const fill =
    status === "WON"
      ? tones.green.color
      : status === "LOST" || technicalLoss
        ? tones.red.color
        : status === "CANCELLED"
          ? "var(--color-ink-subtle)"
          : "var(--color-ink)"
  const where = `stage ${reached} of ${steps.length}: ${STAGE_LABEL[stage]}`
  const label = status === "ONGOING" ? `S${where.slice(1)}` : `${OPPORTUNITY_STATUS_LABEL[status]} at ${where}`

  return (
    <div role="img" aria-label={label} title={label} className={cn("flex gap-0.5", className)}>
      {steps.map((s, i) => (
        <span
          key={s}
          className="h-1.5 flex-1 rounded-full"
          style={{ background: (technicalLoss ? i === steps.length - 1 : i < reached) ? fill : "var(--color-line)" }}
        />
      ))}
    </div>
  )
}
