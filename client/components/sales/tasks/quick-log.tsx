"use client"

import { useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { RiCheckLine } from "@remixicon/react"

import { logDoneTask } from "@/lib/api/sales/tasks"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { todayIso } from "@/lib/quotes"
import { cn } from "@/lib/utils"
import { Field, FormError, toMessage } from "@/components/dashboard/record-kit"
import { usePlanRefresh } from "@/components/sales/meetings/meeting-dialogs"
import { ChoiceChips, DayChips } from "@/components/sales/shared/choice-chips"
import { TASK_TYPE_LABEL, TASK_TYPES } from "@/components/sales/shared/task-types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import type { SalesTaskType } from "@/lib/api/types"
import { onDay } from "@/components/sales/shared/sales-shared"
import { TYPE_CHOICES, WorkLinks } from "./task-dialogs"
import { EMPTY_TASK, newLogBody, taskProblem, type TaskFields } from "./task-fields"

const fresh = (type: SalesTaskType): TaskFields => ({ ...EMPTY_TASK, type, day: todayIso() })

/** One line to log work: write it, pick the type, save. The rest is there when it is needed. */
export function QuickLog() {
  const { accessToken } = useSession()
  const refresh = usePlanRefresh()
  const [fields, setFields] = useState(() => fresh("CALL_OR_EMAIL"))
  const [more, setMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const set = (change: Partial<TaskFields>) => {
    setSaved(null)
    setFields((f) => ({ ...f, ...change }))
  }
  const save = useMutation({
    mutationFn: () => logDoneTask(accessToken!, newLogBody(fields)),
    onSuccess: () => {
      refresh()
      setSaved(fields.day)
      setFields(fresh(fields.type))
      setMore(false)
    },
    onError: (err) => setError(toMessage(err)),
  })
  return (
    <form
      noValidate
      className="rounded-md border border-line bg-surface p-4 sm:px-5"
      onSubmit={(e) => {
        e.preventDefault()
        const problem = taskProblem(fields, "log", todayIso())
        setError(problem?.text ?? null)
        if (problem) document.getElementById("quick-log")?.focus()
        else save.mutate()
      }}
    >
      <div className="grid gap-3">
        <Field label="What did you do?" htmlFor="quick-log">
          <div className="flex gap-2">
            <Input id="quick-log" maxLength={180} value={fields.title} onChange={(e) => set({ title: e.target.value })} placeholder="Sent the BOQ to the customer" />
            <Button type="submit" disabled={save.isPending} className={cn("text-caption font-bold", FILL.action)}>{save.isPending ? "Saving…" : <span>Save<span className="hidden sm:inline"> to log</span></span>}</Button>
          </div>
        </Field>
        <ChoiceChips label="Type" choices={TYPE_CHOICES} value={fields.type} onChange={(type) => set({ type })} className="hidden md:flex" />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Select value={fields.type} onValueChange={(v) => v && set({ type: v as SalesTaskType })}>
            <SelectTrigger aria-label="Type" className="min-w-40 flex-1 md:hidden">
              <SelectValue>{() => TASK_TYPE_LABEL[fields.type]}</SelectValue>
            </SelectTrigger>
            <SelectContent>{TASK_TYPES.map((t) => <SelectItem key={t} value={t}>{TASK_TYPE_LABEL[t]}</SelectItem>)}</SelectContent>
          </Select>
          <Button type="button" variant="link" aria-expanded={more} onClick={() => setMore((v) => !v)} className="p-0 text-caption font-bold">
            {more ? "Fewer details" : "Account, day and details"}
          </Button>
        </div>
        {more ? (
          <div className="grid gap-4 border-t border-line pt-3">
            <Field label="Which day did you do it?">
              <DayChips id="quick-day" label="Day done" today={todayIso()} direction="back" value={fields.day} onChange={(day) => set({ day })} />
            </Field>
            <WorkLinks fields={fields} set={set} />
            <Field label="Details" htmlFor="quick-detail" hint="Optional.">
              <Textarea id="quick-detail" value={fields.detail} maxLength={2000} onChange={(e) => set({ detail: e.target.value })} placeholder="Who you spoke to, what was agreed" />
            </Field>
          </div>
        ) : null}
        {error ? <FormError>{error}</FormError> : null}
        {saved ? (
          <p role="status" className="flex items-center gap-1.5 text-caption font-semibold text-success">
            <RiCheckLine className="size-4" aria-hidden />
            Saved to your log for {onDay(saved)}.
          </p>
        ) : null}
      </div>
    </form>
  )
}
