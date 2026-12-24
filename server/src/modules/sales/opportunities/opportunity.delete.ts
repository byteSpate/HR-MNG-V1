import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"
import { deleteProjectIn, isUntouched } from "../projects/project.make"
import { isSalesAdmin } from "../sales.access"
import { loadForWrite, STATUS_WORD } from "./opportunity.service"
import { lockOpportunity } from "./quote.write"

const HAS_MONEY = "This Opportunity has money recorded on it, so it cannot be deleted. Ask Finance for help."
const HAS_DELIVERY = "A product on this Opportunity is already delivered, so it cannot be deleted."
const HAS_DOCUMENTS = "This Opportunity has documents, so it cannot be deleted. To delete it, remove the documents first."
const HAS_WORK = "The project of this Opportunity already has work in it, so the Opportunity cannot be deleted."

/**
 * Every row that keeps money against a deal. Cancelled ones count too: they
 * are part of the books, and the database refuses to lose the deal they name.
 */
async function hasMoney(tx: Prisma.TransactionClient, opportunityId: string): Promise<boolean> {
  const where = { opportunityId }
  const counts = await Promise.all([
    tx.customerPo.count({ where }), tx.receipt.count({ where }), tx.supplierBill.count({ where }),
    tx.supplierPayment.count({ where }), tx.journalLine.count({ where }),
  ])
  return counts.some((n) => n > 0)
}

/**
 * Deletes an Opportunity added by mistake (owner, 2026-12-24), for example on
 * the wrong track. Anyone who works the account may delete an open one. Won,
 * Lost and Cancelled are final, and count in targets, so only a Sales Admin or
 * the Super Admin deletes those, the same people who may correct a status.
 *
 * It is a real delete. Products, quotes, stage dates and comments go with it.
 * Documents stop it (owner, 2026-12-24): somebody removes them on purpose first. Tasks and meetings are records of work people did, so
 * they stay on the account without the link. The audit row keeps what it was.
 */
export async function deleteOpportunity(id: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    // Held to the end, so nobody adds money to it between the checks and the delete.
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    if (current.status !== "ONGOING" && !isSalesAdmin(actor)) {
      throw new AppError(403, `This Opportunity is ${STATUS_WORD[current.status]}. Only a Sales Admin or the Super Admin can delete it.`)
    }
    if (current.handedOverTo) {
      throw new AppError(409, `This Opportunity was handed to the Software team as ${current.handedOverTo.serial}. Delete that Opportunity first.`)
    }
    if (await hasMoney(tx, id)) throw new AppError(409, HAS_MONEY)
    if (current.lines.some((line) => line.deliveredOn)) throw new AppError(409, HAS_DELIVERY)
    if (await tx.opportunityDocumentLink.count({ where: { opportunityId: id } }) > 0) throw new AppError(409, HAS_DOCUMENTS)
    if (current.project) {
      // On a deal that is not Won, this is an old cancelled project (see projectForWin).
      if (!await isUntouched(tx, current.project.id, current.status !== "WON")) throw new AppError(409, HAS_WORK)
      await deleteProjectIn(tx, current.project.id, actor)
    }

    // Comments name their record without a foreign key, so nothing else removes them.
    await tx.salesComment.deleteMany({ where: { entity: "OPPORTUNITY", entityId: id } })
    await tx.opportunity.delete({ where: { id } })

    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "DELETE", changedBy: actor.sub,
      before: {
        serial: current.serial, name: current.name, track: current.track, status: current.status, stage: current.stage,
        amount: current.amount?.toString() ?? null, salesAccountId: current.salesAccountId,
        ownerEmployeeId: current.ownerEmployeeId, products: current.lines.map((line) => line.product),
        project: current.project?.serial ?? null, handedOverFrom: current.handedOverFrom?.serial ?? null,
      },
    })
    // On the account, because the Opportunity's own Timeline is gone with it.
    await emitEvent(tx, {
      type: "sales.opportunity.deleted", entity: "SALES_ACCOUNT", entityId: current.salesAccountId,
      actorUserId: actor.sub, subjectEmployeeId: current.ownerEmployeeId, managerEmployeeId: null,
      title: `${current.serial} · ${current.name} deleted`, meta: current.salesAccount.name,
      href: `/accounts/${current.salesAccountId}`,
    })
  })
}
