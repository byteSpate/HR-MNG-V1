"use client"

import { useEffect, useState } from "react"
import { useMutation } from "@tanstack/react-query"
import { RiAddLine } from "@remixicon/react"

import { LineEditor } from "@/components/kpi/line-editor"
import { Field, PanelAlert, toMessage } from "@/components/dashboard/record-kit"
import { useGuide } from "@/components/guide/guide-provider"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { saveScorecardLines, startScorecard, type KpiMetric, type KpiScorecard } from "@/lib/api/kpi"
import { useSession } from "@/lib/auth/session-context"
import { FILL } from "@/lib/design/fills"
import { draftOf, emptyLine, firstProblem, marksTotal, splitLine, toLineInput, type DraftLine } from "@/lib/kpi"

const linesText = (drafts: readonly DraftLine[]) => JSON.stringify(drafts.map(toLineInput))

/**
 * HR writes the KPIs here. Give it `key={card.revision}`, so a save shows
 * exactly what the server kept.
 */
export function ScorecardEditor({
  card,
  metrics,
  onSaved,
  onCancel,
}: {
  card: Pick<KpiScorecard, "id" | "status" | "revision" | "period" | "lines" | "employee">
  metrics: readonly KpiMetric[]
  onSaved: () => void
  /** Only for a started scorecard, which has a results view to go back to. */
  onCancel?: () => void
}) {
  const { accessToken } = useSession()
  const guide = useGuide()
  const [drafts, setDrafts] = useState(() => card.lines.map(draftOf))
  const [reason, setReason] = useState("")
  const [problem, setProblem] = useState<string | null>(null)
  const started = card.status === "ACTIVE"
  const changed = linesText(drafts) !== linesText(card.lines.map(draftOf))
  const total = marksTotal(drafts)

  const save = useMutation({
    mutationFn: () =>
      saveScorecardLines(accessToken!, card.id, { revision: card.revision, reason: reason.trim() || null, lines: drafts.map(toLineInput) }),
    onSuccess: () => {
      if (total === "100") guide?.done("kpis")
      onSaved()
    },
  })
  const start = useMutation({
    mutationFn: () => startScorecard(accessToken!, card.id, card.revision),
    onSuccess: () => {
      guide?.done("start")
      onSaved()
    },
  })
  const pending = save.isPending || start.isPending
  const error = problem ?? (save.isError ? toMessage(save.error) : start.isError ? toMessage(start.error) : null)

  // Closing the tab with unsaved KPIs asks first.
  useEffect(() => {
    if (!changed) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener("beforeunload", ask)
    return () => window.removeEventListener("beforeunload", ask)
  }, [changed])

  function submit() {
    start.reset()
    save.reset()
    const missing = firstProblem(drafts)
    setProblem(missing)
    if (!missing) save.mutate()
  }

  return (
    <div data-guide="kpi-editor" className="space-y-4">
      {drafts.map((draft, i) => (
        <LineEditor
          key={draft.key}
          index={i}
          scorecardId={card.id}
          draft={draft}
          metrics={metrics}
          period={card.period}
          onChange={(next) => setDrafts(drafts.map((old) => (old.key === draft.key ? next : old)))}
          onSplit={() => setDrafts(drafts.flatMap((old) => (old.key === draft.key ? splitLine(old) : [old])))}
          onRemove={() => setDrafts(drafts.filter((old) => old.key !== draft.key))}
        />
      ))}

      <Button data-guide="add-kpi" variant="outline" onClick={() => setDrafts([...drafts, emptyLine()])}>
        <RiAddLine className="size-4" aria-hidden />
        Add a KPI
      </Button>

      {started && changed ? (
        <Field label="Reason for the change" htmlFor="kpi-reason" hint={`${card.employee.fullName} can already see these targets. The reason is kept in the history.`}>
          <Textarea id="kpi-reason" rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      ) : null}

      {error ? <PanelAlert>{error}</PanelAlert> : null}

      <div className="sticky bottom-0 flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface px-4 py-3">
        <div className="mr-auto text-body-sm" aria-live="polite">
          <span className="font-bold tabular-nums">{total} of 100 marks</span>
          <span className="text-ink-muted">
            {total === "100" ? (changed ? " · not saved yet" : started ? "" : " · ready to start") : " · must be exactly 100 to start"}
          </span>
        </div>
        {onCancel ? <Button variant="ghost" disabled={pending} onClick={onCancel}>Cancel</Button> : null}
        <Button
          variant={started ? "default" : "outline"}
          className={started ? FILL.action : undefined}
          disabled={pending || !changed || (started && !reason.trim())}
          onClick={submit}
        >
          {save.isPending ? "Saving…" : "Save"}
        </Button>
        {started ? null : (
          <Button data-guide="start-card" className={FILL.action} disabled={pending || changed || total !== "100"} onClick={() => start.mutate()}>
            {start.isPending ? "Starting…" : "Start and show to the person"}
          </Button>
        )}
      </div>
    </div>
  )
}
