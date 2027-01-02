import type { ReactNode } from "react"
import { RiArrowRightSLine } from "@remixicon/react"

/**
 * One record of a list on a phone: its name and its main number, then one or two
 * short lines. The whole row opens the record (DataTable puts the link over it).
 */
export function PhoneRow({ name, figure, children }: { name: ReactNode; figure?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3 text-body-sm font-semibold">
          <span className="line-clamp-2 min-w-0 [overflow-wrap:anywhere]">{name}</span>
          {figure ? <span className="shrink-0 tabular-nums">{figure}</span> : null}
        </div>
        <div className="mt-1 text-caption text-ink-muted [overflow-wrap:anywhere]">{children}</div>
      </div>
      <RiArrowRightSLine className="size-4 shrink-0 text-ink-muted" aria-hidden />
    </div>
  )
}
