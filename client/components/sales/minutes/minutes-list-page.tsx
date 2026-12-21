"use client"

/**
 * `/sales/meetings/minutes`: the Meeting Minutes page (revision §25.28).
 *
 * At the top, the meetings still waiting for their minutes (§25.29): the same
 * rule as the overview's row and the menu badge. Below, every minutes document
 * the viewer may read, with Mine only and a status filter.
 */

import { useMemo, useState } from "react"
import Link from "next/link"
import { useQuery } from "@tanstack/react-query"
import { RiErrorWarningLine, RiFilterOffLine, RiRefreshLine } from "@remixicon/react"

import { listMeetingsWaitingForMinutes, listMinutes } from "@/lib/api/sales/minutes"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import type { SalesMeetingSummary, SalesMinutesStatus } from "@/lib/api/types"
import type { TableCell } from "@/components/dashboard/types"
import { PageHeader } from "@/components/dashboard/page-header"
import { PanelAlert, PanelTable, TONE, toMessage } from "@/components/dashboard/record-kit"
import { useStartMinutes } from "@/components/sales/meetings/meeting-dialogs"
import { SearchBox, useSearch } from "@/components/sales/shared/search-box"
import {
  MINUTES_ICON,
  MINUTES_STATUS_LABEL,
  MINUTES_STATUS_TONE,
  MEETING_MODE_LABEL,
  meetingWhen,
  shortDay,
} from "@/components/sales/shared/sales-shared"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Skeleton } from "@/components/ui/skeleton"
import { Heading } from "@/components/ds/heading"
import { salesRoleFlags } from "@/lib/sales-role"

const STATUSES = Object.keys(MINUTES_STATUS_LABEL) as SalesMinutesStatus[]
/** A select's "any", since an empty value reads as nothing chosen at all. */
const ANY = "any"
/** The server's window for "waiting", said in the copy. */
const WAITING_DAYS = 7

const TOGGLE_ON = "h-9 rounded-md bg-action px-3 text-caption font-bold text-on-dark hover:bg-action-hover"
const TOGGLE_OFF =
  "h-9 rounded-md border border-line bg-surface px-3 text-caption font-bold text-ink hover:bg-surface-subtle"

/** "13 Sep 2026", in the viewer's calendar. */
const dayWithYear = (iso: string) => `${shortDay(iso)} ${new Date(iso).getFullYear()}`

