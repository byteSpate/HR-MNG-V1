"use client"

import { useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { RiArrowRightLine, RiCheckLine } from "@remixicon/react"

import { changeOpportunityNextStep } from "@/lib/api/sales/opportunities"
import { opportunityWriteKeys, planWriteKeys } from "@/lib/api/sales/keys"
import type { OpportunitySummary } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { dayText } from "@/lib/day"
import { FILL } from "@/lib/design/fills"
import { todayIso } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { CheckboxField, Field, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const SMALL = "h-8 px-3 text-caption font-bold"

/**
 * What happens next, on every tab (owner, 2026-12-31). It used to be a form
 * halfway down the Workflow tab. Marking it done clears it and asks for the
 * next one; History keeps the old one.
 */
export function NextStepBar({ deal, canManage }: { deal: OpportunitySummary; canManage: boolean }) {
  const { accessToken } = useSession()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const [finished, setFinished] = useState<string | null>(null)
  const [text, setText] = useState("")
  const [due, setDue] = useState("")
  // Unticked every time (revision §24.11): making a task is a choice, not a default.
  const [alsoTask, setAlsoTask] = useState(false)

  const save = useMutation({
    mutationFn: (body: Parameters<typeof changeOpportunityNextStep>[2]) => changeOpportunityNextStep(accessToken!, deal.id, body),
    onSuccess: async (_data, body) => {
      for (const key of [...opportunityWriteKeys(deal.id), ...(body.alsoCreateTask ? planWriteKeys() : [])]) void queryClient.invalidateQueries({ queryKey: key })
      setFinished(body.nextStep === null ? deal.nextStep : null)
      setEditing(false)
    },
  })
  const edit = (fresh: boolean) => {
    save.reset()
    setText(fresh ? "" : (deal.nextStep ?? ""))
    setDue(fresh ? "" : (deal.nextStepDueOn?.slice(0, 10) ?? ""))
    setAlsoTask(false)
    setEditing(true)
  }

  const open = deal.status === "ONGOING"
  const late = open && !!deal.nextStepDueOn && deal.nextStepDueOn.slice(0, 10) < todayIso()
  // Until the fresh copy arrives the old step is still in `deal`; the answer wins.
  const step = finished === deal.nextStep ? null : deal.nextStep

  if (editing) {
    return (
      <form
        className="animate-in border-t border-line bg-surface-subtle px-4 py-3 duration-150 ease-out-quint fade-in-0 sm:px-5"
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate({ nextStep: text.trim() || null, nextStepDueOn: due || null, ...(alsoTask ? { alsoCreateTask: true } : {}) })
        }}
      >
        <div className="grid items-start gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
          <Field label="Next step" htmlFor="next-step">
            <Input id="next-step" autoFocus maxLength={500} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
          <Field label="Due" htmlFor="next-step-due">
            <Input id="next-step-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} />
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <CheckboxField label="Also make it a task for me" checked={alsoTask} onChange={setAlsoTask} />
          <span className="ml-auto flex gap-2">
            <Button type="button" variant="outline" disabled={save.isPending} onClick={() => setEditing(false)} className={SMALL}>Cancel</Button>
            <Button type="submit" disabled={save.isPending} className={cn(SMALL, FILL.action)}>{save.isPending ? "Saving…" : "Save next step"}</Button>
          </span>
        </div>
        {save.isError ? <div className="mt-3"><PanelAlert>{toMessage(save.error)}</PanelAlert></div> : null}
      </form>
    )
  }

  return (
    <div className={cn("border-t border-line px-4 py-3 sm:px-5", finished ? "bg-success-tint" : "bg-surface-subtle")}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-body-sm">
        {finished && !step ? (
          <p role="status" className="flex min-w-0 flex-1 basis-60 items-start gap-2 font-semibold [overflow-wrap:anywhere]">
            <RiCheckLine className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <span>&quot;{finished}&quot; is done. What happens next?</span>
          </p>
        ) : (
          <p className="flex min-w-0 flex-1 basis-60 items-start gap-2">
            <RiArrowRightLine className={cn("mt-0.5 size-4 shrink-0", late ? "text-danger" : "text-ink-muted")} aria-hidden />
            <span className="[overflow-wrap:anywhere]">
              <span className="font-bold">Next step: </span>
              {step ?? <span className={open ? "font-semibold text-warning" : "text-ink-muted"}>None set</span>}
              {step && deal.nextStepDueOn ? (
                <span className={cn("ml-2 whitespace-nowrap tabular-nums", late ? "font-semibold text-danger" : "text-ink-muted")}>{late ? "Late, was due" : "Due"} {dayText(deal.nextStepDueOn)}</span>
              ) : null}
            </span>
          </p>
        )}
        {canManage && (open || step) ? (
          step ? (
            <span className="flex gap-2">
              <Button type="button" variant="outline" disabled={save.isPending} onClick={() => edit(false)} className={SMALL}>Change</Button>
              <Button type="button" disabled={save.isPending} onClick={() => save.mutate({ nextStep: null, nextStepDueOn: null })} className={cn(SMALL, FILL.action)}>{save.isPending ? "Saving…" : "Mark done"}</Button>
            </span>
          ) : (
            <Button type="button" onClick={() => edit(true)} className={cn(SMALL, FILL.action)}>Add the next step</Button>
          )
        ) : null}
      </div>
      {save.isError ? <div className="mt-2"><PanelAlert>{toMessage(save.error)}</PanelAlert></div> : null}
    </div>
  )
}
