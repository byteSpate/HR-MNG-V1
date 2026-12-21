import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { emitEvent } from "../../event/event.emit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import type { SalesContactSummary } from "../sales.types"
import type { CreateSalesContactBody, SetContactStatusBody, UpdateSalesContactBody } from "./account.validators"
import { requireAccountAccess, requireAccountVisible } from "../sales.access"
import { liveContact } from "../contacts/contact.live"

type ContactRow = {
  id: string
  salesAccountId: string
  name: string
  designation: string | null
  phone: string | null
  otherPhones: string[]
  email: string | null
  isPrimary: boolean
  isChampion: boolean
  isEconomicBuyer: boolean
  status: SalesContactSummary["status"]
  verifiedAt: Date | null
  note: string | null
  createdAt: Date
}

/**
 * `verifiedBy` is deliberately not here. It is a user id, and the panel that
 * shows contacts has no way to turn one into a name — publishing it would be
 * an opaque uuid on the screen. It stays in the row for the audit trail.
 */
function toSummary(contact: ContactRow): SalesContactSummary {
  return {
    id: contact.id,
    salesAccountId: contact.salesAccountId,
    name: contact.name,
    designation: contact.designation,
    phone: contact.phone,
    otherPhones: contact.otherPhones,
    email: contact.email,
    isPrimary: contact.isPrimary,
    isChampion: contact.isChampion,
    isEconomicBuyer: contact.isEconomicBuyer,
    status: contact.status,
    verifiedAt: contact.verifiedAt?.toISOString() ?? null,
    note: contact.note,
    createdAt: contact.createdAt.toISOString(),
  }
}

/**
 * Contacts are addressed by their own id, but permission lives on the
 * account, so every write here is a two-step: find the contact, then ask
 * whether the caller may see the account it belongs to.
 *
 * The contact is fetched before the account check rather than after, because
 * the account id is only knowable from the contact.
 */
async function requireContactAccess(contactId: string, actor: AccessTokenPayload) {
  const contact = await prisma.salesContact.findUnique({ where: { id: contactId } })
  if (!contact || contact.deletedAt) {
    throw new AppError(404, "That contact does not exist")
  }
  const { ownerEmployeeId } = await requireAccountAccess(contact.salesAccountId, actor)
  return { contact, ownerEmployeeId }
}

export async function listContacts(
  accountId: string,
  actor: AccessTokenPayload
): Promise<SalesContactSummary[]> {
  // A read, not a write: any Sales Hub member may see an account's contacts,
  // same as the account itself. Adding one stays owner/assignee/admin only.
  await requireAccountVisible(accountId, actor)
  const contacts = await prisma.salesContact.findMany({
    where: { salesAccountId: accountId, ...liveContact },
    // The primary is who you ring first, so it is who you read first.
    orderBy: [{ isPrimary: "desc" }, { name: "asc" }],
  })
  return contacts.map(toSummary)
}

export async function addContact(
  accountId: string,
  body: CreateSalesContactBody,
  actor: AccessTokenPayload
): Promise<SalesContactSummary> {
  await requireAccountAccess(accountId, actor)

  return prisma.$transaction(async (tx) => {
    // No `isPrimary` and no `status`: both fall to their schema defaults.
    // Promoting a contact and saying somebody reached them are separate acts
    // with their own audit rows, and doing either silently on create would
    // put a fact on the screen that nobody asserted.
    const contact = await tx.salesContact.create({
      data: {
        salesAccountId: accountId,
        name: body.name,
        designation: body.designation ?? null,
        phone: body.phone ?? null,
        otherPhones: body.otherPhones ?? [],
        email: body.email ?? null,
        note: body.note ?? null,
        isChampion: body.isChampion ?? false,
        isEconomicBuyer: body.isEconomicBuyer ?? false,
        createdBy: actor.sub,
      },
    })

    await writeAudit(tx, {
      entity: "SALES_CONTACT",
      entityId: contact.id,
      action: "CREATE",
      changedBy: actor.sub,
      after: {
        salesAccountId: accountId,
        name: contact.name,
        designation: contact.designation,
        phone: contact.phone,
        otherPhones: contact.otherPhones,
        email: contact.email,
        isChampion: contact.isChampion,
        isEconomicBuyer: contact.isEconomicBuyer,
      },
    })

    return toSummary(contact)
  })
}

/**
 * Editing a contact's own details: name, designation, phone, email, note.
 * Distinct from `setPrimaryContact` and `setContactStatus`, which each
 * change one specific fact and carry their own audit story — this is the
 * plain "fix the phone number" edit those two were never meant to cover.
 */
export async function updateContact(
  contactId: string,
  body: UpdateSalesContactBody,
  actor: AccessTokenPayload
): Promise<SalesContactSummary> {
  const { contact } = await requireContactAccess(contactId, actor)

  const next = {
    name: body.name ?? contact.name,
    designation: body.designation !== undefined ? body.designation : contact.designation,
    phone: body.phone !== undefined ? body.phone : contact.phone,
    otherPhones: body.otherPhones !== undefined ? body.otherPhones : contact.otherPhones,
    email: body.email !== undefined ? body.email : contact.email,
    note: body.note !== undefined ? body.note : contact.note,
    isChampion: body.isChampion ?? contact.isChampion,
    isEconomicBuyer: body.isEconomicBuyer ?? contact.isEconomicBuyer,
  }

  // Mirrors createSalesContactSchema's own rule: a contact nobody can
  // contact is just a name in a list. Checked here, not in the validator,
  // because only the merged result (existing row plus what actually
  // changed) can answer whether this edit would leave the contact
  // unreachable.
  if (!next.phone && next.otherPhones.length === 0 && !next.email) {
    throw new AppError(400, "Add a phone number or an email. A contact needs at least one way to reach them.")
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.salesContact.update({
      where: { id: contact.id },
      data: next,
    })

    await writeAudit(tx, {
      entity: "SALES_CONTACT",
      entityId: contact.id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: {
        name: contact.name,
        designation: contact.designation,
        phone: contact.phone,
        otherPhones: contact.otherPhones,
        email: contact.email,
        isChampion: contact.isChampion,
        isEconomicBuyer: contact.isEconomicBuyer,
      },
      after: {
        name: updated.name,
        designation: updated.designation,
        phone: updated.phone,
        otherPhones: updated.otherPhones,
        email: updated.email,
        isChampion: updated.isChampion,
        isEconomicBuyer: updated.isEconomicBuyer,
      },
    })

    return toSummary(updated)
  })
}

