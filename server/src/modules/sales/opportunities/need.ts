import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"

/**
 * What the customer needs (owner, 2027-01-02). The account's challenge, the
 * Funnel's Use case and "Needed for" on the Opportunity are one fact.
 *
 * The linked challenge is the truth, and `useCase` is a copy of its words. Words
 * saved before 2027 have no challenge, and are changed on their own. This file
 * is the only writer of `useCase` and `needChallengeId`. It also keeps the
 * account's side of the link, `SalesChallenge.opportunityId`.
 */
export interface NeedDeal {
  id: string
  serial: string
  salesAccountId: string
  ownerEmployeeId: string
  useCase: string | null
  needChallengeId: string | null
}

export type NeedInput =
  | { challengeId: string }
  /** `asNew` writes another challenge. Without it, the words that are there are changed. */
  | { text: string; asNew?: boolean }
  | { clear: true }

export const NEED_NOT_HERE = "That challenge is not on this account, or was deleted. Choose another one."

/** The account's history is open to the whole Sales Hub, so it never names the Opportunity. */
export const LINKED = "An Opportunity on this account"

async function saveNeed(
  tx: Prisma.TransactionClient, deal: NeedDeal, next: { useCase: string | null; needChallengeId: string | null }, changedBy: string, note?: string | null
) {
  const isNew = next.useCase !== deal.useCase
  await tx.opportunity.update({ where: { id: deal.id }, data: { ...next, ...(isNew ? { lastActivityAt: new Date() } : {}) } })
  if (!isNew) return
  await writeAudit(tx, {
    entity: "OPPORTUNITY", entityId: deal.id, action: "UPDATE", changedBy,
    before: { useCase: deal.useCase }, after: { useCase: next.useCase }, note: note ?? undefined,
  })
}

const accountAudit = (tx: Prisma.TransactionClient, deal: NeedDeal, changedBy: string, before: object | undefined, after: object, note: string) =>
  writeAudit(tx, {
    entity: "SALES_ACCOUNT", entityId: deal.salesAccountId, action: "UPDATE", changedBy,
    before: before as Prisma.InputJsonObject | undefined, after: after as Prisma.InputJsonObject, note,
  })

/** The caller has locked the Opportunity and checked that the person may change it. */
export async function setNeedIn(
  tx: Prisma.TransactionClient, deal: NeedDeal, input: NeedInput, actor: AccessTokenPayload, note?: string | null
): Promise<void> {
  const unlinkOld = async () => {
    if (!deal.needChallengeId) return
    await tx.salesChallenge.update({ where: { id: deal.needChallengeId }, data: { opportunityId: null } })
  }

  if ("clear" in input) {
    await unlinkOld()
    await saveNeed(tx, deal, { useCase: null, needChallengeId: null }, actor.sub, note)
  } else if ("challengeId" in input) {
    if (input.challengeId === deal.needChallengeId) return
    const challenge = await tx.salesChallenge.findFirst({
      where: { id: input.challengeId, salesAccountId: deal.salesAccountId, deletedAt: null },
      include: { opportunity: { select: { id: true, name: true } } },
    })
    if (!challenge) throw new AppError(400, NEED_NOT_HERE)
    if (challenge.opportunity && challenge.opportunity.id !== deal.id) {
      throw new AppError(409, `This challenge is already linked to ${challenge.opportunity.name}. Choose another one, or write a new one.`)
    }
    await unlinkOld()
    await tx.salesChallenge.update({ where: { id: challenge.id }, data: { opportunityId: deal.id } })
    await saveNeed(tx, deal, { useCase: challenge.text, needChallengeId: challenge.id }, actor.sub, note)
    await accountAudit(tx, deal, actor.sub, { challengeOpportunity: null }, { challengeOpportunity: LINKED }, `Challenge changed: ${challenge.text}`)
  } else if (input.asNew || (!deal.useCase && !deal.needChallengeId)) {
    await unlinkOld()
    const made = await tx.salesChallenge.create({
      data: { salesAccountId: deal.salesAccountId, text: input.text, opportunityId: deal.id, createdBy: actor.sub },
    })
    await saveNeed(tx, deal, { useCase: input.text, needChallengeId: made.id }, actor.sub, note)
    await accountAudit(tx, deal, actor.sub, undefined, { challenge: input.text, challengeOpportunity: LINKED }, "Challenge added")
  } else {
    if (input.text === deal.useCase) return
    if (deal.needChallengeId) {
      await tx.salesChallenge.update({ where: { id: deal.needChallengeId }, data: { text: input.text } })
      await accountAudit(tx, deal, actor.sub, { challenge: deal.useCase }, { challenge: input.text }, `Challenge changed: ${deal.useCase}`)
    }
    await saveNeed(tx, deal, { useCase: input.text, needChallengeId: deal.needChallengeId }, actor.sub, note)
  }

  await emitEvent(tx, {
    type: "sales.funnel.cell_changed", entity: "OPPORTUNITY", entityId: deal.id,
    actorUserId: actor.sub, subjectEmployeeId: deal.ownerEmployeeId, managerEmployeeId: null,
    title: `${deal.serial} needed for changed`, meta: null, href: `/opportunities/${deal.id}`,
  })
}

interface ChangedChallenge {
  id: string
  text: string
  opportunityId: string | null
  deletedAt: Date | null
}

/** After a challenge changed on the account: the Opportunity it is for says the same. */
export async function syncNeedFromChallengeIn(tx: Prisma.TransactionClient, challenge: ChangedChallenge, changedBy: string): Promise<void> {
  const holder = await tx.opportunity.findUnique({ where: { needChallengeId: challenge.id } })
  const isGone = challenge.deletedAt !== null
  if (holder && (isGone || challenge.opportunityId !== holder.id)) {
    // The words stay: somebody may still be working to them.
    await saveNeed(tx, holder, { useCase: holder.useCase, needChallengeId: null }, changedBy)
  } else if (holder) {
    await saveNeed(tx, holder, { useCase: challenge.text, needChallengeId: challenge.id }, changedBy)
    return
  }
  if (isGone || !challenge.opportunityId) return
  const deal = await tx.opportunity.findUniqueOrThrow({ where: { id: challenge.opportunityId } })
  // One that already says what it is for keeps its words. The challenge still shows as linked.
  if (deal.useCase || deal.needChallengeId) return
  await saveNeed(tx, deal, { useCase: challenge.text, needChallengeId: challenge.id }, changedBy)
}
