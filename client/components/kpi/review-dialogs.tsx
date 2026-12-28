"use client"

import { useState } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { KPI_KEY } from "@/components/kpi/kpi-shared"
import { DialogActions, Field, FormError, PanelAlert, PanelNotice, toMessage } from "@/components/dashboard/record-kit"
import { useGuide } from "@/components/guide/guide-provider"
import { AppDialog } from "@/components/ds/app-dialog"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import {
  checkKpiMonth,
  getKpiReview,
  reopenFinalScore,
  replyToKpiReview,
  saveFinalScore,
  type KpiReview,
  type KpiReviewMonth,
  type KpiReviews,
} from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { dateResultText, dayLabel, monthLabel, plainNumber, resultText, targetText } from "@/lib/kpi"
import { toDateString } from "@/lib/utils"

/** Saves one change, refreshes every KPI number on the page, then closes the window. */
function useSave(run: (token: string) => Promise<unknown>, onClose: () => void) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => run(accessToken!),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [KPI_KEY] })
      onClose()
    },
    // An old page is the usual reason for a refusal, so show the new numbers behind the message.
    onError: () => queryClient.invalidateQueries({ queryKey: [KPI_KEY] }),
  })
}

function ScoreLine({ earned, measured, isFinal = false }: { earned: string; measured: string; isFinal?: boolean }) {
  return (
    <div className="rounded-md border border-line bg-surface-subtle px-4 py-3">
      <p className="text-title font-bold tabular-nums">{plainNumber(earned)} marks</p>
      <Text variant="muted">out of {plainNumber(measured)} marks{isFinal ? "" : " that have a result"}</Text>
    </div>
  )
}

