"use client"

import { useState } from "react"

import { EntriesDialog } from "@/components/kpi/entries-dialog"
import { EvidenceDialog } from "@/components/kpi/evidence-dialog"
import { ReviewPanel } from "@/components/kpi/review-panel"
import { ExportMenu } from "@/components/import-export/export-menu"
import { MiniStat } from "@/components/dashboard/page-header"
import { PanelNotice, PanelTable } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { TableCell } from "@/components/dashboard/types"
import { Text } from "@/components/ds/text"
import { Button } from "@/components/ui/button"
import type { KpiResultLine, KpiScorecardResult } from "@/lib/api/kpi"
import { canAddTo, dateResultText, dayLabel, evidenceWords, plainNumber, resultText, targetText, uncountedText } from "@/lib/kpi"

/** How full the bar is. Beside the number, never instead of it. */
function ReachedCell({ percent }: { percent: string }) {
  return (
    <div className="flex items-center gap-2 max-md:justify-end">
      <div className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-surface-sunken" aria-hidden>
        <div className="h-full rounded-full bg-success" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-body-sm font-semibold tabular-nums">{plainNumber(percent)}%</span>
    </div>
  )
}

function NameCell({ line }: { line: KpiResultLine }) {
  return (
    <div className="min-w-0 [overflow-wrap:anywhere]">
      <Text variant="small" className="font-semibold">{line.title}</Text>
      {line.description ? <Text variant="muted" className="mt-0.5">{line.description}</Text> : null}
      {line.checkpoints.length > 0 ? (
        <ul className="mt-1 space-y-0.5 text-caption text-ink-muted">
          {line.checkpoints.map((point) => (
            <li key={point.id}>
              {dayLabel(point.dueOn)}: {point.label}
              {point.marks !== null ? ` (${plainNumber(point.marks)} marks)` : ` (plan: ${plainNumber(point.planned ?? "0")})`}
              {point.result ? <span className="block font-semibold">{dateResultText(point)}</span> : null}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1.5">
        <Tag label={line.metricKey ? "Counted by the app" : "Entered by hand"} tone={line.metricKey ? "green" : "neutral"} />
        {line.countFrom ? <Text variant="muted" className="mt-1">Counted from {dayLabel(line.countFrom)}</Text> : null}
      </div>
    </div>
  )
}

/** A number counted by the app opens its records. A KPI by hand has a button that says what the reader can do. */
function ResultCell({ line, card, onOpen }: { line: KpiResultLine; card: KpiScorecardResult; onOpen: () => void }) {
  const { waitingCount, evidenceCount, state } = line.result
  if (line.metricKey) {
    // A zero has nothing behind it, so there is nothing to open.
    if (!evidenceCount) return <span className="text-body-sm">{resultText(line)}</span>
    return (
      <button
        type="button"
        onClick={onOpen}
        data-guide="open-proof"
        aria-label={`${resultText(line)}. See the ${evidenceWords(line.metricKey).many} behind ${line.title}`}
        className="cursor-pointer rounded-sm py-1 pointer-coarse:min-h-11 pointer-coarse:min-w-11 text-left text-body-sm font-semibold underline underline-offset-2 hover:no-underline focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
      >
        {resultText(line)}
      </button>
    )
  }
  const action = card.canDecide && waitingCount > 0 ? "Check results" : card.canAdd ? "Add or see" : "See results"
  return (
    <div className="flex flex-col items-start gap-1 max-md:items-end">
      <span className="text-body-sm font-semibold">{resultText(line)}</span>
      {waitingCount > 0 ? <span className="text-caption text-ink-muted">{waitingCount} waiting for HR</span> : null}
      {state === "NOT_STARTED" ? null : (
        <Button
          data-guide={action === "Check results" ? "check-results" : canAddTo(card, line) ? "add-or-see" : undefined}
          variant="outline"
          size="sm"
          aria-label={`${action}: ${line.title}`}
          onClick={onOpen}
        >
          {action}
        </Button>
      )}
    </div>
  )
}

function rowOf(line: KpiResultLine, card: KpiScorecardResult, onOpen: () => void): TableCell[] {
  const { earned, attainmentPercent } = line.result
  return [
    { node: <NameCell line={line} /> },
    { text: targetText(line) },
    { node: <ResultCell line={line} card={card} onOpen={onOpen} /> },
    attainmentPercent === null ? { text: "Not yet" } : { node: <ReachedCell percent={attainmentPercent} /> },
    earned === null
      ? { text: "Not yet", sub: `of ${plainNumber(line.marks)}` }
      : { text: plainNumber(earned), sub: `of ${plainNumber(line.marks)}`, weight: 700 },
  ]
}

/** One person's targets and what they have reached. The same for the person, their manager and HR. */
export function ScorecardResult({ card }: { card: KpiScorecardResult }) {
  const { score } = card
  const [openLineId, setOpenLineId] = useState<string | null>(null)
  // Read from the card, so the window follows every change.
  const openLine = card.lines.find((line) => line.id === openLineId)
  const nothingMeasured = Number(score.measuredMarks) === 0
  return (
    <div className="space-y-4">
      <div className="flex sm:justify-end">
        <ExportMenu basePath={`/api/kpi/scorecards/${card.id}`} fileName="kpi" />
      </div>
      <div data-guide="marks-now" className="grid gap-3 sm:grid-cols-2">
        {card.final ? (
          <>
            <MiniStat label="Final score" value={plainNumber(card.final.score)} sub="out of 100 marks" />
            <MiniStat label="Rating" value={card.final.rating ?? ""} sub={`Saved by ${card.final.reviewerName}. Nothing can change now.`} />
          </>
        ) : (
          <>
            <MiniStat
              label="Marks so far"
              value={nothingMeasured ? "No result yet" : plainNumber(score.earned)}
              sub={
                nothingMeasured
                  ? "Marks show here when a KPI has a result."
                  : `out of ${plainNumber(score.measuredMarks)} marks that have a result`
              }
            />
            <MiniStat
              label="KPIs with a result"
              value={`${card.lines.filter((line) => line.result.earned !== null).length} of ${card.lines.length}`}
              sub={score.complete ? "Every KPI has a result." : "The score is not complete yet."}
            />
          </>
        )}
      </div>

      {card.sourceChanged ? (
        <PanelNotice>
          The records in Sales changed after this score became final. The final score stays the same. A Super Admin can open it
          again if it must change.
        </PanelNotice>
      ) : null}

      {card.final ? null : card.uncounted.map((row) => <PanelNotice key={row.metricKey}>{uncountedText(row)}</PanelNotice>)}

      <div data-guide="kpi-table">
      <PanelTable
        cols="2.4fr 1fr 1fr 1.1fr 0.7fr"
        headers={["KPI", "Target", card.final ? "Result" : "Result so far", "Reached", "Marks"]}
        rows={card.lines.map((line) => rowOf(line, card, () => setOpenLineId(line.id)))}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
        emptyTitle="No KPIs yet"
        emptyBody="This scorecard has no KPIs."
      />
      </div>

      <Text variant="muted" className="max-w-[68ch]">
        {card.final
          ? "These are the saved numbers of the final score. Press an underlined result to see the records behind it."
          : "\"Counted by the app\" numbers come from the Sales Hub and are counted again each time you open this page. Press an underlined result to see the records behind it. Results entered by hand count after HR accepts them."}
      </Text>

      <ReviewPanel card={card} />

      {openLine?.metricKey ? <EvidenceDialog scorecardId={card.id} line={openLine} onClose={() => setOpenLineId(null)} /> : null}
      {openLine && !openLine.metricKey ? <EntriesDialog card={card} line={openLine} onClose={() => setOpenLineId(null)} /> : null}
    </div>
  )
}
