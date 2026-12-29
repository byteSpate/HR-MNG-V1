/** The rules a scorecard's lines must follow before they are saved. Pure. */

import { AppError } from "../../middleware/errorHandler"
import { addDays, longDate, parseDateOnly } from "../../utils/dates"
import { dec, sum } from "../payroll/payroll.money"
import { findMetric } from "./kpi.metrics"
import type { LineInput } from "./kpi.validators"

export type { LineInput }

const FULL_MARKS = 100
const MOST_DAYS_EARLIER = 365

const refuse = (message: string): never => {
  throw new AppError(400, message)
}

const isPositive = (value: string | null | undefined): boolean => !!value && dec(value).greaterThan(0)

function checkCheckpoints(line: LineInput, period: { startsOn: Date; endsOn: Date }): void {
  const name = `"${line.title}"`
  for (const point of line.checkpoints) {
    const due = parseDateOnly(point.dueOn)
    if (due < period.startsOn || due > period.endsOn) {
      refuse(`${name}: ${longDate(due)} is outside the KPI period. Pick a day from ${longDate(period.startsOn)} to ${longDate(period.endsOn)}.`)
    }
    if (line.kind === "DELIVERABLE") {
      if (!isPositive(point.marks)) refuse(`${name}: "${point.label}" needs marks.`)
      if (point.planned) refuse(`${name}: "${point.label}" cannot have a planned number. It has marks instead.`)
    } else {
      if (!point.planned) refuse(`${name}: "${point.label}" needs a planned number.`)
      if (point.marks) refuse(`${name}: "${point.label}" cannot have its own marks. The marks are on the KPI.`)
    }
  }
}

function checkCountFrom({ title, metricKey, countFrom }: LineInput, startsOn: Date): void {
  if (!countFrom) return
  if (!metricKey) refuse(`"${title}" is entered by hand, so it cannot have a first day to count from.`)
  const from = parseDateOnly(countFrom)
  if (from >= startsOn) {
    refuse(`"${title}": the first day to count must be before the KPI period starts on ${longDate(startsOn)}. Leave it empty to count from that day.`)
  }
  if (from < addDays(startsOn, -MOST_DAYS_EARLIER)) {
    refuse(`"${title}": ${longDate(from)} is more than one year before the KPI period. Choose a later day.`)
  }
}

function checkLine(line: LineInput): void {
  const name = `"${line.title}"`
  if (!isPositive(line.marks)) refuse(`${name} must have more than 0 marks.`)

  if (line.metricKey) {
    const metric = findMetric(line.metricKey)
    if (!metric) refuse(`${name}: the app cannot count this KPI. Choose one from the list, or enter it by hand.`)
    else if (metric.kind !== line.kind) refuse(`${name}: "${metric.title}" is counted as a ${metric.kind === "RATE" ? "percentage" : "number"}. Choose that type.`)
  }

  if (line.kind === "DELIVERABLE") {
    if (line.target) refuse(`${name} does not use a target. It uses due dates.`)
    if (line.checkpoints.length === 0) refuse(`${name} needs at least one due date.`)
    return
  }
  if (!isPositive(line.target)) refuse(`${name} needs a target that is more than 0.`)
  if (line.kind === "RATE" && dec(line.target!).greaterThan(100)) refuse(`${name}: the target must be not more than 100%.`)
  if (line.kind === "COUNT" && !line.unit) refuse(`${name} needs a unit, such as "visits".`)
}

export function checkLines(lines: readonly LineInput[], period: { startsOn: Date; endsOn: Date }): void {
  for (const line of lines) {
    checkLine(line)
    checkCountFrom(line, period.startsOn)
    checkCheckpoints(line, period)
    if (line.kind === "DELIVERABLE") {
      const parts = sum(line.checkpoints.map((point) => dec(point.marks!)))
      if (!parts.equals(line.marks)) {
        refuse(`"${line.title}": the marks of its due dates add up to ${parts}, not ${dec(line.marks)}. Make them the same.`)
      }
    }
  }
  const total = sum(lines.map((line) => dec(line.marks)))
  if (total.greaterThan(FULL_MARKS)) refuse(`The marks add up to ${total}. They cannot be more than ${FULL_MARKS}.`)
}

/** An employee only ever sees a scorecard whose lines make exactly 100 marks. */
export function checkReadyToStart(lines: ReadonlyArray<{ marks: Parameters<typeof dec>[0] }>): void {
  const total = sum(lines.map((line) => dec(line.marks)))
  if (!total.equals(FULL_MARKS)) {
    refuse(`The marks must add up to ${FULL_MARKS}. They add up to ${total} now. Change the marks and try again.`)
  }
}
