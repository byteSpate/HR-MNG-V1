import { copyDeliveries, createProjectIn, deleteProjectIn, dropCopiedDeliveries, isUntouched, projectForWin } from "../projects/project.make"
import { saleTypeFor } from "./sale-type"
import prisma from "../../../config/prisma"
import type { Prisma, SalesStage } from "../../../generated/prisma/client"
import { lastSalesStageFor } from "../sales.stages"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"
import { ensureCustomerForAccount } from "../../customer/customer.link"
import { employeeIdFor, isSalesAdmin } from "../sales.access"
import { canDo, PERMISSION_OFF_MESSAGE } from "../sales.permissions"
import { canManageDeal, INCLUDE, loadForWrite, STATUS_WORD, supplierRuleApplies } from "./opportunity.service"
import { officeDateOf } from "../../attendance/attendance.time"
import { closedAtFor, recordWonStage, undoWonStage } from "./closed-date"
import { lockOpportunity } from "./quote.write"
import { presentOpportunity } from "./opportunity.present"
import type { CorrectOpportunityStatusBody } from "./opportunity.validators"

export const MONEY_OR_PROJECT =
  "This sale has work or money recorded on it, so its status cannot be changed. Ask Finance for help."
export const PROJECT_HAS_WORK = "This project already has work in it, so it cannot become a product sale."

export async function hasMoneyOrLiveProject(tx: Prisma.TransactionClient, opportunityId: string, projectId?: string): Promise<boolean> {
  const [pos, bills] = await Promise.all([
    tx.customerPo.count({ where: { opportunityId, status: { not: "CANCELLED" } } }),
    tx.supplierBill.count({ where: { opportunityId } }),
  ])
  return pos > 0 || bills > 0 || (!!projectId && !await isUntouched(tx, projectId))
}

/**
 * Fixing a status set by mistake (spec 2026-09-28 §1.4). Won, Lost and
 * Cancelled are final for everyone on the normal route; this is the one way
 * back, for a Sales Admin or the Super Admin, with a reason kept in History.
 */
