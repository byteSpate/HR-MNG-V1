import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { employeeIdFor, isSalesAdmin, ownedScopeFor } from "../sales.access"
import { requestRemovalIn, ROW_INCLUDE } from "./collaborator.changes"

export type RemovalStatus = "PENDING" | "APPROVED" | "REFUSED" | "CANCELLED"

export interface RemovalRequestRow {
  id: string
  salesAccountId: string
  accountName: string
  employeeId: string
  employeeName: string
  requestedByName: string | null
  /** Only the person who asked can cancel a request. */
  requestedByMe: boolean
  status: RemovalStatus
  refusalReason: string | null
  createdAt: string
  decidedAt: string | null
}

export const REQUEST_ALREADY_DECIDED = "This request has already been decided."

type RowWithNames = {
  id: string
  salesAccountId: string
  employeeId: string
  requestedBy: string
  status: RemovalStatus
  refusalReason: string | null
  decidedAt: Date | null
  createdAt: Date
  salesAccount: { name: string }
  employee: { fullName: string }
}

export async function namesOf(userIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(userIds)]
  if (unique.length === 0) return new Map()
  const users = await prisma.user.findMany({
    where: { id: { in: unique } },
    select: { id: true, displayName: true, email: true, employee: { select: { fullName: true } } },
  })
  return new Map(users.map((u) => [u.id, u.employee?.fullName ?? u.displayName ?? u.email]))
}

export function presentRemoval(row: RowWithNames, names: Map<string, string>, actorSub: string): RemovalRequestRow {
  return {
    id: row.id,
    salesAccountId: row.salesAccountId,
    accountName: row.salesAccount.name,
    employeeId: row.employeeId,
    employeeName: row.employee.fullName,
    requestedByName: names.get(row.requestedBy) ?? null,
    requestedByMe: row.requestedBy === actorSub,
    status: row.status,
    refusalReason: row.refusalReason,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
  }
}

/** Asks for one person to be removed, on its own. The rules are in `collaborator.changes.ts`. */
export async function requestRemoval(
  accountId: string,
  body: { employeeId: string },
  actor: AccessTokenPayload
): Promise<RemovalRequestRow> {
  const actorEmployeeId = await employeeIdFor(actor)
  const { request } = await prisma.$transaction((tx) =>
    requestRemovalIn(tx, accountId, body.employeeId, actor, actorEmployeeId)
  )
  return presentRemoval(request as unknown as RowWithNames, await namesOf([request.requestedBy]), actor.sub)
}

/** The person who asked can take the request back while it is waiting. */
export async function cancelRemoval(id: string, actor: AccessTokenPayload): Promise<RemovalRequestRow> {
  const row = await prisma.$transaction(async (tx) => {
    const current = await tx.salesCollaboratorRemoval.findUnique({ where: { id }, include: ROW_INCLUDE })
    if (!current) throw new AppError(404, "That request does not exist.")
    if (current.requestedBy !== actor.sub) throw new AppError(403, "Only the person who asked can cancel this request.")
    if (current.status !== "PENDING") throw new AppError(409, REQUEST_ALREADY_DECIDED)

    const updated = await tx.salesCollaboratorRemoval.update({
      where: { id },
      data: { status: "CANCELLED", decidedBy: actor.sub, decidedAt: new Date() },
      include: ROW_INCLUDE,
    })
    await writeAudit(tx, {
      entity: "SALES_COLLABORATOR_REMOVAL",
      entityId: id,
      action: "CANCEL",
      changedBy: actor.sub,
      before: { status: "PENDING" },
      after: { status: "CANCELLED" },
    })
    return updated
  })
  return presentRemoval(row as unknown as RowWithNames, await namesOf([row.requestedBy]), actor.sub)
}

/**
 * A Sales Admin reads every request. A Sales User reads only the ones on Sales
 * Accounts they own or collaborate on, so they can see what became of what they asked.
 */
export async function listRemovals(
  query: { accountId?: string; status?: RemovalStatus },
  actor: AccessTokenPayload
): Promise<RemovalRequestRow[]> {
  const where: Prisma.SalesCollaboratorRemovalWhereInput = {
    ...(query.accountId ? { salesAccountId: query.accountId } : {}),
    ...(query.status ? { status: query.status } : {}),
  }
  if (!isSalesAdmin(actor)) {
    const own = await employeeIdFor(actor)
    if (!own) return []
    where.salesAccount = ownedScopeFor(own)
  }

  const rows = await prisma.salesCollaboratorRemoval.findMany({
    where,
    include: ROW_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 200,
  })
  const names = await namesOf(rows.map((r) => r.requestedBy))
  return rows.map((r) => presentRemoval(r as unknown as RowWithNames, names, actor.sub))
}
