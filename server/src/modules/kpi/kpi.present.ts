/** How a scorecard is read from the database and sent to a page. */

import type { Prisma } from "../../generated/prisma/client"
import { formatDateOnly } from "../../utils/dates"
import { sum, toMoneyString } from "../payroll/payroll.money"
import { presentPeriod } from "./kpi.period.service"

export const NOT_FOUND = "We could not find this scorecard."

export const employeeSelect = { select: { id: true, fullName: true, employeeCode: true, designation: true } } as const

export const full = {
  period: true,
  employee: employeeSelect,
  lines: { orderBy: { position: "asc" }, include: { checkpoints: { orderBy: [{ dueOn: "asc" }, { id: "asc" }] } } },
} satisfies Prisma.KpiScorecardInclude

export type FullScorecard = Prisma.KpiScorecardGetPayload<{ include: typeof full }>
export type FullLine = FullScorecard["lines"][number]

const twoPlaces = (value: Prisma.Decimal | null) => (value === null ? null : toMoneyString(value))

export const presentLine = (line: FullLine) => ({
  id: line.id,
  title: line.title,
  description: line.description,
  kind: line.kind,
  unit: line.unit,
  target: twoPlaces(line.target),
  marks: toMoneyString(line.marks),
  metricKey: line.metricKey,
  metricVersion: line.metricVersion,
  countFrom: line.countFrom && formatDateOnly(line.countFrom),
  checkpoints: line.checkpoints.map((point) => ({
    id: point.id,
    label: point.label,
    dueOn: formatDateOnly(point.dueOn),
    planned: twoPlaces(point.planned),
    marks: twoPlaces(point.marks),
  })),
})

export const totalMarks = (lines: ReadonlyArray<{ marks: Prisma.Decimal }>) => toMoneyString(sum(lines.map((line) => line.marks)))

export const presentScorecard = (card: FullScorecard) => ({
  id: card.id,
  status: card.status,
  revision: card.revision,
  startedAt: card.startedAt,
  finalizedAt: card.finalizedAt,
  period: presentPeriod(card.period),
  employee: card.employee,
  totalMarks: totalMarks(card.lines),
  lines: card.lines.map(presentLine),
})
