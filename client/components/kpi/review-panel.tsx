"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { CheckMonthDialog, FinalScoreDialog, ReopenDialog, ReviewDialog } from "@/components/kpi/review-dialogs"
import { PanelAlert, PanelTable, toMessage } from "@/components/dashboard/record-kit"
import type { TableCell } from "@/components/dashboard/types"
import { Heading } from "@/components/ds/heading"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { listKpiReviews, type KpiReview, type KpiReviewMonth, type KpiScorecardResult } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { dayLabel, finalStep, monthLabel, monthStatus, plainNumber } from "@/lib/kpi"
import { toDateString } from "@/lib/utils"

type Open =
  | { kind: "check"; month: string }
  | { kind: "see"; id: string }
  | { kind: "final" }
  | { kind: "reopen" }

const answerText = (review: KpiReview | null) =>
  !review ? "" : review.agreed === null ? "No answer yet" : review.agreed ? "Agrees" : "Does not agree"

const isOld = (review: KpiReview, history: readonly KpiReview[]) =>
  !!review.reopenedAt || history.some((r) => r.kind === review.kind && r.month === review.month && r.version > review.version)

/** The monthly checks and the final score of one scorecard. Buttons follow what the server allows. */
export function ReviewPanel({ card }: { card: KpiScorecardResult }) {
  const { accessToken } = useSession()
  const [open, setOpen] = useState<Open | null>(null)
  const query = useQuery({
    queryKey: [KPI_KEY, "reviews", card.id],
    queryFn: () => listKpiReviews(accessToken!, card.id),
    enabled: !!accessToken && card.status === "ACTIVE",
  })
  if (card.status !== "ACTIVE") return null
  if (query.isError) {
    return (
      <div className="space-y-3">
        <PanelAlert>{toMessage(query.error)}</PanelAlert>
        <Button variant="outline" onClick={() => query.refetch()}>Try again</Button>
      </div>
    )
  }
  if (!query.data) return <Skeleton className="h-48 w-full" />

  const { months, final, history, canReview, canReopen, canReply } = query.data
  const today = toDateString(new Date())
  const close = () => setOpen(null)
  const step = finalStep(query.data, card.period)
  const old = history.filter((review) => isOld(review, history))
  const shown = open?.kind === "see" ? history.find((review) => review.id === open.id) : undefined
  const checking = open?.kind === "check" ? months.find((month) => month.month === open.month) : undefined

  const rowFor = (month: KpiReviewMonth): TableCell[] => {
    const { label, tone } = monthStatus(month, today)
    const name = monthLabel(month.month)
    return [
      { text: name, weight: 600 },
      { tag: label, tone },
      month.latest
        ? { text: `${plainNumber(month.latest.score)} marks`, sub: `of ${plainNumber(month.latest.measuredMarks)}`, weight: 700 }
        : { text: "Not yet" },
      { text: answerText(month.latest) },
      {
        node: (
          <div className="flex flex-wrap justify-end gap-2">
            {month.latest ? (
              <Button data-guide={canReply && month.latest.agreed === null ? "open-check" : undefined} variant="outline" size="sm" aria-label={`See ${name}`} onClick={() => setOpen({ kind: "see", id: month.latest!.id })}>See</Button>
            ) : null}
            {canReview && month.isFinished ? (
              <Button variant="outline" size="sm" aria-label={`${month.latest ? "Check again" : "Check"} ${name}`} onClick={() => setOpen({ kind: "check", month: month.month })}>
                {month.latest ? "Check again" : "Check"}
              </Button>
            ) : null}
          </div>
        ),
      },
    ]
  }

  return (
    <section className="space-y-4 pt-4">
      <div>
        <Heading level="section">Monthly checks</Heading>
        <Text variant="muted">HR checks each month by the 5th of the next month. The marks are the total from the start of the period.</Text>
      </div>
      <PanelTable
        cols="1.2fr 1.3fr 0.9fr 1fr 1.4fr"
        headers={["Month", "Status", "Marks", "Answer", ""]}
        rows={months.map(rowFor)}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
        emptyTitle="No months"
        emptyBody="This period has no months."
      />

      <div className="space-y-3 rounded-md border border-line bg-surface p-5">
        <Heading level="section">Final score</Heading>
        {final.saved ? (
          <Text variant="small">
            {plainNumber(final.saved.score)} of 100 marks: {final.saved.rating}. Saved by {final.saved.reviewerName} on{" "}
            {dayLabel(toDateString(new Date(final.saved.createdAt)))}. {answerText(final.saved)}.
          </Text>
        ) : (
          <Text variant="small">{canReview ? (step ?? "Every month is checked. You can save the final score now.") : "HR has not saved the final score yet."}</Text>
        )}
        <div className="flex flex-wrap gap-2">
          {final.saved ? (
            <Button data-guide={canReply && final.saved.agreed === null ? "open-check" : undefined} variant="outline" onClick={() => setOpen({ kind: "see", id: final.saved!.id })}>
              {canReply && final.saved.agreed === null ? "Read and answer" : "See the final score"}
            </Button>
          ) : null}
          {canReview && !step ? <Button className={FILL.action} onClick={() => setOpen({ kind: "final" })}>Save the final score</Button> : null}
          {canReopen ? <Button data-guide="open-again" variant="outline" onClick={() => setOpen({ kind: "reopen" })}>Open again</Button> : null}
        </div>
      </div>

      {old.length > 0 ? (
        <div className="space-y-2">
          <Heading level="section">Older versions</Heading>
          <ul className="space-y-1">
            {old.map((review) => (
              <li key={review.id}>
                <Button variant="ghost" size="sm" onClick={() => setOpen({ kind: "see", id: review.id })}>
                  {review.kind === "FINAL" ? "Final score" : monthLabel(review.month)}, version {review.version}: {plainNumber(review.score)} marks
                </Button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {checking ? <CheckMonthDialog scorecardId={card.id} month={checking} onClose={close} /> : null}
      {open?.kind === "final" ? <FinalScoreDialog scorecardId={card.id} final={final} onClose={close} /> : null}
      {open?.kind === "reopen" ? <ReopenDialog scorecardId={card.id} onClose={close} /> : null}
      {shown ? <ReviewDialog review={shown} canReply={canReply && !isOld(shown, history)} onClose={close} /> : null}
    </section>
  )
}