export function MinutesListPage({ initialMine }: { initialMine: boolean | null }) {
  const { accessToken, user, status: sessionStatus } = useSession()
  const isAuthed = sessionStatus === "authenticated" && !!accessToken
  const isSalesAdmin = salesRoleFlags(user).isLead

  // A Sales User starts on their own; a Sales Admin on everybody's.
  const [mineChoice, setMine] = useState<boolean | null>(initialMine)
  const mine = mineChoice ?? !isSalesAdmin
  const [status, setStatus] = useState<SalesMinutesStatus | "">("")
  const startMinutes = useStartMinutes()
  const search = useSearch()

  const waiting = useQuery({
    queryKey: salesKeys.minutesWaiting(mine),
    queryFn: () => listMeetingsWaitingForMinutes(accessToken!, mine),
    enabled: isAuthed,
  })
  const filters = useMemo(
    () => ({ ...(mine ? { mine: true } : {}), ...(status ? { status } : {}), ...(search.q ? { q: search.q } : {}) }),
    [mine, status, search.q]
  )
  const list = useQuery({
    queryKey: salesKeys.minutesList(filters),
    queryFn: () => listMinutes(accessToken!, filters),
    enabled: isAuthed,
    // Keeps the rows, and the search box, on screen while a new search loads.
    placeholderData: (previous) => previous,
  })

  const isLoading = sessionStatus === "loading" || list.isPending
  const isFiltered = Boolean(status || search.q)

  const rows: TableCell[][] = (list.data?.items ?? []).map((item) => [
    { node: <span className="tabular-nums">{dayWithYear(item.scheduledAt)}</span> },
    { node: <span className="block truncate font-semibold">{item.meetingTitle}</span> },
    {
      node: (
        // Above the whole-row link, so it still opens the account.
        <Link href={`/sales/accounts/${item.salesAccountId}`} className="relative z-10 block truncate hover:underline pointer-coarse:py-3">
          {item.salesAccountName}
        </Link>
      ),
    },
    {
      node:
        item.preparedBy.length > 0 ? (
          <span className="block truncate">{item.preparedBy.join(", ")}</span>
        ) : (
          <span className={TONE.muted}>Nobody yet</span>
        ),
    },
    {
      tag:
        item.status === "SENT" && item.lastSentAt
          ? `Sent ${shortDay(item.lastSentAt)}`
          : MINUTES_STATUS_LABEL[item.status],
      tone: MINUTES_STATUS_TONE[item.status],
    },
  ])

  return (
    <>
      <PageHeader
        kicker="Sales"
        title="Meeting Minutes"
        sub="The written record of each meeting, which you send the customer. Minutes are written once a meeting is marked completed."
      />

      {startMinutes.error ? (
        <div className="mb-3">
          <PanelAlert onDismiss={() => startMinutes.reset()}>{toMessage(startMinutes.error)}</PanelAlert>
        </div>
      ) : null}

      <WaitingForMinutes
        items={waiting.data?.items}
        isLoading={sessionStatus === "loading" || waiting.isPending}
        isError={waiting.isError}
        onRetry={() => waiting.refetch()}
        mine={mine}
        pendingId={startMinutes.isPending ? startMinutes.variables : undefined}
        onWrite={(meeting) => startMinutes.mutate(meeting.id)}
      />

      <Heading level="section" className="mt-5 mb-2.5">All minutes</Heading>

      {/* Hidden while loading: a filter beside a skeleton reads as an answer
          about a list nobody has counted yet. */}
      {!isLoading && !list.isError ? (
        <section className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface p-3 sm:p-4">
          <SearchBox value={search.typed} onChange={search.setTyped} label="Search minutes" placeholder="Meeting title or account" />
          <Button type="button" aria-pressed={mine} onClick={() => setMine(!mine)} className={mine ? TOGGLE_ON : TOGGLE_OFF}>
            Mine only
          </Button>
          <Select value={status || ANY} onValueChange={(v) => setStatus(!v || v === ANY ? "" : (v as SalesMinutesStatus))}>
            <SelectTrigger aria-label="Status" className="h-9 w-52">
              <SelectValue>
                {(v: string | null) => (!v || v === ANY ? "Any status" : MINUTES_STATUS_LABEL[v as SalesMinutesStatus])}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>Any status</SelectItem>
              {STATUSES.map((s) => (
                <SelectItem key={s} value={s}>
                  {MINUTES_STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className={`text-caption ${TONE.muted}`}>
            {mine ? "Minutes you started or are named on" : "Minutes on every account you can read"}
          </span>
        </section>
      ) : null}

      <PanelTable
        cols="110px minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr) 150px"
        headers={["Meeting date", "Meeting", "Account", "Prepared by", "Status"]}
        rows={rows}
        // A click anywhere on a row opens the minutes (owner, 2026-10-18).
        rowHrefs={(list.data?.items ?? []).map((item) => `/sales/meetings/minutes/${item.id}`)}
        isLoading={isLoading}
        isError={list.isError}
        onRetry={() => list.refetch()}
        emptyTitle={isFiltered ? "No minutes match" : mine ? "No minutes of yours yet" : "No minutes yet"}
        emptyBody={
          isFiltered
            ? "Nothing matches the search and the status. Clear them to see the rest."
            : "Minutes appear here once somebody starts them from a completed meeting."
        }
        emptyAction={isFiltered ? "Clear the search and status" : undefined}
        emptyActionIcon={<RiFilterOffLine className="size-4" aria-hidden />}
        onEmptyAction={() => {
          setStatus("")
          search.clear()
        }}
      />
    </>
  )
}

/** The top of the page: completed meetings from the last 7 days with no minutes (§25.29). */
function WaitingForMinutes({
  items,
  isLoading,
  isError,
  onRetry,
  mine,
  pendingId,
  onWrite,
}: {
  items: SalesMeetingSummary[] | undefined
  isLoading: boolean
  isError: boolean
  onRetry: () => void
  mine: boolean
  pendingId: string | undefined
  onWrite: (meeting: SalesMeetingSummary) => void
}) {
  return (
    <section className="rounded-md border border-line bg-surface px-4 py-4 sm:px-5.5 sm:py-5">
      <Heading level="section">
        Waiting for minutes
        {items && items.length > 0 ? <span className={`font-semibold ${TONE.muted}`}> · {items.length}</span> : null}
      </Heading>
      <p className={`mt-0.5 text-caption ${TONE.muted}`}>
        Meetings completed in the last {WAITING_DAYS} days that nobody has started minutes for
        {mine ? ", where you were there for us." : "."}
      </p>

      {isLoading ? (
        <div className="mt-3 space-y-3">
          <Skeleton className="h-3.5 w-3/4" />
          <Skeleton className="h-3.5 w-1/2" />
        </div>
      ) : isError ? (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          <span className="flex items-center gap-1.5 text-caption font-semibold text-danger">
            <RiErrorWarningLine className="size-4" aria-hidden />
            This list could not be loaded.
          </span>
          <Button
            onClick={onRetry}
            className="h-auto rounded-md bg-action px-3 py-1.5 text-caption font-bold text-on-dark hover:bg-action-hover"
          >
            <RiRefreshLine className="size-3.5" aria-hidden />
            Retry
          </Button>
        </div>
      ) : !items || items.length === 0 ? (
        <p className="mt-3 text-caption leading-relaxed text-ink-soft">
          Nothing waiting. Every meeting {mine ? "you attended" : "held"} in the last {WAITING_DAYS} days has its
          minutes started.
        </p>
      ) : (
        <ul className="mt-2">
          {items.map((meeting, i) => (
            <li
              key={meeting.id}
              className="rise-in flex flex-wrap items-center justify-between gap-2 border-b border-surface-sunken py-3 last:border-b-0 motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(i, 6) * 40}ms` }}
            >
              <div className="flex min-w-0 items-start gap-2">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-hover text-ink-body">
                  <MINUTES_ICON className="size-3" aria-hidden />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-body-sm font-semibold text-ink-body">{meeting.title}</div>
                  <div className="mt-0.5 text-caption text-ink-muted">
                    {[meetingWhen(meeting.scheduledAt), MEETING_MODE_LABEL[meeting.mode]].join(" · ")}
                    {" · "}
                    <Link href={`/sales/accounts/${meeting.salesAccountId}`} className="font-semibold hover:underline pointer-coarse:inline-block pointer-coarse:py-3">
                      {meeting.salesAccountName}
                    </Link>
                  </div>
                </div>
              </div>
              {meeting.canManage ? (
                <Button
                  onClick={() => onWrite(meeting)}
                  disabled={pendingId !== undefined}
                  className="h-auto rounded-md bg-action px-2.5 py-1.5 text-caption font-bold text-on-dark hover:bg-action-hover"
                >
                  {pendingId === meeting.id ? "Opening…" : "Write the minutes"}
                </Button>
              ) : (
                <span className={`text-caption ${TONE.muted}`}>Written by the people who work this account</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
