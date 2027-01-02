import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { liveContact } from "../contacts/contact.live"

export const CONTACT_NOT_HERE = "One of these people is not a contact of this account any more. Load the page again and choose."

/** The people on the customer's side of one Opportunity. A deleted contact is not shown. */
export const CONTACTS_INCLUDE = {
  where: { contact: liveContact },
  orderBy: { contact: { name: "asc" } },
  select: {
    contact: { select: { id: true, name: true, designation: true, phone: true, email: true, isChampion: true, isEconomicBuyer: true } },
  },
} as const satisfies Prisma.Opportunity$contactsArgs

/** Sets the whole list. Answers whether anything changed. */
export async function setContactsIn(
  tx: Prisma.TransactionClient, deal: { id: string; salesAccountId: string }, ids: string[], changedBy: string
): Promise<boolean> {
  const wanted = [...new Set(ids)]
  const [people, current] = await Promise.all([
    tx.salesContact.findMany({ where: { id: { in: wanted }, salesAccountId: deal.salesAccountId, ...liveContact }, select: { id: true, name: true } }),
    tx.opportunityContact.findMany({ where: { opportunityId: deal.id, contact: liveContact }, select: { contact: { select: { id: true, name: true } } } }),
  ])
  if (people.length !== wanted.length) throw new AppError(400, CONTACT_NOT_HERE)
  const before = current.map((row) => row.contact)
  if (before.length === people.length && before.every((c) => wanted.includes(c.id))) return false
  await tx.opportunityContact.deleteMany({ where: { opportunityId: deal.id } })
  await tx.opportunityContact.createMany({ data: wanted.map((contactId) => ({ opportunityId: deal.id, contactId })) })
  const names = (list: { name: string }[]) => list.map((c) => c.name).sort()
  await writeAudit(tx, {
    entity: "OPPORTUNITY", entityId: deal.id, action: "UPDATE", changedBy,
    before: { contacts: names(before) }, after: { contacts: names(people) },
  })
  return true
}
