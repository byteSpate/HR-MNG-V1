import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { LINKED, syncNeedFromChallengeIn } from "../opportunities/need"
import { canManageAccount, employeeIdFor, requireAccountAccess, requireAccountVisible } from "../sales.access"
import type { CreateChallengeBody, UpdateChallengeBody } from "./challenge.validators"

/**
 * A customer's current challenges (owner, 2026-12-31).
 *
 * Reading follows the account: anyone in the hub may read them, like its
 * contacts. The Opportunity on a challenge is a deal, so its name goes only to
 * people who may open the account's deals. Writing has the account's own write
 * gate. Changes are audited under the account, so its history shows them.
 */
export interface SalesChallengeView {
  id: string
  text: string
  createdByName: string | null
  createdAt: string
  solvedAt: string | null
  opportunity: { id: string; serial: string; name: string } | null
  /** True when a deal is linked but the reader may not open it. */
  opportunityHidden: boolean
}

export const CHALLENGE_NOT_FOUND = "That challenge does not exist, or was deleted. Load the page again."

const INCLUDE = { opportunity: { select: { id: true, serial: true, name: true } } } as const
type Row = Prisma.SalesChallengeGetPayload<{ include: typeof INCLUDE }>

async function namesOf(rows: Row[]): Promise<Map<string, string>> {
  const ids = [...new Set(rows.flatMap((r) => (r.createdBy ? [r.createdBy] : [])))]
  if (ids.length === 0) return new Map()
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, displayName: true, employee: { select: { fullName: true } } },
  })
  return new Map(users.flatMap((u) => {
    const name = u.employee?.fullName ?? u.displayName
    return name ? [[u.id, name] as const] : []
  }))
}

function present(row: Row, names: Map<string, string>, seesDeals: boolean): SalesChallengeView {
  return {
    id: row.id,
    text: row.text,
    createdByName: row.createdBy ? (names.get(row.createdBy) ?? null) : null,
    createdAt: row.createdAt.toISOString(),
    solvedAt: row.solvedAt?.toISOString() ?? null,
    opportunity: seesDeals ? row.opportunity : null,
    opportunityHidden: !seesDeals && row.opportunity !== null,
  }
}

export async function listChallenges(accountId: string, actor: AccessTokenPayload): Promise<SalesChallengeView[]> {
  await requireAccountVisible(accountId, actor)
  const [employeeId, account, rows] = await Promise.all([
    employeeIdFor(actor),
    prisma.salesAccount.findUniqueOrThrow({
      where: { id: accountId },
      select: { ownerEmployeeId: true, assignments: { select: { employeeId: true } } },
    }),
    prisma.salesChallenge.findMany({ where: { salesAccountId: accountId, deletedAt: null }, include: INCLUDE, orderBy: { createdAt: "desc" } }),
  ])
  const seesDeals = canManageAccount(actor, employeeId, account.ownerEmployeeId, account.assignments.map((a) => a.employeeId))
  const names = await namesOf(rows)
  // Open ones first, newest first in each half.
  const open = rows.filter((r) => !r.solvedAt)
  const solved = rows.filter((r) => r.solvedAt)
  return [...open, ...solved].map((row) => present(row, names, seesDeals))
}

/** The Opportunity must be on the same account: a problem at one customer is not solved by a sale to another. */
async function dealOn(tx: Prisma.TransactionClient, accountId: string, opportunityId: string) {
  const deal = await tx.opportunity.findUnique({ where: { id: opportunityId }, select: { salesAccountId: true } })
  if (!deal || deal.salesAccountId !== accountId) {
    throw new AppError(400, "That Opportunity is not on this account. Pick one from this account.")
  }
  return deal
}

const asClient = (tx: Prisma.TransactionClient) => tx as unknown as typeof prisma

export async function createChallenge(accountId: string, body: CreateChallengeBody, actor: AccessTokenPayload): Promise<SalesChallengeView> {
  const row = await prisma.$transaction(async (tx) => {
    await requireAccountAccess(accountId, actor, asClient(tx))
    const deal = body.opportunityId ? await dealOn(tx, accountId, body.opportunityId) : null
    const created = await tx.salesChallenge.create({
      data: { salesAccountId: accountId, text: body.text, opportunityId: body.opportunityId ?? null, createdBy: actor.sub },
      include: INCLUDE,
    })
    await writeAudit(tx, {
      entity: "SALES_ACCOUNT", entityId: accountId, action: "UPDATE", changedBy: actor.sub,
      after: { challenge: body.text, ...(deal ? { challengeOpportunity: LINKED } : {}) },
      note: "Challenge added",
    })
    await syncNeedFromChallengeIn(tx, created, actor.sub)
    return created
  })
  return present(row, await namesOf([row]), true)
}

/** The challenge, only if the caller may work its account. */
async function loadForWrite(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const row = await tx.salesChallenge.findFirst({ where: { id, deletedAt: null }, include: INCLUDE })
  if (!row) throw new AppError(404, CHALLENGE_NOT_FOUND)
  await requireAccountAccess(row.salesAccountId, actor, asClient(tx))
  return row
}

export async function updateChallenge(id: string, body: UpdateChallengeBody, actor: AccessTokenPayload): Promise<SalesChallengeView> {
  const row = await prisma.$transaction(async (tx) => {
    const current = await loadForWrite(tx, id, actor)
    const data: Prisma.SalesChallengeUncheckedUpdateInput = {}
    const before: Record<string, string | boolean | null> = {}
    const after: Record<string, string | boolean | null> = {}
    if (body.text !== undefined && body.text !== current.text) {
      data.text = body.text
      before.challenge = current.text
      after.challenge = body.text
    }
    if (body.opportunityId !== undefined && body.opportunityId !== current.opportunityId) {
      const deal = body.opportunityId ? await dealOn(tx, current.salesAccountId, body.opportunityId) : null
      data.opportunityId = body.opportunityId
      before.challengeOpportunity = current.opportunityId ? LINKED : null
      after.challengeOpportunity = deal ? LINKED : null
    }
    if (body.solved !== undefined && body.solved !== (current.solvedAt !== null)) {
      data.solvedAt = body.solved ? new Date() : null
      data.solvedBy = body.solved ? actor.sub : null
      before.challengeSolved = current.solvedAt ? "Yes" : "No"
      after.challengeSolved = body.solved ? "Yes" : "No"
    }
    if (Object.keys(data).length === 0) return current
    const updated = await tx.salesChallenge.update({ where: { id }, data, include: INCLUDE })
    await writeAudit(tx, {
      entity: "SALES_ACCOUNT", entityId: current.salesAccountId, action: "UPDATE", changedBy: actor.sub,
      before: before as Prisma.InputJsonObject, after: after as Prisma.InputJsonObject, note: `Challenge changed: ${current.text}`,
    })
    await syncNeedFromChallengeIn(tx, updated, actor.sub)
    return updated
  })
  return present(row, await namesOf([row]), true)
}

export async function deleteChallenge(id: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const current = await loadForWrite(tx, id, actor)
    const deleted = await tx.salesChallenge.update({ where: { id }, data: { deletedAt: new Date(), deletedBy: actor.sub } })
    await syncNeedFromChallengeIn(tx, deleted, actor.sub)
    await writeAudit(tx, {
      entity: "SALES_ACCOUNT", entityId: current.salesAccountId, action: "UPDATE", changedBy: actor.sub,
      before: { challenge: current.text }, after: { challenge: null }, note: "Challenge deleted",
    })
  })
}
