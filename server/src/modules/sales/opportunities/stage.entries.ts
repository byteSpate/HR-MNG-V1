import type { OpportunityStage, Prisma, SalesStage } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { parseDateOnly } from "../../../utils/dates"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"

/**
 * When an Opportunity really reached each stage (owner, 2026-12-20). People
 * often enter a stage days later, so a stage has a day of its own and not only
 * the moment somebody pressed Save.
 *
 * The Technical Stage and the sales stage each have their own list here, and
 * neither one touches the other. Every function expects the caller to hold the
 * Opportunity's row lock (`lockOpportunity`).
 */

export type StageKind = "TECHNICAL" | "SALES"

export const NOT_A_DAY = "Pick a real date."
export const FUTURE_STAGE_DATE = "A stage date cannot be in the future."
export const BEFORE_CURRENT =
  "This date is before the stage it is in now. To add a stage you forgot, use Add a missed stage."

export interface ChosenDay {
  /** Date only, at UTC midnight. */
  day: Date
  isPast: boolean
}

/** The office day asked for, or today. Never a later one. */
export function chosenDay(raw: string | undefined, now: Date, future: string): ChosenDay {
  const today = officeDateOf(now)
  if (raw === undefined) return { day: today, isPast: false }
  let day: Date
  try {
    day = parseDateOnly(raw)
  } catch {
    throw new AppError(400, NOT_A_DAY)
  }
  if (day > today) throw new AppError(400, future)
  return { day, isPast: day < today }
}

export const stageDay = (raw: string | undefined, now: Date) => chosenDay(raw, now, FUTURE_STAGE_DATE)

/**
 * The moment to store for a day. Today is this moment. A past day is its noon
 * in the office, which is the same day and the same quarter in UTC too.
 */
export const momentOf = ({ day, isPast }: ChosenDay, now: Date): Date => (isPast ? officeInstantOf(day, "12:00") : now)

/** Oldest first. On one day the current one is last: it is where the Opportunity stands. */
export function entriesOf(tx: Prisma.TransactionClient, opportunityId: string, kind: StageKind) {
  return tx.opportunityStageEntry.findMany({
    where: { opportunityId, kind },
    orderBy: [{ reachedOn: "asc" }, { isCurrent: "asc" }, { createdAt: "asc" }],
  })
}

export const stageFields = (kind: StageKind, stage: OpportunityStage | SalesStage) =>
  kind === "TECHNICAL" ? { technicalStage: stage as OpportunityStage } : { salesStage: stage as SalesStage }

/**
 * Makes `stage` the current one from `day`.
 *
 * A move cannot be dated before the stage it leaves. One exception: an
 * Opportunity entered today, whose work began last week, has only its opening
 * Technical entry, dated the day it was entered. That entry moves back, or the
 * real dates could never be saved. Nothing else ever moves: a sales stage has no
 * opening entry, so its only entry is a real, dated stage (review, 2026-12-21).
 */
export async function recordStage(
  tx: Prisma.TransactionClient,
  args: {
    opportunityId: string; kind: StageKind; stage: OpportunityStage | SalesStage; day: Date; createdBy: string
    /** The office day the Opportunity was entered. Given only for a Technical move. */
    openingDay?: Date
  }
): Promise<void> {
  const { opportunityId, kind, stage, day, createdBy, openingDay } = args
  const entries = await entriesOf(tx, opportunityId, kind)
  const current = entries.find((e) => e.isCurrent)
  if (current) {
    const tooEarly = day < current.reachedOn
    const isOpening = entries.length === 1 && openingDay !== undefined && current.reachedOn.getTime() === openingDay.getTime()
    if (tooEarly && !isOpening) throw new AppError(400, BEFORE_CURRENT)
    await tx.opportunityStageEntry.update({
      where: { id: current.id },
      data: { isCurrent: false, ...(tooEarly ? { reachedOn: day } : {}) },
    })
  }
  await tx.opportunityStageEntry.create({
    data: { opportunityId, kind, ...stageFields(kind, stage), reachedOn: day, isCurrent: true, createdBy },
  })
}

/** Back to "Not set". The path stays; nothing on it is where the Opportunity stands. */
export async function clearCurrent(tx: Prisma.TransactionClient, opportunityId: string, kind: StageKind): Promise<void> {
  await tx.opportunityStageEntry.updateMany({
    where: { opportunityId, kind, isCurrent: true },
    data: { isCurrent: false },
  })
}
