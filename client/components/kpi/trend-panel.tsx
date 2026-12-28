"use client"

import { useQuery } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { MiniStat } from "@/components/dashboard/page-header"
import { PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Heading } from "@/components/ds/heading"
import { ScrollTable } from "@/components/ds/scroll-table"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { getKpiTrend } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { monthLabel, monthMarks, nameList, totalText } from "@/lib/kpi"

const MOST_NAMES = 10

interface Row {
  key: string
  name: string
  cells: Array<{ text: string; sub?: string }>
}

function MonthsTable({ label, first, columns, rows }: { label: string; first: string; columns: string[]; rows: Row[] }) {
  return (
    <ScrollTable label={label} className="rounded-md border border-line bg-surface">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="px-4">{first}</TableHead>
            {columns.map((column) => <TableHead key={column} className="px-4 text-right">{column}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.key}>
              <TableCell className="px-4 font-semibold">{row.name}</TableCell>
              {row.cells.map((cell, i) => (
                <TableCell key={columns[i]} className="px-4 text-right tabular-nums">
                  {cell.text}
                  {cell.sub ? <span className="ml-1 text-caption text-ink-muted">{cell.sub}</span> : null}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </ScrollTable>
  )
}

/** Month by month, for a manager's own people (`team`) or for everybody (`all`, HR only). */
export function TrendPanel({ scope, periodId }: { scope: "team" | "all"; periodId: string }) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: [KPI_KEY, "trend", scope, periodId],
    queryFn: () => getKpiTrend(accessToken!, scope, periodId),
    enabled: !!accessToken,
  })
  const { data } = query

  return (
    <section className="mt-6 space-y-3" aria-label="Progress by month">
      <Heading level="section">Progress by month</Heading>
      {query.isError ? (
        <>
          <PanelAlert>{toMessage(query.error)}</PanelAlert>
          <Button variant="outline" onClick={() => query.refetch()}>Try again</Button>
        </>
      ) : !data ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <MiniStat
              label="People with a started scorecard"
              value={`${data.coverage.people - data.coverage.without.length} of ${data.coverage.people}`}
              sub={
                data.coverage.without.length === 0
                  ? "Everybody has one."
                  : `Not yet: ${nameList(data.coverage.without.map((person) => person.fullName), MOST_NAMES)}`
              }
            />
            <MiniStat
              label="KPIs with no result"
              value={`${data.coverage.kpisWithoutResult} of ${data.coverage.kpis}`}
              sub={data.coverage.kpisWithoutResult === 0 ? "Every KPI has a result." : "Their marks are not in the scores yet."}
            />
            <MiniStat label="Results to check" value={String(data.coverage.waitingCount)} sub="Added by hand, waiting for HR." />
          </div>

          {data.months.length === 0 ? (
            <Text variant="muted">This period has not started yet, so there is no progress to show.</Text>
          ) : data.people.length === 0 ? (
            <Text variant="muted">No scorecard is started in this period, so there is no progress to show.</Text>
          ) : (
            <div data-guide="month-table" className="space-y-3">
              <MonthsTable
                label="Marks of each person by month"
                first="Marks at the end of"
                columns={data.months.map(monthLabel)}
                rows={data.people.map((person) => ({
                  key: person.scorecardId,
                  name: person.employee.fullName,
                  cells: person.marks.map(monthMarks),
                }))}
              />
              {data.metrics.length > 0 ? (
                <MonthsTable
                  label="KPIs counted by the app, by month"
                  first="All these people together"
                  columns={[...data.months.map(monthLabel), "All months"]}
                  rows={data.metrics.map((metric) => ({
                    key: metric.key,
                    name: metric.title,
                    cells: [...metric.months, metric.all].map((total) => ({ text: totalText(metric, total) })),
                  }))}
                />
              ) : null}
              <Text variant="muted" className="max-w-[68ch]">
                Marks add up through the period, so each month includes the months before it. If it says of 60, only 60 marks
                have a result so far. The last month shows the marks now, until it ends.
              </Text>
            </div>
          )}
        </>
      )}
    </section>
  )
}
