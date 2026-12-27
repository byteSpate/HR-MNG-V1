import type { SalesTargetQuarter } from "@/lib/api/types"
import { TONE } from "@/components/dashboard/record-kit"
import { stagger } from "@/components/sales/dashboard/overview-shared"
import { taka } from "@/components/sales/shared/sales-shared"

/**
 * What a quarter's gap says. The server sends target minus won; whether a
 * shortfall is final depends on whether the quarter is over, so an ended
 * quarter is "short by" and a running one still has money "to go".
 */
function resultOf(q: SalesTargetQuarter): { text: string; className: string } {
  if (q.target === null || q.gap === null || q.phase === "upcoming") {
    return { text: "—", className: TONE.muted }
  }
  const gap = Number(q.gap)
  if (gap > 0) {
    return q.phase === "ended"
      ? { text: `Short by ${taka(q.gap)}`, className: TONE.danger }
      : { text: `${taka(q.gap)} to go`, className: "" }
  }
  if (gap < 0) return { text: `Ahead by ${taka(String(-gap))}`, className: "font-semibold" }
  return { text: "On target", className: "font-semibold" }
}

export function QuarterTable({ quarters }: { quarters: SalesTargetQuarter[] }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full min-w-144 border-collapse text-caption">
        <thead>
          <tr className="border-b border-line text-left">
            <th className={`px-4 py-3 font-semibold ${TONE.muted}`}>Quarter</th>
            <th className={`px-4 py-3 font-semibold ${TONE.muted}`}>Target</th>
            <th className={`px-4 py-3 text-right font-semibold ${TONE.muted}`}>Won</th>
            <th className={`px-4 py-3 font-semibold ${TONE.muted}`}>Result</th>
            <th className={`px-4 py-3 text-right font-semibold ${TONE.muted}`}>Opportunities</th>
          </tr>
        </thead>
        <tbody>
          {quarters.map((q, i) => {
            const result = resultOf(q)
            const carried = q.carried !== null && Number(q.carried) > 0 ? q.carried : null
            // A quarter that has not started has won nothing yet — that is not
            // the same fact as a quarter that ended with nothing, so it is a dash.
            const upcoming = q.phase === "upcoming"
            return (
              <tr
                key={q.quarter}
                className="rise-in border-b border-surface-sunken align-top last:border-b-0 motion-reduce:animate-none"
                style={stagger(i)}
              >
                <td className="px-4 py-3 font-semibold">Q{q.quarter}</td>
                {/* A dash, never ৳0. Nobody deciding is a different fact
                    from somebody deciding none. */}
                <td className="px-4 py-3">
                  {q.target === null ? (
                    <span className={TONE.muted}>—</span>
                  ) : (
                    <>
                      <div className="tabular-nums">{taka(q.target)}</div>
                      {carried ? (
                        <div className={`text-caption ${TONE.muted}`}>
                          includes {taka(carried)} carried from Q{q.quarter - 1}
                        </div>
                      ) : q.carryPending ? (
                        <div className={`text-caption ${TONE.muted}`}>
                          plus any shortfall from Q{q.quarter - 1}
                        </div>
                      ) : null}
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {upcoming ? (
                    <span className={TONE.muted}>—</span>
                  ) : (
                    <>
                      <div>{taka(q.valueWon)}</div>
                      {q.unpricedWonCount > 0 ? (
                        <div className={`text-caption ${TONE.muted}`}>
                          {q.unpricedWonCount} with no price yet
                        </div>
                      ) : null}
                    </>
                  )}
                </td>
                <td className={`px-4 py-3 ${result.className}`}>{result.text}</td>
                <td className={`px-4 py-3 text-right tabular-nums ${upcoming ? TONE.muted : ""}`}>
                  {upcoming ? "—" : q.dealsWon}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
