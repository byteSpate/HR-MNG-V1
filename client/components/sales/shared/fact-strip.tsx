import type { ReactNode } from "react"

import { cn } from "@/lib/utils"

export interface StripFact {
  label: string
  value: ReactNode
  sub?: ReactNode
  /** A small button under it, like "Change day". */
  action?: ReactNode
  tone?: "danger" | "warning" | "muted"
}

const TONES = { danger: "text-danger", warning: "text-warning", muted: "text-ink-muted" } as const

/** Four facts side by side in one card, split by lines. Two by two on a phone. */
export function FactStrip({ facts, footer }: { facts: StripFact[]; footer?: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-md border border-line bg-surface">
      <dl className="grid grid-cols-2 gap-px bg-line lg:grid-cols-4">
        {facts.map((fact) => (
          <div key={fact.label} className="min-w-0 bg-surface px-4 py-3 sm:px-5">
            <dt className="text-caption text-ink-muted">{fact.label}</dt>
            <dd className={cn("mt-0.5 text-title-sm font-bold tabular-nums [overflow-wrap:anywhere]", fact.tone ? TONES[fact.tone] : "text-ink")}>{fact.value}</dd>
            {fact.sub ? <dd className={cn("text-caption [overflow-wrap:anywhere]", fact.tone === "danger" ? "text-danger" : "text-ink-muted")}>{fact.sub}</dd> : null}
            {fact.action ? <dd>{fact.action}</dd> : null}
          </div>
        ))}
      </dl>
      {footer}
    </div>
  )
}
