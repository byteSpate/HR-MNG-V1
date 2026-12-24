import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { isSalesAdmin, requireOpportunityAccess } from "../sales.access"
import type { DocumentLinkSummary } from "../sales.types"
import type { Prisma } from "../../../generated/prisma/client"
import { destroyAsset, resourceTypeOf, salesDocumentPublicId, signedDocumentUrl, uploadBuffer } from "../../media/media.service"
import { extensionOf } from "../../media/media.upload"
import type { AddDocumentFileBody, AddDocumentLinkBody, UpdateDocumentBody } from "./opportunity.validators"
import { lockOpportunity } from "./quote.write"

const NOT_FOUND = "That document does not exist, or is not yours"
const QUOTE_NOT_HERE = "That quote is not on this Opportunity. Reload the page and try again."

async function namesFor(userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map()
  const users = await prisma.user.findMany({
    where: { id: { in: [...new Set(userIds)] } },
    select: { id: true, displayName: true, employee: { select: { fullName: true } } },
  })
  return new Map(users.map((u) => [u.id, u.employee?.fullName ?? u.displayName ?? "Super Admin"]))
}

/**
 * A Costing and BOQ link may show what we pay suppliers, so only a Sales
 * Admin or Super Admin gets its address (owner, 2026-10-18). Everyone else
 * still sees that it exists, so nobody adds it twice.
 */
function present(row: any, names: Map<string, string>, actor: AccessTokenPayload): DocumentLinkSummary {
  const locked = row.kind === "COSTING_BOQ" && !isSalesAdmin(actor)
  return {
    id: row.id, opportunityId: row.opportunityId, name: row.name, url: locked ? null : row.url, stage: row.stage,
    file: row.publicId ? { name: row.fileName, format: row.fileFormat, bytes: row.fileBytes } : null,
    docType: row.docType ?? "OTHER", sharing: row.sharing ?? "INTERNAL",
    familyId: row.familyId ?? row.id, version: row.version ?? 1,
    kind: row.kind ?? "GENERAL", quoteId: row.quoteId ?? null, locked,
    createdBy: row.createdBy, createdByName: names.get(row.createdBy) ?? null,
    createdAt: row.createdAt.toISOString(),
    canRemove: row.createdBy === actor.sub || isSalesAdmin(actor),
  }
}

/** Every version of every file linked to this Opportunity, newest first. */
export async function listDocumentLinks(opportunityId: string, actor: AccessTokenPayload): Promise<DocumentLinkSummary[]> {
  await requireOpportunityAccess(opportunityId, actor)
  const rows = await prisma.opportunityDocumentLink.findMany({ where: { opportunityId }, orderBy: { createdAt: "desc" } })
  const names = await namesFor(rows.map((r) => r.createdBy))
  return rows.map((r) => present(r, names, actor))
}

const asClient = (tx: Prisma.TransactionClient) => tx as unknown as typeof prisma

/**
 * Where a new version goes. The first document becomes version 1 of its own
 * family the day a second one follows it, and every version is kept.
 */
async function versionOf(tx: Prisma.TransactionClient, opportunityId: string, previousId: string | undefined) {
  if (!previousId) return { familyId: null, version: 1, previous: null }
  const previous = await tx.opportunityDocumentLink.findFirst({ where: { id: previousId, opportunityId, kind: "GENERAL" } })
  if (!previous) throw new AppError(400, "That document is not on this Opportunity. Reload the page and try again.")
  const familyId = previous.familyId ?? previous.id
  if (!previous.familyId) await tx.opportunityDocumentLink.update({ where: { id: previous.id }, data: { familyId } })
  const newest = await tx.opportunityDocumentLink.aggregate({ where: { familyId }, _max: { version: true } })
  return { familyId, version: (newest._max.version ?? 1) + 1, previous }
}

/** A web address for a file kept outside the app (spec 2026-09-28 §1.5). */
export async function addDocumentLink(opportunityId: string, body: AddDocumentLinkBody, actor: AccessTokenPayload): Promise<DocumentLinkSummary> {
  return prisma.$transaction(async (tx) => {
    await requireOpportunityAccess(opportunityId, actor, asClient(tx))
    if (body.newVersionOf) await lockOpportunity(tx, opportunityId)
    const opp = await tx.opportunity.findFirst({ where: { id: opportunityId }, select: { stage: true } })
    const quoteId = body.quoteId ?? null
    if (quoteId) {
      const quote = await tx.opportunityQuote.findFirst({ where: { id: quoteId, opportunityId }, select: { id: true } })
      if (!quote) throw new AppError(400, QUOTE_NOT_HERE)
    }
    const kind = body.kind ?? "GENERAL"
    if (body.newVersionOf && kind !== "GENERAL") throw new AppError(400, "A costing link has no versions. Add it as a new link.")
    const { familyId, version, previous } = await versionOf(tx, opportunityId, body.newVersionOf)
    const row = await tx.opportunityDocumentLink.create({
      data: {
        opportunityId, name: body.name, url: body.url, stage: body.stage ?? opp!.stage, kind, quoteId, createdBy: actor.sub,
        familyId, version, docType: body.docType ?? previous?.docType, sharing: body.sharing ?? previous?.sharing,
      },
    })
    await writeAudit(tx, {
      entity: "OPPORTUNITY_DOCUMENT_LINK", entityId: row.id, action: "CREATE", changedBy: actor.sub,
      after: { opportunityId, name: row.name, url: row.url, stage: row.stage, kind, quoteId, version },
    })
    return present(row, await namesFor([actor.sub]), actor)
  })
}

