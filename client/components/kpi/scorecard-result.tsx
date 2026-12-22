"use client"

import { useState } from "react"

import { EvidenceDialog } from "@/components/kpi/evidence-dialog"
import { MiniStat } from "@/components/dashboard/page-header"
import { PanelNotice, PanelTable } from "@/components/dashboard/record-kit"
import { Tag } from "@/components/dashboard/tag"
import type { TableCell } from "@/components/dashboard/types"
import { Text } from "@/components/ds/text"
import type { KpiResultLine, KpiScorecardResult } from "@/lib/api/kpi"
import { dayLabel, plainNumber, resultText, targetText } from "@/lib/kpi"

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
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-1.5">
        <Tag label={line.metricKey ? "Counted by the app" : "Entered by hand"} tone={line.metricKey ? "green" : "neutral"} />
      </div>
    </div>
  )
}

function ResultCell({ line, onOpen }: { line: KpiResultLine; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`${resultText(line)}. See the deals for ${line.title}`}
      className="cursor-pointer rounded-sm py-1 text-left text-body-sm font-semibold underline underline-offset-2 hover:no-underline focus-visible:ring-2 focus-visible:ring-ink/25 focus-visible:outline-none"
    >
      {resultText(line)}
    </button>
  )
}

function rowOf(line: KpiResultLine, onOpen: () => void): TableCell[] {
  const { earned, attainmentPercent } = line.result
  return [
    { node: <NameCell line={line} /> },
    { text: targetText(line) },
    // A zero has no deals behind it, so there is nothing to open.
    line.result.evidenceCount
      ? { node: <ResultCell line={line} onOpen={onOpen} /> }
      : { text: resultText(line), weight: line.result.actual === null ? 400 : 600 },
    attainmentPercent === null ? { text: "Not yet" } : { node: <ReachedCell percent={attainmentPercent} /> },
    earned === null
      ? { text: "Not yet", sub: `of ${plainNumber(line.marks)}` }
      : { text: plainNumber(earned), sub: `of ${plainNumber(line.marks)}`, weight: 700 },
  ]
}

/** One person's targets and what they have reached. The same for the person, their manager and HR. */
export function ScorecardResult({ card }: { card: KpiScorecardResult }) {
  const { score } = card
  const [openLine, setOpenLine] = useState<KpiResultLine | null>(null)
  const nothingMeasured = Number(score.measuredMarks) === 0
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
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
      </div>

      {card.uncountedWins ? (
        <PanelNotice>
          {card.uncountedWins} won {card.uncountedWins === 1 ? "deal in Sales has" : "deals in Sales have"} no winner or no win date, so
          nobody gets the credit. Ask a Sales Admin to correct {card.uncountedWins === 1 ? "it" : "them"}.
        </PanelNotice>
      ) : null}

      <PanelTable
        cols="2.4fr 1fr 1fr 1.1fr 0.7fr"
        headers={["KPI", "Target", "Result so far", "Reached", "Marks"]}
        rows={card.lines.map((line) => rowOf(line, () => setOpenLine(line)))}
        isLoading={false}
        isError={false}
        onRetry={() => {}}
        emptyTitle="No KPIs yet"
        emptyBody="This scorecard has no KPIs."
      />

      <Text variant="muted">
        &quot;Counted by the app&quot; numbers come from the Sales Hub and are counted again each time you open this page.
        Press an underlined result to see the deals behind it. Results for KPIs
        entered by hand cannot be added yet. That part is still being built.
      </Text>

      {openLine ? <EvidenceDialog scorecardId={card.id} line={openLine} onClose={() => setOpenLine(null)} /> : null}
    </div>
  )
}
