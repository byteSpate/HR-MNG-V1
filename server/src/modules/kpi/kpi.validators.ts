import { z } from "zod"

import { parseDateOnly } from "../../utils/dates"

const dateOnly = z.string().refine((value) => {
  try {
    parseDateOnly(value)
    return true
  } catch {
    return false
  }
}, "This is not a real date. Use a date like 2026-12-31.")

const decimal = (wholeDigits: number) =>
  z.string().regex(new RegExp(`^\\d{1,${wholeDigits}}(\\.\\d{1,2})?$`), "Write a number, with no more than 2 decimal places.")

export const periodSchema = z.object({
  name: z.string().trim().min(1, "Write a name for this period.").max(100),
  from: dateOnly,
  to: dateOnly,
})

const checkpointSchema = z.object({
  id: z.string().nullish(),
  label: z.string().trim().min(1, "Write a name for this date.").max(200),
  dueOn: dateOnly,
  planned: decimal(12).nullish(),
  marks: decimal(3).nullish(),
})

const lineSchema = z.object({
  id: z.string().nullish(),
  title: z.string().trim().min(1, "Write a name for this KPI.").max(200),
  description: z.string().trim().max(1000).nullish(),
  kind: z.enum(["COUNT", "RATE", "DELIVERABLE"]),
  unit: z.string().trim().max(30).nullish(),
  target: decimal(12).nullish(),
  marks: decimal(3),
  metricKey: z.string().nullish(),
  checkpoints: z.array(checkpointSchema).max(50).default([]),
})

export const createScorecardSchema = z.object({ periodId: z.string().min(1), employeeId: z.string().min(1) })

const revision = z.number().int().positive()

export const saveLinesSchema = z.object({
  revision,
  reason: z.string().trim().max(500).nullish(),
  lines: z.array(lineSchema).max(50),
})

export const startSchema = z.object({ revision })

export const listScorecardsQuery = z.object({ periodId: z.string().min(1, "Choose a KPI period.") })

export type PeriodBody = z.infer<typeof periodSchema>
export type LineInput = z.infer<typeof lineSchema>
export type CreateScorecardBody = z.infer<typeof createScorecardSchema>
export type SaveLinesBody = z.infer<typeof saveLinesSchema>