/** The first bytes a real file of each kind has, so a renamed program is refused. */
const FIRST_BYTES: Record<string, string> = {
  pdf: "25504446", docx: "504b0304", xlsx: "504b0304", doc: "d0cf11e0", xls: "d0cf11e0", png: "89504e47", jpg: "ffd8ff", jpeg: "ffd8ff",
}

/**
 * A file kept in our own store (owner, 2026-12-24). It is uploaded before the
 * row is written, so a slow upload never holds the database, and taken back
 * out if the row cannot be written.
 */
export async function addDocumentFile(
  opportunityId: string, body: AddDocumentFileBody, file: { buffer: Buffer; originalname: string }, actor: AccessTokenPayload,
): Promise<DocumentLinkSummary> {
  await requireOpportunityAccess(opportunityId, actor)
  const format = extensionOf(file.originalname)
  if (!file.buffer.subarray(0, 4).toString("hex").startsWith(FIRST_BYTES[format] ?? "none")) {
    throw new AppError(400, `This file is not a real ${format.toUpperCase()} file. Open it, save it again, and try once more.`)
  }
  const { publicId, resourceType } = salesDocumentPublicId(opportunityId, file.originalname)
  const stored = await uploadBuffer(file.buffer, publicId, resourceType)
  try {
    return await prisma.$transaction(async (tx) => {
      await lockOpportunity(tx, opportunityId)
      await requireOpportunityAccess(opportunityId, actor, asClient(tx))
      const opp = await tx.opportunity.findFirst({ where: { id: opportunityId }, select: { stage: true } })
      const { familyId, version, previous } = await versionOf(tx, opportunityId, body.newVersionOf)
      const row = await tx.opportunityDocumentLink.create({
        data: {
          opportunityId, name: body.name, url: null, stage: opp!.stage, createdBy: actor.sub,
          publicId: stored.publicId, fileName: file.originalname.slice(-200), fileFormat: format, fileBytes: file.buffer.length,
          familyId, version, docType: body.docType ?? previous?.docType, sharing: body.sharing ?? previous?.sharing,
        },
      })
      await writeAudit(tx, {
        entity: "OPPORTUNITY_DOCUMENT_LINK", entityId: row.id, action: "CREATE", changedBy: actor.sub,
        after: { opportunityId, name: row.name, fileName: row.fileName, version },
      })
      return present(row, await namesFor([actor.sub]), actor)
    })
  } catch (err) {
    await destroyAsset(stored.publicId, resourceType)
    throw err
  }
}

async function documentFor(id: string, actor: AccessTokenPayload, client: typeof prisma = prisma) {
  const row = await client.opportunityDocumentLink.findUnique({ where: { id } })
  if (!row) throw new AppError(404, NOT_FOUND)
  await requireOpportunityAccess(row.opportunityId, actor, client)
  return row
}

/** An address for one file that stops working after five minutes. */
export async function openDocument(id: string, actor: AccessTokenPayload): Promise<{ url: string; expiresAt: string }> {
  const row = await documentFor(id, actor)
  if (!row.publicId || !row.fileFormat) throw new AppError(400, "This is a link, not a file. Open the link itself.")
  return signedDocumentUrl(row.publicId, row.fileFormat, resourceTypeOf(row.fileFormat))
}

/** Type and sharing belong to the document, so every version changes with it. */
export async function updateDocument(id: string, body: UpdateDocumentBody, actor: AccessTokenPayload): Promise<DocumentLinkSummary> {
  return prisma.$transaction(async (tx) => {
    const row = await documentFor(id, actor, asClient(tx))
    if (row.kind !== "GENERAL") throw new AppError(400, "A costing link has no type to change.")
    await tx.opportunityDocumentLink.updateMany({ where: row.familyId ? { familyId: row.familyId } : { id }, data: body })
    await writeAudit(tx, {
      entity: "OPPORTUNITY_DOCUMENT_LINK", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { docType: row.docType, sharing: row.sharing }, after: { ...body },
    })
    return present({ ...row, ...body }, await namesFor([row.createdBy]), actor)
  })
}

export async function removeDocumentLink(linkId: string, actor: AccessTokenPayload): Promise<void> {
  const removed = await prisma.$transaction(async (tx) => {
    const row = await documentFor(linkId, actor, asClient(tx))
    if (row.createdBy !== actor.sub && !isSalesAdmin(actor)) {
      throw new AppError(403, "Only the person who added this document, or a Sales Admin, can remove it.")
    }
    await tx.opportunityDocumentLink.delete({ where: { id: linkId } })
    await writeAudit(tx, {
      entity: "OPPORTUNITY_DOCUMENT_LINK", entityId: linkId, action: "DELETE", changedBy: actor.sub,
      before: { opportunityId: row.opportunityId, name: row.name, url: row.url, ...(row.fileName ? { fileName: row.fileName } : {}) },
    })
    return row
  })
  // After the row is really gone, so a failed save never loses the file.
  if (removed.publicId && removed.fileFormat) await destroyAsset(removed.publicId, resourceTypeOf(removed.fileFormat))
}
