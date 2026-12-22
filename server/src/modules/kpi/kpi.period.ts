import { AppError } from "../../middleware/errorHandler"
import { addDays, parseDateOnly } from "../../utils/dates"
import { officeInstantOf } from "../attendance/attendance.time"

export interface KpiPeriodRange {
  /** Included: office midnight at the start of the first day. */
  start: Date
  /** Not included: office midnight at the end of the last day. */
  end: Date
}

function realDate(value: string): Date {
  try {
    return parseDateOnly(value)
  } catch {
    throw new AppError(400, `"${value}" is not a real date. Use a date like 2026-12-31.`)
  }
}

/** Turns a first and a last day (both included) into the instants to query between. */
export function kpiPeriod(from: string, to: string): KpiPeriodRange {
  const first = realDate(from)
  const last = realDate(to)
  if (last < first) {
    throw new AppError(400, "The end date is before the start date. Choose a later end date.")
  }
  return { start: officeInstantOf(first, "00:00"), end: officeInstantOf(addDays(last, 1), "00:00") }
}
