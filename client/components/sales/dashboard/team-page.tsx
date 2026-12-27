"use client"

import { useRouter } from "next/navigation"
import { useQuery } from "@tanstack/react-query"

import { PageHeader } from "@/components/dashboard/page-header"
import { TONE } from "@/components/dashboard/record-kit"
import { useOverviewPerson } from "@/components/sales/dashboard/overview-person"
import { PartState, stagger, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { taka } from "@/components/sales/shared/sales-shared"
import { getSalesDashboardPart } from "@/lib/api/sales/dashboard"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesTeamRow } from "@/lib/api/types"

function TeamTable({ team, onReview }: { team: SalesTeamRow[]; onReview: (employeeId: string) => void }) {
  return (
    <div className="overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full min-w-136 border-collapse text-caption">
        <thead>
          <tr className="border-b border-line text-left">
            <th className={`px-4 py-3 font-semibold ${TONE.muted}`}>Person</th>
            <th className={`px-4 py-3 font-semibold ${TONE.muted}`}>Target</th>
            <th className={`px-4 py-3 text-right font-semibold ${TONE.muted}`}>Won</th>
            <th className={`px-4 py-3 text-right font-semibold ${TONE.muted}`}>Opportunities</th>
            <th className={`px-4 py-3 text-right font-semibold ${TONE.muted}`}>Ongoing</th>
            <th className="px-4 py-3" aria-label="Review" />
          </tr>
        </thead>
        <tbody>
          {team.map((row, i) => (
            <tr
              key={row.employeeId}
              className="rise-in border-b border-surface-sunken last:border-b-0 motion-reduce:animate-none"
              style={stagger(i)}
            >
              {/* Every row names the person it is about. */}
              <td className="px-4 py-3 font-semibold">{row.employeeName}</td>
              <td className={`px-4 py-3 tabular-nums ${row.target === null ? TONE.muted : ""}`}>
                {row.target === null ? "Not set" : taka(row.target)}
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{taka(row.valueWon)}</td>
              <td className="px-4 py-3 text-right tabular-nums">{row.dealsWon}</td>
              <td className="px-4 py-3 text-right tabular-nums">{row.ongoing}</td>
              <td className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => onReview(row.employeeId)}
                  className="rounded-md px-2 py-1 pointer-coarse:min-h-11 pointer-coarse:px-3 text-caption font-semibold text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink-body focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
                >
                  Review
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function TeamPage() {
  const { accessToken, isReady } = useOverviewScope()
  const { choose } = useOverviewPerson()
  const router = useRouter()
  // Always everybody, whoever the picker on the other pages shows.
  const query = useQuery({
    queryKey: salesKeys.dashboard("team", "all"),
    queryFn: () => getSalesDashboardPart(accessToken!, "team", "all"),
    enabled: isReady,
  })
  return (
    <>
      <PageHeader
        kicker={query.data ? `Sales · Q${query.data.quarter} ${query.data.calendarYear}` : "Sales"}
        title="Team"
        sub="Each person's quarter. The target includes what they missed in the quarter before."
      />
      <PartState query={query}>
        {({ team }) =>
          team.length === 0 ? (
            <p className={`rounded-md border border-line bg-surface px-4 py-4 text-caption ${TONE.muted}`}>
              Nobody has access to the Sales Hub yet.
            </p>
          ) : (
            <TeamTable team={team} onReview={(id) => { choose(id); router.push("/sales") }} />
          )
        }
      </PartState>
    </>
  )
}