export async function correctOpportunityStatus(id: string, body: CorrectOpportunityStatusBody, actor: AccessTokenPayload) {
  if (!isSalesAdmin(actor)) throw new AppError(403, "Only a Sales Admin or the Super Admin can correct a status.")
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    if (current.status === "ONGOING") {
      throw new AppError(409, "This Opportunity is still open. Use Mark Won, Mark Lost or Mark Cancelled.")
    }
    const saleType = saleTypeFor(current.track, body)
    if (current.status === body.status) return presentOpportunity(current)
    // A project team member can untick Done but cannot erase the original delivery.
    // Only a Won deal's project is live. A project on any other deal is an
    // old cancelled one, kept by the rules before part 2 (see projectForWin).
    const liveProject = current.status === "WON" ? current.project : null
    if (current.lines.some(line => line.deliveredOn) || await hasMoneyOrLiveProject(tx, id, liveProject?.id)) {
      throw new AppError(409, MONEY_OR_PROJECT)
    }
    if (liveProject) await deleteProjectIn(tx, liveProject.id, actor)
    if (body.status === "WON" && supplierRuleApplies(current.track)) {
      const missing = current.lines.filter((l) => !l.supplierId).map((l) => l.product)
      if (missing.length > 0) {
        throw new AppError(400, `Pick a supplier for every product before marking this Opportunity won. Missing: ${missing.join(", ")}.`)
      }
    }
    const reason = body.reason.trim()
    const now = new Date()
    // Closed to closed keeps the day it really closed, unless a day is given.
    const closed = body.status === "ONGOING" || (body.closedOn === undefined && current.closedAt)
      ? null : closedAtFor(body.closedOn, actor, now)
    const data: Prisma.OpportunityUpdateInput = {
      saleType, status: body.status,
      lastActivityAt: now,
      statusReason: body.status === "LOST" || body.status === "CANCELLED" ? reason : null,
      ...(body.status === "ONGOING" ? { closedAt: null } : closed ? { closedAt: closed.at } : {}),
      // Credit is stamped once and never moves (CONTEXT.md, Credit).
      ...(body.status === "WON" && current.wonByEmployeeId === null
        ? { wonBy: { connect: { id: current.ownerEmployeeId } } } : {}),
    }
    // Won sets the last sales stage (spec 2026-11-05), so taking Won back must
    // take that back too. History holds the stage the deal had before it was Won.
    const salesChange: { before?: Record<string, unknown>; after?: Record<string, unknown> } = {}
    if (body.status === "WON") {
      data.salesStage = lastSalesStageFor(current.track)
      await recordWonStage(tx, current, closed?.day ?? officeDateOf(current.closedAt!), actor.sub)
      salesChange.before = { salesStage: current.salesStage ?? null }
      salesChange.after = { salesStage: data.salesStage }
    } else if (current.status === "WON") {
      const rows = await tx.auditLog.findMany({
        where: { entity: "OPPORTUNITY", entityId: id }, orderBy: { changedAt: "desc" }, take: 100,
      })
      const wonRow = rows.find((row) => {
        const after = (row.after ?? {}) as Record<string, unknown>
        const before = (row.before ?? {}) as Record<string, unknown>
        return after.status === "WON" && "salesStage" in before
      })
      if (wonRow) {
        const restored = ((wonRow.before ?? {}) as Record<string, unknown>).salesStage ?? null
        data.salesStage = restored as SalesStage | null
        await undoWonStage(tx, current, restored as SalesStage | null)
        salesChange.before = { salesStage: current.salesStage ?? null }
        salesChange.after = { salesStage: restored }
      }
    }
    const updated = await tx.opportunity.update({ where: { id }, data, include: INCLUDE })
    if (body.status === "WON") updated.project = await projectForWin(tx, current, saleType, actor)
    if (body.status === "WON") await ensureCustomerForAccount(tx, current.salesAccountId, "skip-on-conflict", actor.sub)
    // History shows every field it is given, so the type goes in only when it changed.
    const typeChange = current.saleType === saleType ? {} : { before: { saleType: current.saleType }, after: { saleType } }
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { status: current.status, ...typeChange.before, ...salesChange.before } as Prisma.InputJsonObject,
      after: { status: body.status, ...typeChange.after, ...salesChange.after, ...(body.closedOn && closed ? { closedOn: body.closedOn } : {}) } as Prisma.InputJsonObject,
      note: liveProject ? `Removed project ${liveProject.serial}. Corrected: ${reason}` : `Corrected: ${reason}`,
    })
    await emitEvent(tx, {
      type: "sales.opportunity.status_corrected", entity: "OPPORTUNITY", entityId: id,
      actorUserId: actor.sub, subjectEmployeeId: current.ownerEmployeeId, managerEmployeeId: null,
      title: `${current.serial} corrected from ${STATUS_WORD[current.status]} to ${STATUS_WORD[body.status]}`,
      meta: reason, href: `/opportunities/${id}`,
    })
    return presentOpportunity(updated)
  })
}

export async function changeSaleType(id: string, saleType: "PRODUCT" | "PROJECT", actor: AccessTokenPayload) {
  return prisma.$transaction(async tx => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    if (!canManageDeal(current, actor, await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "You cannot change this sale.")
    }
    if (current.status !== "WON") throw new AppError(409, "Only a Won sale can have a sale type.")
    saleTypeFor(current.track, { status: current.status, saleType })
    if (current.saleType === saleType) return presentOpportunity(current)

    if (saleType === "PROJECT") {
      if (!await canDo(actor, "project.start")) throw new AppError(403, PERMISSION_OFF_MESSAGE)
      const project = await createProjectIn(tx, current, actor)
      await copyDeliveries(tx, project.id, current.lines)
    } else if (current.project) {
      // Rolled back with everything else if the project turns out to have work.
      await dropCopiedDeliveries(tx, current.project.id, current.lines)
      if (!await isUntouched(tx, current.project.id)) throw new AppError(409, PROJECT_HAS_WORK)
      await deleteProjectIn(tx, current.project.id, actor)
    }

    const updated = await tx.opportunity.update({ where: { id }, data: { saleType }, include: INCLUDE })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { saleType: current.saleType }, after: { saleType },
      note: current.project ? `Removed project ${current.project.serial}.` : null,
    })
    return presentOpportunity(updated)
  })
}
