import type { SalesTargetQuarter } from "@/lib/api/types"
import { stagger } from "@/components/sales/dashboard/overview-shared"
import { lakh } from "@/lib/sales-overview"

/** Every taka, because this is the table people check a chart against. */
const exact = (amount: string | number) => lakh(amount, 5)

/**
 * What a quarter's gap says. The server sends target minus won; whether a
 * shortfall is final depends on whether the quarter is over, so an ended
 * quarter is "short by" and a running one still has money "to go".
 */
function resultOf(q: SalesTargetQuarter): { text: string; className: string } {
  if (q.target === null || q.gap === null || q.phase === "upcoming") return { text: "—", className: "text-ink-muted" }
  const gap = Number(q.gap)
  if (gap > 0) {
    return q.phase === "ended"
      ? { text: `Short by ${exact(gap)}`, className: "font-semibold text-danger" }
      : { text: `${exact(gap)} to go`, className: "font-semibold text-warning" }
  }
  return { text: gap < 0 ? `Ahead by ${exact(-gap)}` : "On target", className: "font-semibold text-success" }
}

/** One quarter in words. A dash is "nobody decided" or "not started", never ৳0. */
function rowOf(q: SalesTargetQuarter) {
  const isUpcoming = q.phase === "upcoming"
  return {
    plan: q.share === null ? "—" : exact(q.share),
    carried:
      q.share === null ? "—" : q.carried === null ? (q.carryPending ? "Not known yet" : "None") : Number(q.carried) > 0 ? exact(q.carried) : "None",
    target: q.target === null ? "—" : exact(q.target),
    won: isUpcoming ? "—" : exact(q.valueWon),
    // Named, not added as ৳0.
    unpriced: !isUpcoming && q.unpricedWonCount > 0 ? `${q.unpricedWonCount} with no price yet` : null,
    dealsWon: isUpcoming ? "—" : String(q.dealsWon),
    result: resultOf(q),
  }
}

/**
 * Follows the width of its own box, not the screen: blocks on a phone, a table
 * where there is room. The target dialog uses it too.
 */
export function QuarterTable({ quarters }: { quarters: SalesTargetQuarter[] }) {
  const head = "px-4 py-3 text-right font-semibold first:text-left"
  const cell = "px-4 py-3 text-right tabular-nums first:text-left"
  return (
    <div className="@container rounded-md border border-line bg-surface">
      <ul className="divide-y divide-line @2xl:hidden">
        {quarters.map((q) => {
          const row = rowOf(q)
          return (
            <li key={q.quarter} className="space-y-2 px-4 py-4">
              <div className="flex justify-between gap-3 text-body">
                <span className="font-bold">Q{q.quarter}</span>
                <span className={row.result.className}>{row.result.text}</span>
              </div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 text-body-sm">
                {([
                  ["Plan", row.plan], ["Missed before, added", row.carried], ["Target", row.target],
                  ["Won", row.won], ["Opportunities won", row.dealsWon],
                ] as const).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-ink-muted">{label}</dt>
                    <dd className="text-right font-medium tabular-nums">{value}</dd>
                  </div>
                ))}
              </dl>
              {row.unpriced ? <p className="text-caption text-ink-muted">Won: {row.unpriced}</p> : null}
            </li>
          )
        })}
      </ul>
      <table className="hidden w-full border-collapse text-body-sm @2xl:table">
        <thead>
          <tr className="border-b border-line text-caption text-ink-muted">
            <th scope="col" className={head}>Quarter</th>
            <th scope="col" className={head}>Plan</th>
            <th scope="col" className={head}>Missed before, added</th>
            <th scope="col" className={head}>Target</th>
            <th scope="col" className={head}>Won</th>
            <th scope="col" className={head}>Opportunities won</th>
            <th scope="col" className={head}>Result</th>
          </tr>
        </thead>
        <tbody>
          {quarters.map((q, i) => {
            const row = rowOf(q)
            return (
              <tr key={q.quarter} className="rise-in border-b border-line align-top last:border-b-0 motion-reduce:animate-none" style={stagger(i)}>
                <th scope="row" className={`${cell} font-semibold`}>Q{q.quarter}</th>
                <td className={cell}>{row.plan}</td>
                <td className={cell}>{row.carried}</td>
                <td className={cell}>{row.target}</td>
                <td className={cell}>
                  {row.won}
                  {row.unpriced ? <span className="block text-caption text-ink-muted">{row.unpriced}</span> : null}
                </td>
                <td className={cell}>{row.dealsWon}</td>
                <td className={`${cell} ${row.result.className}`}>{row.result.text}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
