import type { ReactNode } from "react"

export interface ProfileRow {
  label: string
  value: string | null
  /** Shown under the value in small muted text, e.g. "visible to colleagues". */
  hint?: string
  /**
   * A control for this row alone, beside the value.
   *
   * For the rows a card's own Edit button deliberately does not cover — a
   * shift assignment changes how attendance is judged, so it keeps its own
   * confirmation. Putting the control on the row is what stops that reading
   * as "this cannot be changed": the alternative was a button elsewhere on the
   * page that nobody found.
   */
  action?: ReactNode
}

/**
 * A titled card of label/value rows.
 *
 * Takes data, never a role. That is what lets the details page in the
 * employee-details spec render exactly the same card for a viewer at a
 * different tier without either page learning a visibility rule.
 */
export function ProfileCard({
  title,
  rows,
  lockedHint,
  action,
}: {
  title: string
  rows: ProfileRow[]
  /** e.g. "Employment details are maintained by HR". */
  lockedHint?: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col rounded-md border border-line bg-surface px-5 py-5">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div data-panel-title className="text-lead font-bold">{title}</div>
        {action}
      </div>
      <dl className="space-y-4">
        {rows.map((row) => (
          <div key={row.label} className="grid grid-cols-[minmax(0,140px)_1fr] gap-3">
            <dt className="text-caption font-semibold text-ink-muted">{row.label}</dt>
            <dd className="min-w-0">
              {/* An em dash, not an empty cell. A blank space reads as a
                  rendering bug; a dash reads as "not recorded". */}
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="text-body-sm break-words">{row.value ?? "—"}</span>
                {row.action}
              </div>
              {row.hint ? (
                <div className="mt-0.5 text-caption text-ink-muted">{row.hint}</div>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {lockedHint ? (
        <p className="mt-4 border-t border-surface-sunken pt-3 text-caption text-ink-muted">
          {lockedHint}
        </p>
      ) : null}
    </div>
  )
}

/** `YYYY-MM-DD` → `6 Jan 2025`. Null passes through so callers stay simple. */
export function formatDateValue(iso: string | null): string | null {
  if (iso === null) return null
  const [year, month, day] = iso.split("-").map(Number)
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  })
}
