/** Scorecards as a file: one row for each KPI. Who is in it is decided by the caller, with the same rules as the page. */

import type { ExportSpec, ExportValue } from "../../utils/export/export.types"
import { shownResult, type MeasuredCard } from "./kpi.list.service"

const number = (value: string | null): number | null => (value === null ? null : Number(value))

const UNIT = { COUNT: null, RATE: "%", DELIVERABLE: "due dates" } as const

function statusOf({ card, final }: MeasuredCard): string {
  if (card.status === "DRAFT") return "Draft"
  return final ? "Final" : "Started"
}

function rowsOf(row: MeasuredCard): ExportValue[][] {
  const { lines, score } = shownResult(row)
  const { employee } = row.card
  return lines.map((line) => [
    employee.employeeCode,
    employee.fullName,
    employee.designation,
    line.title,
    line.kind === "DELIVERABLE" ? line.checkpoints.length : number(line.target),
    UNIT[line.kind] ?? line.unit,
    // Empty means that there is no result, which is not the same as 0.
    score && number(line.result.actual),
    score && number(line.result.attainmentPercent),
    score && number(line.result.earned),
    number(line.marks),
    line.metricKey ? `The app${line.countFrom ? `, from ${line.countFrom}` : ""}` : "By hand",
    score && number(score.earned),
    score && number(score.measuredMarks),
    statusOf(row),
    row.final?.rating ?? null,
  ])
}

export function kpiExportSpec(rows: readonly MeasuredCard[], subtitle: string): ExportSpec {
  return {
    title: "KPI scorecards",
    subtitle,
    columns: [
      { header: "Employee ID", type: "text", inPdf: true },
      { header: "Employee", type: "text", inPdf: true },
      { header: "Designation", type: "text" },
      { header: "KPI", type: "text", inPdf: true },
      { header: "Target", type: "decimal", inPdf: true },
      { header: "Unit", type: "text", inPdf: true },
      { header: "Result", type: "decimal", inPdf: true },
      { header: "Reached %", type: "decimal", inPdf: true },
      { header: "Marks earned", type: "decimal", inPdf: true },
      { header: "Marks", type: "decimal", inPdf: true },
      { header: "Counted by", type: "text" },
      { header: "Total marks earned", type: "decimal", inPdf: true },
      { header: "Marks with a result", type: "decimal" },
      { header: "Status", type: "text", inPdf: true },
      { header: "Rating", type: "text", inPdf: true },
    ],
    rows: rows.flatMap(rowsOf),
  }
}
