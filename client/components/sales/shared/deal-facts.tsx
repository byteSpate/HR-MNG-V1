"use client"

/**
 * The facts that more than one page shows: the tentative closing, the next
 * step, and what the customer needs (owner, 2027-01-02). The Opportunity page
 * and the Funnel use the same editors, so a change is made once and shows on
 * both, in Tasks and on the account.
 */

import { useState, type ReactNode } from "react"
import Link from "next/link"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

import { listChallenges } from "@/lib/api/sales/accounts"
import { invalidateOpportunity, salesKeys } from "@/lib/api/sales/keys"
import { changeNeed, changeOpportunityNextStep, updateOpportunity } from "@/lib/api/sales/opportunities"
import type { ChangeNextStepBody, OpportunityDetail, OpportunitySummary, UpdateOpportunityBody } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { freeChallenges } from "@/lib/challenges"
import { dayText } from "@/lib/day"
import { FILL } from "@/lib/design/fills"
import { todayIso } from "@/lib/quotes"
import { quarterOf } from "@/lib/stage-dates"
import { cn } from "@/lib/utils"
import { Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { InlineBox } from "@/components/sales/shared/inline-box"
import { addDays, dueWords } from "@/components/sales/tasks/day-plan"
import { NextOne } from "@/components/sales/tasks/task-row"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"

const SMALL = "h-8 px-3 text-caption font-bold"

/** Saves, waits until every page that shows it is fresh, then closes the box. */
function useDealSave(onSaved: () => void) {
  const { accessToken } = useSession()
  const client = useQueryClient()
  const save = useMutation({
    mutationFn: async (run: (token: string) => Promise<unknown>) => {
      await run(accessToken!)
      await Promise.all([invalidateOpportunity(client), client.invalidateQueries({ queryKey: ["sales", "accounts"] })])
    },
    onSuccess: onSaved,
  })
  return { run: save.mutate, pending: save.isPending, error: save.isError ? toMessage(save.error) : null, reset: save.reset }
}

/** One fact in one row: its name, its words, its buttons. The box to change it opens under it. */
export function FactRow({ label, children, actions, box }: { label: string; children: ReactNode; actions?: ReactNode; box?: ReactNode }) {
  return (
    <div className="border-t border-line px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-sm">
        <div className="min-w-0 flex-1 basis-48 sm:flex sm:gap-3">
          <p className="shrink-0 font-bold sm:w-28">{label}</p>
          <div className="min-w-0 [overflow-wrap:anywhere]">{children}</div>
        </div>
        {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
      </div>
      {box ? <div className="mt-3">{box}</div> : null}
    </div>
  )
}

function SaveButtons({ pending, label = "Save", onBack, onSave }: { pending: boolean; label?: string; onBack: () => void; onSave: () => void }) {
  return (
    <>
      <Button type="button" variant="outline" disabled={pending} onClick={onBack} className={SMALL}>Back</Button>
      <Button type="button" disabled={pending} onClick={onSave} className={cn(SMALL, FILL.action)}>{pending ? "Saving…" : label}</Button>
    </>
  )
}

/** One day on the Opportunity: the tentative closing, or the day the quote is planned. */
export function DayBox({ deal, kind, onClose }: { deal: OpportunitySummary; kind: "closing" | "quote"; onClose: () => void }) {
  const isClosing = kind === "closing"
  const was = (isClosing ? deal.expectedCloseDate : deal.expectedQuoteOn)?.slice(0, 10) ?? ""
  const [day, setDay] = useState(was)
  const save = useDealSave(onClose)
  const send = (value: string) => {
    if (value === was) return onClose()
    const body: UpdateOpportunityBody = isClosing ? { expectedCloseDate: value || null } : { expectedQuoteOn: value || null }
    save.run((t) => updateOpportunity(t, deal.id, body))
  }
  return (
    <InlineBox
      title={isClosing ? "Change the tentative closing" : "Change the planned quote day"}
      description={isClosing ? "The day you expect the customer to decide. The Funnel shows the same day." : "A reminder only. Before Quotation shows the same day."}
      footer={
        <>
          {was ? <Button type="button" variant="link" disabled={save.pending} onClick={() => send("")} className="mr-auto h-8 p-0 text-caption font-bold text-danger">Take the day off</Button> : null}
          <SaveButtons pending={save.pending} onBack={onClose} onSave={() => send(day)} />
        </>
      }
    >
      <div className="flex flex-wrap items-center gap-3">
        <Input type="date" autoFocus aria-label={isClosing ? "Tentative closing" : "Planned quote day"} value={day} onChange={(e) => setDay(e.target.value)} className="sm:max-w-48" />
        {isClosing && day ? <p role="status" className="text-caption font-semibold text-ink-soft">It counts in {quarterOf(day)}.</p> : null}
      </div>
      {save.error ? <div className="mt-2"><FormError>{save.error}</FormError></div> : null}
    </InlineBox>
  )
}

/** The next step is a task, so Done here is done in Tasks too. */
export function NextStepFact({ deal, canManage, funnelMeetingId }: { deal: OpportunitySummary; canManage: boolean; funnelMeetingId?: string }) {
  const today = todayIso()
  const [box, setBox] = useState<"edit" | "done" | null>(null)
  const save = useDealSave(() => setBox(null))
  const send = (body: ChangeNextStepBody) => save.run((t) => changeOpportunityNextStep(t, deal.id, { ...body, ...(funnelMeetingId ? { funnelMeetingId } : {}) }))
  const isOpen = deal.status === "ONGOING"
  const due = deal.nextStepDueOn?.slice(0, 10)
  const isLate = isOpen && !!due && due < today
  const open = (next: "edit" | "done") => {
    save.reset()
    setBox(next)
  }
  return (
    <FactRow
      label="Next step"
      actions={
        canManage && isOpen && !box ? (
          deal.nextStep ? (
            <>
              <Button type="button" variant="outline" onClick={() => open("edit")} className={SMALL}>Change</Button>
              <Button type="button" variant="outline" onClick={() => open("done")} className={SMALL}>Done</Button>
            </>
          ) : <Button type="button" variant="outline" onClick={() => open("edit")} className={SMALL}>Add the next step</Button>
        ) : null
      }
      box={
        box === "edit" ? <StepBox deal={deal} today={today} save={save} onBack={() => setBox(null)} onSend={send} />
        : box === "done" ? <StepDoneBox deal={deal} today={today} save={save} onBack={() => setBox(null)} onSend={send} />
        : null
      }
    >
      {deal.nextStep ? (
        <>
          {deal.nextStep}{" "}
          <span className={cn("text-caption", isLate ? "font-semibold text-danger" : "text-ink-muted")}>
            {[due ? (isOpen ? dueWords(due, today) : dayText(due)) : "No day", deal.nextStepTask?.personName].filter(Boolean).join(" · ")}
          </span>
        </>
      ) : <span className={isOpen ? "font-semibold text-warning" : "text-ink-muted"}>None set</span>}
    </FactRow>
  )
}

interface StepBoxProps {
  deal: OpportunitySummary
  today: string
  save: { pending: boolean; error: string | null }
  onBack: () => void
  onSend: (body: ChangeNextStepBody) => void
}

const SAME_OR_NEW = [{ value: "EDIT", label: "Change this one" }, { value: "REPLACE", label: "Start another one" }] as const

function StepBox({ deal, today, save, onBack, onSend }: StepBoxProps) {
  const [mode, setMode] = useState<"EDIT" | "REPLACE">("EDIT")
  const [words, setWords] = useState(deal.nextStep ?? "")
  const [day, setDay] = useState(deal.nextStepDueOn?.slice(0, 10) ?? "")
  const [problem, setProblem] = useState<string | null>(null)
  const send = () => {
    if (words.trim().length < 2) return setProblem("Write what the next step is.")
    if (!day) return setProblem("Pick the day for the next step.")
    setProblem(null)
    onSend({ nextStep: words.trim(), nextStepDueOn: day, mode })
  }
  return (
    <InlineBox title={deal.nextStep ? "Change the next step" : "Add the next step"} description="It is also in Tasks, for the person who runs this Opportunity." footer={<SaveButtons pending={save.pending} onBack={onBack} onSave={send} />}>
      <div className="grid gap-3">
        {deal.nextStepTask ? (
          <Field label="Is it the same job?" hint={mode === "REPLACE" ? "The old one stays open in Tasks." : undefined}>
            <ChoiceChips label="Is it the same job?" choices={SAME_OR_NEW} value={mode} onChange={(next) => { setMode(next); if (next === "REPLACE") setWords("") }} />
          </Field>
        ) : null}
        <Field label="What happens next?" htmlFor={`step-${deal.id}`}>
          <Input id={`step-${deal.id}`} autoFocus maxLength={180} value={words} onChange={(e) => setWords(e.target.value)} placeholder="Send the revised quote" />
        </Field>
        <Field label="Do it by">
          <DayChips id={`step-day-${deal.id}`} label="Do it by" today={today} direction="ahead" value={day} onChange={setDay} />
        </Field>
        {problem || save.error ? <FormError>{problem ?? save.error}</FormError> : null}
      </div>
    </InlineBox>
  )
}

function StepDoneBox({ deal, today, save, onBack, onSend }: StepBoxProps) {
  const [outcome, setOutcome] = useState("")
  const [when, setWhen] = useState("none")
  const [next, setNext] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const send = () => {
    if (when !== "none" && next.trim().length < 2) return setProblem("Write what the next step is, or choose No.")
    setProblem(null)
    onSend({
      done: true,
      ...(outcome.trim() ? { outcome: outcome.trim() } : {}),
      ...(when === "none" ? {} : { next: { title: next.trim(), dueOn: addDays(today, Number(when)) } }),
    })
  }
  return (
    <InlineBox title="Mark it done" description="It is done in Tasks too." footer={<SaveButtons pending={save.pending} label="Done" onBack={onBack} onSave={send} />}>
      <div className="grid gap-3">
        <Field label="What came of it?" htmlFor={`step-outcome-${deal.id}`} hint="Optional.">
          <Textarea id={`step-outcome-${deal.id}`} rows={2} maxLength={2000} value={outcome} onChange={(e) => setOutcome(e.target.value)} placeholder="They want the price split by year" />
        </Field>
        <NextOne label="Plan the next step?" title={next} when={when} onTitle={setNext} onWhen={setWhen} />
        {problem || save.error ? <FormError>{problem ?? save.error}</FormError> : null}
      </div>
    </InlineBox>
  )
}

const WORDS = "words"
const NEW = "new"

/** What the customer needs. It is one of the account's challenges, so both pages say the same. */
export function NeedFact({ deal, canManage, funnelMeetingId }: { deal: OpportunityDetail; canManage: boolean; funnelMeetingId?: string }) {
  const [isOpen, setOpen] = useState(false)
  return (
    <FactRow
      label="Needed for"
      actions={canManage && !isOpen ? <Button type="button" variant="outline" onClick={() => setOpen(true)} className={SMALL}>{deal.need ? "Change" : "Add"}</Button> : null}
      box={isOpen ? <NeedBox deal={deal} funnelMeetingId={funnelMeetingId} onClose={() => setOpen(false)} /> : null}
    >
      {deal.need ? (
        <>
          {deal.need.text}
          {deal.alsoFor.map((c) => <span key={c.id} className="block text-caption text-ink-muted">Also: {c.text}</span>)}{" "}
          {deal.need.challengeId ? <Link href={`/sales/accounts/${deal.salesAccountId}`} className="text-caption font-semibold whitespace-nowrap text-action-ink underline underline-offset-2 pointer-coarse:py-3">See it on the account</Link> : null}
        </>
      ) : <span className="text-ink-muted">Not written yet</span>}
    </FactRow>
  )
}

function NeedBox({ deal, funnelMeetingId, onClose }: { deal: OpportunityDetail; funnelMeetingId?: string; onClose: () => void }) {
  const { accessToken } = useSession()
  const challenges = useQuery({ queryKey: salesKeys.accountChallenges(deal.salesAccountId), queryFn: () => listChallenges(accessToken!, deal.salesAccountId), enabled: !!accessToken })
  const others = freeChallenges(challenges.data ?? [])
  const [pick, setPick] = useState(deal.need ? WORDS : NEW)
  const [text, setText] = useState(deal.need?.text ?? "")
  const [problem, setProblem] = useState<string | null>(null)
  const save = useDealSave(onClose)
  const send = (body: Parameters<typeof changeNeed>[2]) => save.run((t) => changeNeed(t, deal.id, { ...body, ...(funnelMeetingId ? { funnelMeetingId } : {}) }))
  const isWriting = pick === WORDS || pick === NEW
  const submit = () => {
    if (!isWriting) return send({ challengeId: pick })
    if (text.trim().length < 3) return setProblem("Write what the customer needs, in a few words.")
    if (pick === WORDS && text.trim() === deal.need?.text) return onClose()
    setProblem(null)
    send({ text: text.trim(), ...(pick === NEW ? { asNew: true } : {}) })
  }
  return (
    <InlineBox
      title="What does the customer need?"
      description="The account's Current challenges show the same words."
      footer={
        <>
          {deal.need ? <Button type="button" variant="link" disabled={save.pending} onClick={() => send({ clear: true })} className="mr-auto h-8 p-0 text-caption font-bold text-danger">Take it off</Button> : null}
          <SaveButtons pending={save.pending} onBack={onClose} onSave={submit} />
        </>
      }
    >
      <div className="grid gap-3">
        {challenges.isPending ? <Skeleton className="h-9 w-full" /> : (
          <ChoiceChips
            label="What does the customer need?"
            choices={[...(deal.need ? [{ value: WORDS, label: "Change the words" }] : []), ...others.map((c) => ({ value: c.id, label: c.text })), { value: NEW, label: "Something new" }]}
            value={pick}
            onChange={(next) => {
              setPick(next)
              setText(next === WORDS ? (deal.need?.text ?? "") : "")
            }}
          />
        )}
        {isWriting ? <Textarea rows={2} maxLength={500} aria-label="Write the need" value={text} onChange={(e) => setText(e.target.value)} placeholder="Mail goes down every week and staff lose half a day" /> : null}
        {challenges.isError ? <p className="text-caption text-ink-muted">Their other challenges did not load. You can still write the need.</p> : null}
        {problem || save.error ? <FormError>{problem ?? save.error}</FormError> : null}
      </div>
    </InlineBox>
  )
}
