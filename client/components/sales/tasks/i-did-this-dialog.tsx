"use client"

/**
 * "I did this" (owner, 2026-11-02; made again 2027-01-02): one line, a type and a
 * day. It knows the account or Opportunity of the page it is opened on. A switch
 * turns it into "I will do this", and a saved log can plan the next task.
 */

import { useState } from "react"
import { usePathname } from "next/navigation"
import { useMutation, useQuery } from "@tanstack/react-query"
import { RiAddLine, RiCheckboxCircleLine, RiCloseLine } from "@remixicon/react"

import { getSalesAccount } from "@/lib/api/sales/accounts"
import { getOpportunity } from "@/lib/api/sales/opportunities"
import { createTask, logDoneTask } from "@/lib/api/sales/tasks"
import { salesKeys } from "@/lib/api/sales/keys"
import { useSession } from "@/lib/auth/session-context"
import { clearDraft, useDraftRound, useDraftState, useRestoredDraft } from "@/lib/drafts"
import { FILL } from "@/lib/design/fills"
import { todayIso } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { DraftNotice } from "@/components/dashboard/draft-notice"
import { DialogActions, Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { AppDialogBody, AppDialogFooter, AppDialogForm, AppDialogFrame, AppDialogHeader, AppDialogRoot } from "@/components/ds/app-dialog"
import { usePlanRefresh } from "@/components/sales/meetings/meeting-dialogs"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { onDay } from "@/components/sales/shared/sales-shared"
import { useSalesPermissions } from "@/components/sales/shared/use-sales-permissions"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { contextFrom } from "./add-context"
import { addDays } from "./logs-days"
import { TYPE_CHOICES, WorkLinks } from "./task-dialogs"
import { EMPTY_TASK, newLogBody, newTaskBody, taskProblem, type TaskFields } from "./task-fields"
import { NextOne } from "./task-row"

const MODES = [{ value: "log", label: "I did this" }, { value: "task", label: "I will do this" }] as const

interface About {
  accountId: string
  opportunityId: string
  /** What to show on the button that takes it off. */
  name: string
}

/** The account and Opportunity of the open page. Undefined while it loads, null when there is none. */
function usePageContext(isOpen: boolean): About | null | undefined {
  const { accessToken } = useSession()
  const here = contextFrom(usePathname())
  const opportunity = useQuery({
    queryKey: salesKeys.opportunity(here.opportunityId ?? ""),
    queryFn: () => getOpportunity(accessToken!, here.opportunityId!),
    enabled: isOpen && !!accessToken && !!here.opportunityId,
  })
  const account = useQuery({
    queryKey: salesKeys.account(here.accountId ?? ""),
    queryFn: () => getSalesAccount(accessToken!, here.accountId!),
    enabled: isOpen && !!accessToken && !!here.accountId,
  })
  if (!here.accountId && !here.opportunityId) return null
  const found = here.opportunityId ? opportunity : account
  if (found.isError) return null
  if (opportunity.data) {
    const o = opportunity.data
    return o.canManage ? { accountId: o.salesAccountId, opportunityId: o.id, name: `${o.salesAccountName}, ${o.name}` } : null
  }
  if (account.data) return account.data.canManage ? { accountId: account.data.id, opportunityId: "", name: account.data.name } : null
  return undefined
}

export function IDidThisDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const about = usePageContext(open)
  const draftKey = `i-did-this:${about?.opportunityId || about?.accountId || ""}`
  const draft = useDraftRound(draftKey)
  return (
    <AppDialogRoot open={open} onOpenChange={onOpenChange}>
      <AppDialogFrame>
        <AppDialogHeader title="Add your work" />
        {open && about !== undefined ? (
          <AddForm key={`${draftKey}:${draft.round}`} draftKey={draftKey} about={about} onStartAgain={draft.startAgain} onDone={() => onOpenChange(false)} />
        ) : (
          <AppDialogBody><p className="text-caption text-ink-muted">Loading…</p></AppDialogBody>
        )}
      </AppDialogFrame>
    </AppDialogRoot>
  )
}