export function CheckMonthDialog({ scorecardId, month, onClose }: { scorecardId: string; month: KpiReviewMonth; onClose: () => void }) {
  const [comment, setComment] = useState("")
  const [reason, setReason] = useState("")
  const isAgain = month.latest !== null
  const score = month.score!
  const save = useSave(
    (token) =>
      checkKpiMonth(token, scorecardId, {
        month: month.month, seenScore: score.earned, comment: comment.trim() || null, reason: isAgain ? reason.trim() : null,
      }),
    onClose
  )
  const waits = month.waitingCount > 0

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${isAgain ? "Check again" : "Check"}: ${monthLabel(month.month)}`}
      description={`The score as it was at the end of ${dayLabel(month.to)}. The person will see it.`}
      footer={
        <DialogActions
          pending={save.isPending}
          submitLabel="Save the check"
          disabled={waits || (isAgain && !reason.trim())}
          onCancel={onClose}
          onSubmit={() => save.mutate()}
        />
      }
    >
      <div className="space-y-4">
        <ScoreLine earned={score.earned} measured={score.measuredMarks} />
        {waits ? (
          <PanelNotice>
            {month.waitingCount} {month.waitingCount === 1 ? "result" : "results"} from this time still{" "}
            {month.waitingCount === 1 ? "waits" : "wait"} for HR. Accept or refuse {month.waitingCount === 1 ? "it" : "them"} first.
          </PanelNotice>
        ) : null}
        {isAgain ? (
          <Field label="Why do you check it again?" htmlFor="kpi-check-reason" hint="The first check stays in the history.">
            <Textarea id="kpi-check-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        ) : null}
        <Field label="Comment for the person (you can leave this empty)" htmlFor="kpi-check-comment">
          <Textarea id="kpi-check-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}

export function FinalScoreDialog({ scorecardId, final, onClose }: { scorecardId: string; final: KpiReviews["final"]; onClose: () => void }) {
  const [comment, setComment] = useState("")
  const [confirmed, setConfirmed] = useState(false)
  const missing = final.noResultLines
  const save = useSave(
    (token) =>
      saveFinalScore(token, scorecardId, {
        seenScore: final.score.earned, noResultLineIds: missing.map((line) => line.id), comment: comment.trim() || null,
      }),
    onClose
  )

  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Save the final score"
      description="After this, nobody can change the KPIs or the results. Only a Super Admin can open it again."
      footer={
        <DialogActions
          pending={save.isPending}
          submitLabel="Save as final"
          disabled={missing.length > 0 && !confirmed}
          onCancel={onClose}
          onSubmit={() => save.mutate()}
        />
      }
    >
      <div className="space-y-4">
        <ScoreLine earned={final.score.earned} measured={final.score.measuredMarks} />
        {missing.length > 0 ? (
          <div className="space-y-2 rounded-md border border-warning-line bg-warning-tint p-4">
            <Text variant="small" className="font-semibold">These KPIs have no result:</Text>
            <ul className="list-disc space-y-0.5 pl-5 text-body-sm">
              {missing.map((line) => <li key={line.id}>{line.title} ({plainNumber(line.marks)} marks)</li>)}
            </ul>
            <label htmlFor="kpi-confirm-none" className="flex cursor-pointer items-start gap-2 pt-1 text-body-sm">
              <Checkbox id="kpi-confirm-none" className="mt-0.5" checked={confirmed} onCheckedChange={(on) => setConfirmed(on === true)} />
              Yes, nothing was done for them. Give them 0 marks.
            </label>
          </div>
        ) : null}
        <Field label="Comment for the person (you can leave this empty)" htmlFor="kpi-final-comment">
          <Textarea id="kpi-final-comment" rows={3} maxLength={1000} value={comment} onChange={(e) => setComment(e.target.value)} />
        </Field>
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}

export function ReopenDialog({ scorecardId, onClose }: { scorecardId: string; onClose: () => void }) {
  const [reason, setReason] = useState("")
  const guide = useGuide()
  const save = useSave((token) => reopenFinalScore(token, scorecardId, reason.trim()), () => {
    guide?.done("again")
    onClose()
  })
  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      guide="again-window"
      title="Open the final score again"
      description="KPIs and results can change after this. The old final score stays in the history."
      footer={
        <DialogActions pending={save.isPending} submitLabel="Open again" disabled={!reason.trim()} onCancel={onClose} onSubmit={() => save.mutate()} />
      }
    >
      <div className="space-y-4">
        <Field label="Why do you open it again?" htmlFor="kpi-reopen-reason" hint="The person can read this.">
          <Textarea id="kpi-reopen-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
        {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
      </div>
    </AppDialog>
  )
}

function ReplyForm({ review, onClose }: { review: KpiReview; onClose: () => void }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const guide = useGuide()
  const [reply, setReply] = useState("")
  const save = useMutation({
    mutationFn: (agreed: boolean) => replyToKpiReview(accessToken!, review.id, { agreed, reply: reply.trim() || null }),
    onSuccess: async () => {
      guide?.done("reply")
      await queryClient.invalidateQueries({ queryKey: [KPI_KEY] })
      onClose()
    },
  })
  return (
    <div data-guide="answer-form" className="space-y-3 border-t border-line pt-4">
      <Field label="Your answer to HR" htmlFor="kpi-reply" hint="If you do not agree, write why. You can answer only once.">
        <Textarea id="kpi-reply" rows={2} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} />
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" disabled={save.isPending || !reply.trim()} onClick={() => save.mutate(false)}>I do not agree</Button>
        <Button className={FILL.action} disabled={save.isPending} onClick={() => save.mutate(true)}>I agree</Button>
      </div>
      {save.isError ? <FormError>{toMessage(save.error)}</FormError> : null}
    </div>
  )
}

/** One saved score, exactly as it was. */
export function ReviewDialog({ review, canReply, onClose }: { review: KpiReview; canReply: boolean; onClose: () => void }) {
  const { accessToken } = useSession()
  const query = useQuery({
    queryKey: [KPI_KEY, "review", review.id],
    queryFn: () => getKpiReview(accessToken!, review.id),
    enabled: !!accessToken,
  })
  const lines = query.data?.snapshot.lines
  return (
    <AppDialog
      open
      onOpenChange={(open) => !open && onClose()}
      size="lg"
      title={review.kind === "FINAL" ? "Final score" : monthLabel(review.month)}
      description={`Saved by ${review.reviewerName} on ${dayLabel(toDateString(new Date(review.createdAt)))}. Version ${review.version}.`}
    >
      <div className="space-y-4">
        <ScoreLine earned={review.score} measured={review.measuredMarks} isFinal={review.kind === "FINAL"} />
        {review.rating ? <Text variant="small">Rating: <strong>{review.rating}</strong></Text> : null}
        {review.comment ? <Text variant="small" className="[overflow-wrap:anywhere]">HR wrote: {review.comment}</Text> : null}
        {review.reason ? <Text variant="small" className="[overflow-wrap:anywhere]">Checked again because: {review.reason}</Text> : null}
        {review.reopenReason ? <Text variant="small" className="[overflow-wrap:anywhere]">Opened again because: {review.reopenReason}</Text> : null}
        {query.isError ? (
          <PanelAlert>{toMessage(query.error)}</PanelAlert>
        ) : !lines ? (
          <Skeleton className="h-32 w-full" />
        ) : (
          <ul className="divide-y divide-line rounded-md border border-line">
            {lines.map((line) => (
              <li key={line.id} className="flex items-start justify-between gap-4 px-4 py-3 [overflow-wrap:anywhere]">
                <div className="min-w-0">
                  <Text variant="small" className="font-semibold">{line.title}</Text>
                  <Text variant="muted">{resultText(line)}. Target: {targetText(line)}</Text>
                  {line.checkpoints.map((point) =>
                    point.result ? <Text key={point.id} variant="muted">{point.label}: {dateResultText(point)}</Text> : null
                  )}
                </div>
                <span className="shrink-0 text-body-sm font-semibold tabular-nums">
                  {line.result.earned === null ? "Not yet" : plainNumber(line.result.earned)} of {plainNumber(line.marks)}
                </span>
              </li>
            ))}
          </ul>
        )}
        {review.agreed !== null ? (
          <Text variant="small" className="[overflow-wrap:anywhere]">
            {review.agreed ? "The person agrees." : "The person does not agree."} {review.reply}
          </Text>
        ) : canReply ? (
          <ReplyForm review={review} onClose={onClose} />
        ) : null}
      </div>
    </AppDialog>
  )
}