export async function setPrimaryContact(
  contactId: string,
  actor: AccessTokenPayload
): Promise<SalesContactSummary> {
  const { contact } = await requireContactAccess(contactId, actor)

  return prisma.$transaction(async (tx) => {
    // A transaction alone does not serialize two concurrent promotions on the
    // same account — without this lock, two transactions can each demote the
    // primary they saw and promote a different contact, leaving both marked
    // primary. Every primary-contact write for this account contends for the
    // same row lock, so the second one waits and sees what the first left.
    await tx.$queryRaw`SELECT id FROM "SalesAccount" WHERE id = ${contact.salesAccountId} FOR UPDATE`

    // Re-read after the lock: a concurrent request may have changed this
    // contact, or the account's primary, between the check above and here.
    const target = await tx.salesContact.findFirst({
      where: { id: contact.id, salesAccountId: contact.salesAccountId, ...liveContact },
    })
    if (!target) {
      throw new AppError(404, "That contact does not exist")
    }

    // Nothing to do, and nothing to audit. An audit row saying a contact was
    // promoted to a position it already held is noise in the one place that
    // has to stay readable.
    if (target.isPrimary) {
      return toSummary(target)
    }

    const previousPrimary = await tx.salesContact.findFirst({
      where: { salesAccountId: target.salesAccountId, isPrimary: true, ...liveContact },
    })

    // Demote first. Between these two statements the account momentarily has
    // no primary, which is a state the UI already handles; the other order
    // gives it two, which is a state nothing can resolve.
    if (previousPrimary) {
      await tx.salesContact.update({
        where: { id: previousPrimary.id },
        data: { isPrimary: false },
      })

      await writeAudit(tx, {
        entity: "SALES_CONTACT",
        entityId: previousPrimary.id,
        action: "UPDATE",
        changedBy: actor.sub,
        before: { isPrimary: true },
        after: { isPrimary: false },
        note: `${target.name} was selected as the primary contact`,
      })
    }

    const promoted = await tx.salesContact.update({
      where: { id: target.id },
      data: { isPrimary: true },
    })

    await writeAudit(tx, {
      entity: "SALES_CONTACT",
      entityId: target.id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: { isPrimary: false },
      after: { isPrimary: true },
    })

    return toSummary(promoted)
  })
}

export async function setContactStatus(
  contactId: string,
  body: SetContactStatusBody,
  actor: AccessTokenPayload
): Promise<SalesContactSummary> {
  const { contact, ownerEmployeeId } = await requireContactAccess(contactId, actor)

  if (contact.status === body.status) {
    return toSummary(contact)
  }

  const verified = body.status === "VERIFIED"

  return prisma.$transaction(async (tx) => {
    const updated = await tx.salesContact.update({
      where: { id: contact.id },
      data: {
        status: body.status,
        // Cleared on every status that is not VERIFIED. A stale stamp says
        // somebody reached this person, when the last attempt proved the
        // opposite.
        verifiedAt: verified ? new Date() : null,
        verifiedBy: verified ? actor.sub : null,
      },
    })

    await writeAudit(tx, {
      entity: "SALES_CONTACT",
      entityId: contact.id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: { status: contact.status },
      after: { status: body.status },
      note: body.note ?? null,
    })

    // Only verification goes on the Timeline. "We have a working number for
    // Mr Rahman" is the milestone; the three ways of not having one are
    // states of the contact, visible in the panel that lists them.
    if (verified) {
      await emitEvent(tx, {
        type: "sales.contact.verified",
        entity: "SALES_ACCOUNT",
        entityId: contact.salesAccountId,
        actorUserId: actor.sub,
        // The owner is answerable for the account, so a working number for it
        // is their news.
        subjectEmployeeId: ownerEmployeeId,
        // A verified phone number is not a fact about anybody's manager.
        managerEmployeeId: null,
        title: `${updated.name} verified`,
        meta: updated.designation ?? updated.phone ?? null,
        href: `/accounts/${contact.salesAccountId}`,
      })
    }

    return toSummary(updated)
  })
}

/**
 * Hides a contact. The row is kept, because an old meeting reads the name from
 * it. A deleted main contact is not replaced: somebody has to pick one.
 */
export async function deleteContact(contactId: string, actor: AccessTokenPayload): Promise<void> {
  const { contact } = await requireContactAccess(contactId, actor)

  await prisma.$transaction(async (tx) => {
    await tx.salesContact.update({
      where: { id: contact.id },
      data: { deletedAt: new Date(), deletedBy: actor.sub, isPrimary: false },
    })
    await writeAudit(tx, {
      entity: "SALES_CONTACT",
      entityId: contact.id,
      action: "DELETE",
      changedBy: actor.sub,
      before: { name: contact.name, isPrimary: contact.isPrimary },
    })
  })
}