function AddForm({ draftKey, about, onStartAgain, onDone }: { draftKey: string; about: About | null; onStartAgain: () => void; onDone: () => void }) {
  const { accessToken } = useSession()
  const refresh = usePlanRefresh()
  const today = todayIso()
  const restored = useRestoredDraft(draftKey)
  const initial: TaskFields = { ...EMPTY_TASK, type: "CALL_OR_EMAIL", day: today, accountId: about?.accountId ?? "", opportunityId: about?.opportunityId ?? "" }
  const [mode, setMode] = useDraftState<"log" | "task">(draftKey, "mode", "log")
  const [fields, setFields] = useDraftState<TaskFields>(draftKey, "fields", initial)
  const [when, setWhen] = useDraftState(draftKey, "when", "none")
  const [next, setNext] = useDraftState(draftKey, "next", "")
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const set = (change: Partial<TaskFields>) => setFields((f) => ({ ...f, ...change }))
  const isLog = mode === "log"
  const isAbout = !!about && fields.accountId === about.accountId && fields.opportunityId === about.opportunityId

  const mutation = useMutation({
    mutationFn: async () => {
      if (!isLog) {
        await createTask(accessToken!, newTaskBody(fields))
        return `Added to your tasks for ${onDay(fields.day)}.`
      }
      await logDoneTask(accessToken!, newLogBody(fields))
      const logged = `Saved to your log for ${onDay(fields.day)}.`
      if (when === "none") return logged
      // The log is saved by now, so a refused next task must not bring the form
      // back: pressing Save again would log the same work twice.
      return createTask(accessToken!, newTaskBody({ ...fields, title: next, detail: "", meetingId: "", day: addDays(today, Number(when)) })).then(
        () => `${logged} The next task is planned.`,
        (err) => `${logged} The next task was not added: ${toMessage(err)}`
      )
    },
    onSuccess: (said) => {
      clearDraft(draftKey)
      setSaved(said)
    },
    onError: (err) => setError(toMessage(err)),
    onSettled: refresh,
  })

  function submit() {
    setError(null)
    const problem = taskProblem(fields, mode, today)
    if (problem) {
      if (problem.field === "title") document.getElementById("did-title")?.focus()
      return setError(problem.text)
    }
    if (isLog && when !== "none" && next.trim().length < 2) return setError("Write what the next task is, or choose No.")
    mutation.mutate()
  }

  if (saved) {
    return (
      <>
        <AppDialogBody>
          <p role="status" className="flex items-start gap-2 text-body-sm leading-relaxed">
            <RiCheckboxCircleLine className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            {saved}
          </p>
        </AppDialogBody>
        <AppDialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              set({ title: "", detail: "" })
              setWhen("none")
              setNext("")
              setSaved(null)
            }}
            className="text-caption font-bold"
          >
            Add another
          </Button>
          <Button type="button" onClick={onDone} className={cn("text-caption font-bold", FILL.action)}>Close</Button>
        </AppDialogFooter>
      </>
    )
  }

  return (
    <AppDialogForm onSubmit={submit}>
      <AppDialogBody>
        <div className="grid gap-4">
          {restored ? <DraftNotice onStartAgain={onStartAgain} /> : null}
          <ChoiceChips label="Done, or to do" choices={MODES} value={mode} onChange={(v) => { setMode(v); set({ day: v === "log" ? today : addDays(today, 1) }) }} />
          <Field label={isLog ? "What did you do?" : "What will you do?"} htmlFor="did-title">
            <Textarea
              id="did-title"
              rows={2}
              value={fields.title}
              maxLength={180}
              autoFocus
              onChange={(e) => set({ title: e.target.value.replace(/\n/g, " ") })}
              placeholder={isLog ? "Sent the BOQ to the customer" : "Call the IT head about the price"}
            />
          </Field>
          {isAbout ? (
            <div className="flex flex-wrap items-center gap-2 text-caption">
              <span className="font-bold text-ink-body">About</span>
              <button
                type="button"
                aria-label={`Take off ${about.name}`}
                onClick={() => set({ accountId: "", opportunityId: "", meetingId: "" })}
                className="inline-flex min-h-8 max-w-full cursor-pointer items-center gap-1.5 rounded-md bg-action-soft px-3 py-1 text-left font-semibold text-action-ink focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none pointer-coarse:min-h-11"
              >
                <span className="[overflow-wrap:anywhere]">{about.name}</span>
                <RiCloseLine className="size-3.5 shrink-0" aria-hidden />
              </button>
            </div>
          ) : (
            <WorkLinks fields={fields} set={set} />
          )}
          <Field label="Type">
            <ChoiceChips label="Type" choices={TYPE_CHOICES} value={fields.type} onChange={(type) => set({ type })} />
          </Field>
          <Field label={isLog ? "When" : "By when"}>
            <DayChips key={mode} id="did-day" label="Day" today={today} direction={isLog ? "back" : "ahead"} value={fields.day} onChange={(day) => set({ day })} />
          </Field>
          {more || fields.detail ? (
            <Field label="Details" htmlFor="did-detail" hint="Optional.">
              <Textarea id="did-detail" value={fields.detail} maxLength={2000} onChange={(e) => set({ detail: e.target.value })} placeholder="Who you spoke to, what was agreed" />
            </Field>
          ) : (
            <Button type="button" variant="link" onClick={() => setMore(true)} className="h-8 justify-self-start p-0 text-caption font-bold">Add details</Button>
          )}
          {isLog ? <NextOne label="And next?" title={next} when={when} onTitle={setNext} onWhen={setWhen} /> : null}
          {error ? <FormError>{error}</FormError> : null}
        </div>
      </AppDialogBody>
      <AppDialogFooter>
        <DialogActions
          pending={mutation.isPending}
          submitLabel={isLog ? "Save to log" : "Add the task"}
          disabled={false}
          onCancel={() => {
            // Cancel throws the draft away. A click outside keeps it.
            clearDraft(draftKey)
            onDone()
          }}
          onSubmit={submit}
        />
      </AppDialogFooter>
    </AppDialogForm>
  )
}

/**
 * The button on every Sales page. On a computer it floats, except on Tasks and
 * Logs, which has its own line for it. On a phone it is "+ Add" in the top bar,
 * so it covers nothing. It follows the same switch as making a task.
 */
export function IDidThisButton({ place }: { place: "top-bar" | "floating" }) {
  const { can } = useSalesPermissions()
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  if (!can("task.create") || (place === "floating" && pathname === "/sales/tasks")) return null
  return (
    <>
      {place === "top-bar" ? (
        <Button type="button" onClick={() => setOpen(true)} className={cn("gap-1 px-2 text-caption font-bold md:hidden pointer-coarse:min-w-11", FILL.action)}>
          <RiAddLine className="size-4" aria-hidden />
          <span className="max-[389px]:sr-only">Add</span>
        </Button>
      ) : (
        <Button
          type="button"
          onClick={() => setOpen(true)}
          className={cn("fixed right-6 bottom-6 z-30 hidden gap-1.5 rounded-full px-4 text-caption font-bold shadow-lift motion-reduce:transition-none md:inline-flex", FILL.action)}
        >
          <RiCheckboxCircleLine className="size-4" aria-hidden />
          I did this
        </Button>
      )}
      <IDidThisDialog open={open} onOpenChange={setOpen} />
    </>
  )
}
