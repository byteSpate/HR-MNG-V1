"use client"

/**
 * What each person did on their deals in one week (owner, 2026-12-31). The
 * Thursday email shows the same report, and its button opens this page.
 */

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useQuery } from "@tanstack/react-query"
import { RiArrowLeftLine, RiArrowRightLine } from "@remixicon/react"

import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, TONE, toMessage } from "@/components/dashboard/record-kit"
import { Heading } from "@/components/ds/heading"
import { taka } from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { getWeeklyFunnelReport } from "@/lib/api/sales/funnel"
import { funnelKeys } from "@/lib/api/sales/funnel-keys"
import { teamText } from "@/lib/api/sales/stages"
import type { ReportDeal, WeeklyFunnelPerson } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { dayText } from "@/lib/day"

/** A long list starts with this many lines. */
const FIRST = 5

const moveWeek = (sunday: string, weeks: number) => {
  const day = new Date(`${sunday}T00:00:00.000Z`)
  day.setUTCDate(day.getUTCDate() + weeks * 7)
  return day.toISOString().slice(0, 10)
}

/** The Sunday of the office's week now. Saturday opens the next one. */
export function thisWeek(now: Date): string {
  const today = new Date(`${now.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" })}T00:00:00.000Z`)
  const day = today.getUTCDay()
  today.setUTCDate(today.getUTCDate() + (day === 6 ? 1 : -day))
  return today.toISOString().slice(0, 10)
}

const price = (amount: string | null) => (amount === null ? "no price" : taka(amount))

function DealLink({ deal, extra }: { deal: ReportDeal; extra?: string }) {
  return (
    <>
      <Link href={`/sales/opportunities/${deal.opportunityId}`} className="font-medium text-ink-body underline-offset-2 hover:underline">
        {deal.name}
      </Link>
      <span className={TONE.muted}> · {[deal.accountName, extra].filter(Boolean).join(" · ")}</span>
    </>
  )
}

function Group({ title, lines }: { title: string; lines: ReactNode[] }) {
  const [isOpen, setIsOpen] = useState(false)
  if (lines.length === 0) return null
  return (
    <div className="min-w-0">
      <div className={`text-caption font-semibold ${TONE.muted}`}>
        {title} <span className="tabular-nums">({lines.length})</span>
      </div>
      <ul className="mt-1 space-y-1 text-body-sm [overflow-wrap:anywhere]">
        {(isOpen ? lines : lines.slice(0, FIRST)).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      {lines.length > FIRST ? (
        <Button type="button" variant="link" onClick={() => setIsOpen(!isOpen)} className="h-auto p-0 text-caption font-bold text-ink-muted pointer-coarse:py-3">
          {isOpen ? "Show fewer" : `Show all ${lines.length}`}
        </Button>
      ) : null}
    </div>
  )
}

function PersonCard({ person }: { person: WeeklyFunnelPerson }) {
  const groups: [string, ReactNode[]][] = [
    ["Won", person.won.map((d) => <DealLink key={d.opportunityId} deal={d} extra={price(d.amount)} />)],
    ["Opportunities added", person.added.map((d) => <DealLink key={d.opportunityId} deal={d} />)],
    ["Stage updates", person.stages.map((d) => <DealLink key={d.opportunityId + d.stage} deal={d} extra={`${d.stage}, ${dayText(d.reachedOn)}`} />)],
    ["Quotes", person.quotes.map((d) => <DealLink key={d.opportunityId + d.amount} deal={d} extra={taka(d.amount)} />)],
    ["Lost or cancelled", person.lost.map((d) => <DealLink key={d.opportunityId} deal={d} extra={d.reason ?? undefined} />)],
    ["Meetings", person.meetings.map((m) => <span key={m.id}>{m.title}<span className={TONE.muted}> · {m.accountName}</span></span>)],
    ["Tasks done", person.tasks.map((t) => <span key={t.id}>{t.title}{t.accountName ? <span className={TONE.muted}> · {t.accountName}</span> : null}</span>)],
  ]
  const isQuiet = groups.every(([, lines]) => lines.length === 0)

  return (
    <section className="rounded-md border border-line bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <Heading level="section">{person.employeeName}</Heading>
          <span className={`text-caption ${TONE.muted}`}>{teamText(person.salesTeam)}</span>
        </div>
        <Link href={`/sales/funnel?person=${person.employeeId}`} className="text-body-sm text-ink-body underline-offset-2 hover:underline pointer-coarse:py-3">
          In the funnel now: {person.funnelCount}
          {person.funnelValue === null ? "" : `, ${taka(person.funnelValue)}`}
        </Link>
      </div>
      {isQuiet ? (
        <p className={`mt-2 text-body-sm ${TONE.muted}`}>Nothing saved this week.</p>
      ) : (
        <div className="mt-3 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {groups.map(([title, lines]) => (
            <Group key={title} title={title} lines={lines} />
          ))}
        </div>
      )}
    </section>
  )
}

export function WeeklyReportPage() {
  const { accessToken } = useSession()
  const router = useRouter()
  const pathname = usePathname()
  const [current] = useState(() => thisWeek(new Date()))
  const week = useSearchParams().get("week") ?? current
  const query = useQuery({
    queryKey: funnelKeys.weeklyReport(week),
    queryFn: () => getWeeklyFunnelReport(accessToken!, week),
    enabled: !!accessToken,
  })
  const goTo = (next: string) => router.push(next === current ? pathname : `${pathname}?week=${next}`, { scroll: false })

  return (
    <div className="space-y-4">
      <PageHeader
        kicker="Sales Hub"
        title="Weekly funnel report"
        sub="What each person did from Sunday to Thursday. Admins get this by email every Thursday evening."
        aside={
          <Button variant="outline" nativeButton={false} render={<Link href="/sales/funnel" />}>
            Back to the funnel
          </Button>
        }
      />
      {query.isError ? (
        <div className="space-y-2">
          <PanelAlert>{toMessage(query.error)}</PanelAlert>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void query.refetch()}>Try again</Button>
            {week === current ? null : <Button variant="outline" onClick={() => goTo(current)}>Open this week</Button>}
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => goTo(moveWeek(week, -1))}>
              <RiArrowLeftLine className="size-4" aria-hidden />
              Week before
            </Button>
            <span className="px-1 text-body font-medium tabular-nums">
              {query.data ? `${dayText(query.data.weekStart)} to ${dayText(query.data.weekEnd)}` : "Loading…"}
            </span>
            {week < current ? (
              <Button variant="outline" onClick={() => goTo(moveWeek(week, 1))}>
                Week after
                <RiArrowRightLine className="size-4" aria-hidden />
              </Button>
            ) : null}
          </div>
          {query.isPending ? (
            <Skeleton className="h-64 w-full bg-line" />
          ) : query.data.people.length === 0 ? (
            <p className="rounded-md border border-line bg-surface p-6 text-center text-body">Nobody is in the Sales Hub yet.</p>
          ) : (
            query.data.people.map((person) => <PersonCard key={person.employeeId} person={person} />)
          )}
          <p className={`text-caption ${TONE.muted}`}>
            Won, Lost and Cancelled deals count on their closing date. Other work counts on the day it was saved. Friday and Saturday
            are in the week after.
          </p>
        </>
      )}
    </div>
  )
}
