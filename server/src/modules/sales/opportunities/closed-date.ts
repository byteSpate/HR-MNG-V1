import { env } from "../../../config/env"
import prisma from "../../../config/prisma"
import type { Prisma, SalesStage, SalesTrack } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { isSalesLead } from "../sales.access"
import { lastSalesStageFor } from "../sales.stages"
import { INCLUDE, loadForWrite } from "./opportunity.service"
import { presentOpportunity } from "./opportunity.present"
import type { ChangeClosedDateBody } from "./opportunity.validators"
import { lockOpportunity } from "./quote.write"
import { chosenDay, entriesOf, momentOf, recordStage } from "./stage.entries"

/**
 * The day an Opportunity was really Won, Lost or Cancelled (owner, 2026-12-20).
 * The Won day decides which quarter a sale counts in, so only a Sales Admin may
 * pick a past one.
 */

export const MAY_NOT_BACKDATE_CLOSE = "Only a Sales Manager or a Sales Admin can pick a past date here. You can save it with today's date."
export const FUTURE_CLOSE = "This date cannot be in the future."
export const WON_BEFORE_STAGE = "The Won date is before the date of the current sales stage. Change that stage date first."
export const MONEY_BEFORE_START =
  "This Opportunity already has a customer PO or a supplier bill, so its Won date cannot be before this app started."
const STILL_OPEN = "This Opportunity is still open, so it has no closing date to change."

export function closedAtFor(raw: string | undefined, actor: AccessTokenPayload, now: Date): { at: Date; day: Date } {
  const chosen = chosenDay(raw, now, FUTURE_CLOSE)
  if (chosen.isPast && !isSalesLead(actor)) throw new AppError(403, MAY_NOT_BACKDATE_CLOSE)
  return { at: momentOf(chosen, now), day: chosen.day }
}

type Deal = { id: string; track: SalesTrack; salesStage: SalesStage | null }

/** Won means the customer has ordered, so it is the last sales stage, from the Won day. */
export async function recordWonStage(tx: Prisma.TransactionClient, deal: Deal, day: Date, createdBy: string): Promise<void> {
  const last = lastSalesStageFor(deal.track)
  const entries = await entriesOf(tx, deal.id, "SALES")
  const current = entries.find((e) => e.isCurrent)
  if (current && day < current.reachedOn) throw new AppError(400, WON_BEFORE_STAGE)
  if (current && deal.salesStage === last) return
  await recordStage(tx, { opportunityId: deal.id, kind: "SALES", stage: last, day, createdBy })
}

/**
 * Takes back the entry Won made, and makes the stage it had before current
 * again, on its own old day. A last stage somebody had already set stays.
 */
export async function undoWonStage(tx: Prisma.TransactionClient, deal: Deal, restored: SalesStage | null): Promise<void> {
  const last = lastSalesStageFor(deal.track)
  if (restored === last) return
  const entries = await entriesOf(tx, deal.id, "SALES")
  const won = entries.find((e) => e.isCurrent && e.salesStage === last)
  if (won) await tx.opportunityStageEntry.delete({ where: { id: won.id } })
  const earlier = entries.filter((e) => e !== won && e.salesStage === restored).pop()
  if (restored !== null && earlier) await tx.opportunityStageEntry.update({ where: { id: earlier.id }, data: { isCurrent: true } })
}

/** Corrects the day of a closed Opportunity. Who gets the credit does not change. */
export async function changeClosedDate(id: string, body: ChangeClosedDateBody, actor: AccessTokenPayload) {
  if (!isSalesLead(actor)) throw new AppError(403, "Only a Sales Manager or a Sales Admin can change this date.")
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    if (current.status === "ONGOING" || !current.closedAt) throw new AppError(409, STILL_OPEN)
    const { at, day } = closedAtFor(body.closedOn, actor, new Date())
    const oldDay = officeDateOf(current.closedAt)
    if (day.getTime() === oldDay.getTime()) return presentOpportunity(current)

    if (current.status === "WON") {
      // Money is recorded only on a sale Won on or after go-live. Moving the day
      // back past it would leave a PO or a bill on a sale that may have none.
      if (formatDateOnly(day) < env.SALES_GO_LIVE) {
        const [pos, bills] = await Promise.all([
          tx.customerPo.count({ where: { opportunityId: id, status: { not: "CANCELLED" } } }),
          tx.supplierBill.count({ where: { opportunityId: id } }),
        ])
        if (pos + bills > 0) throw new AppError(409, MONEY_BEFORE_START)
      }
      const entries = await entriesOf(tx, id, "SALES")
      const at = entries.findIndex((e) => e.isCurrent)
      if (at > 0 && day < entries[at - 1].reachedOn) throw new AppError(400, WON_BEFORE_STAGE)
      const won = entries[at]
      if (won && won.salesStage === lastSalesStageFor(current.track) && won.reachedOn.getTime() === oldDay.getTime()) {
        await tx.opportunityStageEntry.update({ where: { id: won.id }, data: { reachedOn: day } })
      }
    }

    const updated = await tx.opportunity.update({ where: { id }, data: { closedAt: at, lastActivityAt: new Date() }, include: INCLUDE })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { closedOn: formatDateOnly(oldDay) }, after: { closedOn: formatDateOnly(day) }, note: body.reason,
    })
    return presentOpportunity(updated)
  })
}
