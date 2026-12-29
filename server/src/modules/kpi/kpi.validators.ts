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
  /** Missing keeps the saved day, so a page opened before this field existed cannot remove it. */
  countFrom: dateOnly.nullish(),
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

const isWebAddress = (value: string) => /^https?:\/\//i.test(value) && URL.canParse(value)

export const newEntrySchema = z.object({
  lineId: z.string().min(1),
  checkpointId: z.string().nullish(),
  doneOn: dateOnly,
  quantity: decimal(12).nullish(),
  part: z.number().int().min(0).max(1_000_000).nullish(),
  whole: z.number().int().min(0).max(1_000_000).nullish(),
  proofUrl: z.string().trim().max(2000).refine(isWebAddress, "Paste a link to your proof. It must start with https://."),
  note: z.string().trim().max(500).nullish(),
})

export const decideEntrySchema = z.object({
  /** What the page showed, so a decision from an old page is refused. */
  from: z.enum(["WAITING", "ACCEPTED", "REFUSED"]),
  to: z.enum(["ACCEPTED", "REFUSED"]),
  reason: z.string().trim().max(500).nullish(),
})

const comment = z.string().trim().max(1000).nullish()

export const checkMonthSchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Choose a month."),
  /** The marks that the page showed, so nobody saves a score they did not see. */
  seenScore: decimal(3),
  comment,
  /** Needed when the month was checked before. */
  reason: z.string().trim().max(500).nullish(),
})

export const finalSchema = z.object({
  seenScore: decimal(3),
  /** The KPIs without a result that HR confirms as 0 marks. */
  noResultLineIds: z.array(z.string()).max(100),
  comment,
})

export const reopenSchema = z.object({ reason: z.string().trim().min(1, "Write a reason.").max(500) })

/** `now` is what the page showed, so HR never keeps a target against a number they did not see. */
export const keepTargetSchema = z.object({ now: z.string().nullable() })

export const replySchema = z.object({ agreed: z.boolean(), reply: comment })

export const listScorecardsQuery = z.object({ periodId: z.string().min(1, "Choose a KPI period.") })

export type PeriodBody = z.infer<typeof periodSchema>
export type LineInput = z.infer<typeof lineSchema>
export type CreateScorecardBody = z.infer<typeof createScorecardSchema>
export type CheckMonthBody = z.infer<typeof checkMonthSchema>
export type FinalBody = z.infer<typeof finalSchema>
export type ReplyBody = z.infer<typeof replySchema>
export type NewEntryBody = z.infer<typeof newEntrySchema>
export type DecideEntryBody = z.infer<typeof decideEntrySchema>
export type SaveLinesBody = z.infer<typeof saveLinesSchema>
