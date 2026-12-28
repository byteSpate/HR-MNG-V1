/**
 * The one link between KPI and the target on the Sales overview. It only reads
 * Sales. A Sales target never moves a KPI target: HR sees the amount, and
 * decides (owner, 2026-12-27).
 *
 * The missed amount that Sales carries to the next quarter is left out here,
 * or a person could lose marks twice for one bad quarter.
 */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { writeAudit } from "../../utils/audit"
import { addDays, formatDateOnly, MS_PER_DAY, parseDateOnly } from "../../utils/dates"
import type { AccessTokenPayload } from "../auth/auth.types"
import { dec, round2, sum, toMoneyString, type Money } from "../payroll/payroll.money"
import { employeeIdFor } from "../sales/sales.access"
import { splitRange, type TargetRange } from "../sales/targets/target.plan"
import { targetRange } from "../sales/targets/target.service"
import { assertNotFinal, assertNotOwn, lockCard } from "./kpi.access"
import { addsMoney } from "./kpi.metrics"
import { full, NOT_FOUND, type FullScorecard } from "./kpi.present"

type Db = Prisma.TransactionClient | typeof prisma

interface Target {
  amount: Money
  range: TargetRange
}

const later = (a: string, b: string) => (a > b ? a : b)
const earlier = (a: string, b: string) => (a < b ? a : b)
/** Both days are included. 0 or less when they do not meet. */
const daysBetween = (from: string, to: string) =>
  Math.round((parseDateOnly(to).getTime() - parseDateOnly(from).getTime()) / MS_PER_DAY) + 1

/**
 * How much of a yearly target belongs to these days. It uses the same split
 * over the quarters as the Sales page, then takes the days of each quarter.
 * Null when the target covers none of the days.
 */
export function shareForDays({ amount, range }: Target, from: string, to: string): Money | null {
  const year = Number(range.from.slice(0, 4))
  const parts = splitRange(amount, range).flatMap((share, i) => {
    if (share === null) return []
    const first = later(range.from, formatDateOnly(new Date(Date.UTC(year, i * 3, 1))))
    const last = earlier(range.to, formatDateOnly(addDays(new Date(Date.UTC(year, i * 3 + 3, 1)), -1)))
    const days = daysBetween(later(first, from), earlier(last, to))
    return days > 0 ? [share.times(days).dividedBy(daysBetween(first, last))] : []
  })
  return parts.length === 0 ? null : round2(sum(parts))
}

/** The days of the period in each calendar year, because Sales sets one target for each year. */
function yearsOf(period: { startsOn: Date; endsOn: Date }) {
  const from = formatDateOnly(period.startsOn)
  const to = formatDateOnly(period.endsOn)
  const first = period.startsOn.getUTCFullYear()
  return Array.from({ length: period.endsOn.getUTCFullYear() - first + 1 }, (_, i) => ({
    year: first + i,
    from: later(from, `${first + i}-01-01`),
    to: earlier(to, `${first + i}-12-31`),
  }))
}

/** What a SALES_TARGET audit row keeps in `before`. */
interface SavedTarget {
  amount: string
  startDate: string
  endDate: string
}

/** The target as it was at `since`: what the first change after it replaced. */
async function targetAt(db: Db, targetId: string, since: Date, now: Target): Promise<Target | null> {
  const change = await db.auditLog.findFirst({
    where: { entity: "SALES_TARGET", entityId: targetId, changedAt: { gt: since } },
    orderBy: { changedAt: "asc" },
    select: { before: true },
  })
  if (!change) return now
  const before = change.before as unknown as SavedTarget | null
  return before && { amount: dec(before.amount), range: { from: before.startDate, to: before.endDate } }
}

const total = (parts: ReadonlyArray<Money | null>): string | null => {
  const known = parts.filter((part): part is Money => part !== null)
  return known.length === 0 ? null : toMoneyString(sum(known))
}

async function readLink(card: FullScorecard, db: Db) {
  const targets = await db.salesTarget.findMany({ where: { employeeId: card.employeeId } })
  // HR last saw the Sales target when they saved the KPIs, or chose to keep them.
  const seen = await db.auditLog.findFirst({
    where: { entity: "KPI_SCORECARD", entityId: card.id, action: { in: ["CREATE", "UPDATE", "KEEP_TARGET"] } },
    orderBy: { changedAt: "desc" },
    select: { changedAt: true },
  })

  const years: Array<{ year: number; from: string; to: string; yearlyTarget: string | null; amount: string | null }> = []
  const nowParts: Array<Money | null> = []
  const beforeParts: Array<Money | null> = []
  for (const { year, from, to } of yearsOf(card.period)) {
    const row = targets.find((target) => target.calendarYear === year)
    const now = row ? { amount: row.amount, range: targetRange(row) } : null
    const before = row && now && seen ? await targetAt(db, row.id, seen.changedAt, now) : now
    const share = now && shareForDays(now, from, to)
    nowParts.push(share)
    beforeParts.push(before && shareForDays(before, from, to))
    years.push({ year, from, to, yearlyTarget: now && toMoneyString(now.amount), amount: share && toMoneyString(share) })
  }

  const suggested = total(nowParts)
  const before = total(beforeParts)
  const lines = card.lines.filter((line) => addsMoney(line.metricKey))
  const isNews =
    !card.finalizedAt && lines.length > 0 && before !== suggested &&
    !lines.some((line) => line.target && toMoneyString(line.target) === suggested)
  return { suggested, years, changed: isNews ? { before, now: suggested } : null }
}

export async function salesTargetFor(scorecardId: string, actor: AccessTokenPayload) {
  const card = await prisma.kpiScorecard.findUnique({ where: { id: scorecardId }, include: full })
  if (!card) throw new AppError(404, NOT_FOUND)
  assertNotOwn(await employeeIdFor(actor), card.employeeId)
  return readLink(card, prisma)
}

/** HR saw that Sales changed its target, and leaves the KPI as it is. */
export async function keepTarget(scorecardId: string, now: string | null, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const card = await lockCard(tx, scorecardId)
    assertNotOwn(await employeeIdFor(actor, tx as typeof prisma), card.employeeId)
    assertNotFinal(card)
    const { changed } = await readLink(card, tx)
    if (!changed || changed.now !== now) {
      throw new AppError(409, "The Sales target changed again. Refresh the page and look at the new amount.")
    }
    await writeAudit(tx, {
      entity: "KPI_SCORECARD",
      entityId: card.id,
      action: "KEEP_TARGET",
      changedBy: actor.sub,
      before: { salesTarget: changed.before },
      after: { salesTarget: changed.now },
    })
  })
}
