import type { Opportunity, Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { saveBriefIn } from "./brief"
import { setNeedIn } from "./need"
import { setNextStepIn } from "./next-step"
import { setContactsIn } from "./opportunity.contacts"
import type { CreateOpportunityBody } from "./opportunity.validators"

/** What the seller said on day one, saved with the Opportunity. If one part is refused, nothing is saved. */
export async function saveOpening(tx: Prisma.TransactionClient, deal: Opportunity, body: CreateOpportunityBody, actor: AccessTokenPayload): Promise<void> {
  await setNeedIn(tx, deal, body.need, actor)
  if (body.brief) await saveBriefIn(tx, deal, body.brief, actor.sub)
  if (body.contactIds?.length) await setContactsIn(tx, deal, body.contactIds, actor.sub)
  await setNextStepIn(tx, deal, body, actor)

  const items = body.items ?? []
  if (items.length === 0) return
  const isModule = deal.track === "SOFTWARE_DEVELOPMENT"
  const names = items.map((item) => item.name.toLowerCase())
  const twice = items.find((item, i) => names.indexOf(item.name.toLowerCase()) !== i)
  if (isModule && twice) throw new AppError(400, `${twice.name} is on the list two times. Take one off.`)
  await tx.opportunityLine.createMany({
    data: items.map((item, order) => ({ opportunityId: deal.id, product: item.name, description: item.description || null, quantity: isModule ? null : (item.quantity ?? 1), order })),
  })
  await writeAudit(tx, {
    entity: "OPPORTUNITY", entityId: deal.id, action: "UPDATE", changedBy: actor.sub,
    after: { [isModule ? "modulesAdded" : "productsAdded"]: items.map((item) => item.name) }, note: isModule ? "Modules added" : "Products added",
  })
}
