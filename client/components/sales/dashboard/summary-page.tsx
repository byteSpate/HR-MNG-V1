"use client"

import { PageHeader } from "@/components/dashboard/page-header"
import { StatCard } from "@/components/dashboard/stat-card"
import type { Stat } from "@/components/dashboard/types"
import { Heading } from "@/components/ds/heading"
import { PartState, PersonPicker, stagger, useOverviewPart, useOverviewScope } from "@/components/sales/dashboard/overview-shared"
import { Skeleton } from "@/components/ui/skeleton"
import type { DashboardStat } from "@/lib/api/types"

/**
 * The server's `trend` is the client's `bars`. Absent stays absent: no sales
 * stat has stored history, and a row of zeros would be indistinguishable from
 * a real series.
 */
const toStat = (s: DashboardStat): Stat => ({
  label: s.label,
  value: s.value,
  sub: s.sub,
  tag: s.tag,
  tone: s.tone,
  bars: s.trend,
  hotBar: s.hotBar,
  href: s.href,
  failed: s.failed,
  icon: s.icon,
})

/**
 * Consecutive stats that share a `group` become one labelled row. The server
 * decides the grouping and its order; the page only draws it.
 */
function groupStats(stats: DashboardStat[]): { title: string | null; stats: DashboardStat[] }[] {
  const groups: { title: string | null; stats: DashboardStat[] }[] = []
  for (const stat of stats) {
    const title = stat.group ?? null
    const last = groups.at(-1)
    if (last && last.title === title) last.stats.push(stat)
    else groups.push({ title, stats: [stat] })
  }
  return groups
}

/** The first Overview page: the main numbers, and nothing else. */
export function SummaryPage() {
  const { canTeam } = useOverviewScope()
  const query = useOverviewPart("numbers")
  const { data } = query
  return (
    <>
      <PageHeader
        kicker={data ? `Sales · Q${data.quarter} ${data.calendarYear}` : "Sales"}
        title="Techno Sales Hub"
        sub={canTeam ? "The main numbers for the team, or for one person." : "Your main numbers for this quarter and this year."}
        aside={<PersonPicker />}
      />
      <PartState
        query={query}
        loading={
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 12 }, (_, i) => <Skeleton key={i} className="h-24 w-full" />)}
          </div>
        }
      >
        {({ stats }) => (
          <div className="space-y-6">
            {groupStats(stats).map((group, g) => (
              <section key={group.title ?? g}>
                {group.title ? <Heading level="section" className="mb-3">{group.title}</Heading> : null}
                {/* auto-fit at xl, so a group of three fills its row and a
                    group of five does not leave one tile alone on the next. */}
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]">
                  {group.stats.map((stat, i) => (
                    <div key={stat.label} className="rise-in motion-reduce:animate-none" style={stagger(i)}>
                      <StatCard stat={toStat(stat)} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </PartState>
    </>
  )
}
