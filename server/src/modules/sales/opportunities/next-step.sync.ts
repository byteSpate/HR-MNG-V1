import type { Prisma } from "../../../generated/prisma/client"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly } from "../../../utils/dates"

/**
 * The next step of an Opportunity is one task (owner, 2027-01-02). The task is
 * the truth. `nextStep` and `nextStepDueOn` on the Opportunity are a copy, so
 * that lists can sort by them, and this file and `next-step.ts` are the only
 * writers.
 *
 * A closed task stays linked with the copy empty. That is what lets Undo and
 * "open again" bring the next step back.
 *
 * Lock order, for every writer: the Opportunity first, then its task.
 */

interface Copy {
  id: string
  nextStep: string | null
  nextStepDueOn: Date | null
}

export const dayText = (value: Date | null) => value && formatDateOnly(value)

/** Writes the copy and its History row, only when something is different. */
export async function writeCopy(
  tx: Prisma.TransactionClient,
  deal: Copy,
  next: { nextStep: string | null; nextStepDueOn: Date | null; nextStepTaskId?: string | null },
  changedBy: string,
  note?: string | null
): Promise<boolean> {
  const changed = deal.nextStep !== next.nextStep || deal.nextStepDueOn?.getTime() !== next.nextStepDueOn?.getTime()
  if (!changed && next.nextStepTaskId === undefined) return false
  await tx.opportunity.update({ where: { id: deal.id }, data: { ...next, ...(changed ? { lastActivityAt: new Date() } : {}) } })
  if (changed) {
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: deal.id, action: "UPDATE", changedBy,
      before: { nextStep: deal.nextStep, nextStepDueOn: dayText(deal.nextStepDueOn) },
      after: { nextStep: next.nextStep, nextStepDueOn: dayText(next.nextStepDueOn) },
      note: note ?? undefined,
    })
  }
  return changed
}

interface SyncTask {
  id: string
  title: string
  dueOn: Date
  status: string
  opportunityId: string | null
  deletedAt: Date | null
}

/** After any change to a task: the Opportunity it is the next step of says the same thing. */
export async function syncNextStepFromTaskIn(tx: Prisma.TransactionClient, task: SyncTask, changedBy: string): Promise<void> {
  const deal = await tx.opportunity.findUnique({
    where: { nextStepTaskId: task.id },
    select: { id: true, nextStep: true, nextStepDueOn: true },
  })
  if (!deal) return
  const empty = { nextStep: null, nextStepDueOn: null }
  if (task.opportunityId !== deal.id) {
    await writeCopy(tx, deal, { ...empty, nextStepTaskId: null }, changedBy, "The task was moved to something else")
  } else if (task.deletedAt) await writeCopy(tx, deal, empty, changedBy, "The task was deleted")
  else if (task.status === "DONE") await writeCopy(tx, deal, empty, changedBy, "The task was finished")
  else if (task.status === "CANCELLED") await writeCopy(tx, deal, empty, changedBy, "The task was cancelled")
  else await writeCopy(tx, deal, { nextStep: task.title, nextStepDueOn: task.dueOn }, changedBy)
}
