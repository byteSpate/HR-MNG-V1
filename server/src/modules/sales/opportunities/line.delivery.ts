import { z } from "zod"
import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { officeDateOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { accountScopeFor, employeeIdFor } from "../sales.access"
import { realDay } from "../sales.primitives"
import { canManageDeal, INCLUDE } from "./opportunity.service"
import { presentLine, deliveryNames } from "./opportunity.present"
import { lockOpportunity } from "./quote.write"

export const deliverySchema = z.object({
  delivered: z.boolean().optional(),
  deliveredOn: realDay().optional(),
  warrantyEndsOn: realDay().nullable().optional(),
}).refine((body) => Object.keys(body).length > 0, "Nothing was changed.")

export async function updateDelivery(id: string, body: z.infer<typeof deliverySchema>, actor: AccessTokenPayload) {
  const today = officeDateOf(new Date())
  const day = body.deliveredOn ? new Date(body.deliveredOn) : today
  if (day > today) throw new AppError(400, "Delivery cannot be in the future.")
  const employeeId = await employeeIdFor(actor)
  const line = await prisma.$transaction(async (tx) => {
    const ref = await tx.opportunityLine.findFirst({
      where: { id, opportunity: { salesAccount: accountScopeFor(actor, employeeId) } },
      select: { opportunityId: true },
    })
    if (!ref) throw new AppError(404, "Product not found.")
    await lockOpportunity(tx, ref.opportunityId)
    const current = await tx.opportunityLine.findUnique({
      where: { id }, include: { opportunity: { select: { status: true, saleType: true, salesAccount: INCLUDE.salesAccount } } },
    })
    if (!current) throw new AppError(404, "Product not found.")
    if (!canManageDeal(current.opportunity, actor, employeeId)) throw new AppError(403, "You cannot change this sale.")
    if (current.opportunity.status !== "WON" || current.opportunity.saleType !== "PRODUCT") {
      throw new AppError(409, "Only a Won product sale can record deliveries.")
    }
    const data = {
      ...(body.delivered === false ? { deliveredOn: null, deliveredBy: null }
        : body.delivered || body.deliveredOn ? { deliveredOn: day, deliveredBy: actor.sub } : {}),
      ...(body.warrantyEndsOn !== undefined && { warrantyEndsOn: body.warrantyEndsOn ? new Date(body.warrantyEndsOn) : null }),
    }
    const updated = await tx.opportunityLine.update({ where: { id }, data, include: INCLUDE.lines.include })
    await writeAudit(tx, {
      entity: "OPPORTUNITY_LINE", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { deliveredOn: current.deliveredOn, deliveredBy: current.deliveredBy, warrantyEndsOn: current.warrantyEndsOn },
      after: { deliveredOn: updated.deliveredOn, deliveredBy: updated.deliveredBy, warrantyEndsOn: updated.warrantyEndsOn },
    })
    return updated
  })
  return presentLine(line, await deliveryNames([line]))
}
