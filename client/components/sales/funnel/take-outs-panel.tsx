"use client"

/**
 * One person's take-outs above their Funnel: the open ones, the ones done in the
 * week under review, and the box to write a new one. Their daily log used to be
 * here too. It is on Tasks and Logs only now (owner, 2026-12-20).
 */

import { useQuery } from "@tanstack/react-query"

import { getPersonWeek } from "@/lib/api/sales/funnel"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { useSession } from "@/lib/auth/session-context"
import type { SalesTaskSummary } from "@/lib/api/types"
import { Tag } from "@/components/dashboard/tag"
import { PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { TakeOutBox } from "@/components/sales/funnel/take-out-box"
import { onDay } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { Heading } from "@/components/ds/heading"

function TakeOutLines({ title, items, empty }: { title: string; items: SalesTaskSummary[]; empty: string }) {
  return (
    <div>
      <h4 className="mb-1 text-caption font-bold text-ink">
        {title} <span className={cn("font-semibold", TONE.muted)}>{items.length}</span>
      </h4>
      {items.length === 0 ? (
        <p className={cn("text-caption", TONE.muted)}>{empty}</p>
      ) : (
        <ul className="overflow-hidden rounded-md border border-line bg-surface">
          {items.map((task) => (
            <li key={task.id} className="flex flex-wrap items-baseline gap-x-2 border-t border-surface-sunken px-3 py-2 first:border-t-0">
              <span className="min-w-0 flex-1 basis-56 text-caption font-semibold [overflow-wrap:anywhere]">{task.title}</span>
              <span className={cn("text-caption", TONE.muted)}>
                {task.opportunitySerial ? `${task.opportunitySerial} · ` : ""}
                {task.givenByName ? `${task.givenByName}, ${task.givenOn ? onDay(task.givenOn) : ""}` : ""}
                {task.status === "PENDING" ? ` · due ${onDay(task.dueOn)}` : ""}
              </span>
              {task.overdue ? <Tag label="Overdue" tone="red" /> : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function TakeOutsPanel({
  employeeId,
  isAdmin,
}: {
  employeeId: string
  /** Only a Sales Admin writes a take-out. */
  isAdmin: boolean
}) {
  const { accessToken, status } = useSession()
  const query = useQuery({
    queryKey: funnelKeys.week(employeeId),
    queryFn: () => getPersonWeek({ employeeId }, accessToken!),
    enabled: status === "authenticated" && !!accessToken,
  })

  if (query.isError) {
    return (
      <div className="grid gap-2">
        <PanelAlert>{toMessage(query.error)}</PanelAlert>
        <div>
          <Button type="button" onClick={() => query.refetch()} className="h-8 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover">
            Try again
          </Button>
        </div>
      </div>
    )
  }
  if (query.isPending) {
    return (
      <div role="status" aria-busy="true" aria-label="Loading take-outs" className="space-y-3 rounded-md border border-line bg-surface px-4 py-4">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-4 w-40" />
      </div>
    )
  }

  const { employee, weekStart, takeOuts } = query.data
  return (
    <section aria-label={`Take-outs for ${employee.fullName}`} className="grid gap-3 rounded-md border border-line bg-surface px-4 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Heading level="card" as="h2">Take-outs</Heading>
        <span className={cn("text-caption tabular-nums", TONE.muted)}>Week of {onDay(weekStart)}</span>
      </div>
      <TakeOutLines title="Open" items={takeOuts.open} empty="No open take-outs." />
      <TakeOutLines title="Done this week" items={takeOuts.doneThisWeek} empty="None finished this week." />
      {isAdmin ? <TakeOutBox employeeId={employee.id} employeeName={employee.fullName} /> : null}
    </section>
  )
}
