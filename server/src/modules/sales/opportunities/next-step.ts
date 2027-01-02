import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"
import { liveTask } from "../tasks/task.live"
import { createTaskIn, setTaskStatusIn, TASK_INCLUDE } from "../tasks/task.service"
import { writeCopy } from "./next-step.sync"

/** What these functions need of the Opportunity. The caller has locked and checked it. */
export interface StepDeal {
  id: string
  serial: string
  salesAccountId: string
  ownerEmployeeId: string
  nextStep: string | null
  nextStepDueOn: Date | null
  nextStepTaskId: string | null
}

export const STEP_NEEDS_DAY = "Choose a day for the next step, so it can show in Tasks."
export const STEP_NEEDS_WORDS = "Write what the next step is."
export const NO_STEP = "There is no next step to finish."
const TITLE_LIMIT = 180

function dayOf(value: string): Date {
  try {
    return parseDateOnly(value)
  } catch {
    throw new AppError(400, "Choose a real date for the next step.")
  }
}

/** The task behind the next step, while it is still to be done. */
const openTask = (tx: Prisma.TransactionClient, deal: StepDeal) =>
  deal.nextStepTaskId
    ? tx.salesTask.findFirst({ where: { ...liveTask, id: deal.nextStepTaskId, status: "PENDING" }, include: TASK_INCLUDE })
    : null

/** Makes an existing task the next step. The step before it stays open in Tasks. */
export async function linkNextStepIn(
  tx: Prisma.TransactionClient, deal: StepDeal, task: { id: string; title: string; dueOn: Date }, actor: AccessTokenPayload, note?: string | null
): Promise<void> {
  await writeCopy(tx, deal, { nextStep: task.title, nextStepDueOn: task.dueOn, nextStepTaskId: task.id }, actor.sub, note)
}

export interface StepInput {
  nextStep?: string | null
  nextStepDueOn?: string | null
  /** EDIT changes the job that is there. REPLACE starts another and leaves the old one in Tasks. */
  mode?: "EDIT" | "REPLACE"
}

/**
 * Writes the next step. There is one job: the first save makes the task, for the
 * Opportunity's owner, and later saves change that same task.
 */
export async function setNextStepIn(
  tx: Prisma.TransactionClient, deal: StepDeal, input: StepInput, actor: AccessTokenPayload, note?: string | null
): Promise<void> {
  const title = input.nextStep === undefined ? deal.nextStep : input.nextStep || null
  const dueOn = input.nextStepDueOn === undefined ? deal.nextStepDueOn : input.nextStepDueOn ? dayOf(input.nextStepDueOn) : null
  if (!title && !dueOn) {
    await writeCopy(tx, deal, { nextStep: null, nextStepDueOn: null, nextStepTaskId: null }, actor.sub, note)
    return
  }
  if (!title) throw new AppError(400, STEP_NEEDS_WORDS)
  if (!dueOn) throw new AppError(400, STEP_NEEDS_DAY)

  const current = input.mode === "REPLACE" ? null : await openTask(tx, deal)
  if (current) {
    const same = current.title === title && current.dueOn.getTime() === dueOn.getTime()
    if (same) return
    await tx.salesTask.update({ where: { id: current.id }, data: { title, dueOn } })
    await writeAudit(tx, {
      entity: "SALES_TASK", entityId: current.id, action: "UPDATE", changedBy: actor.sub,
      before: { title: current.title, dueOn: formatDateOnly(current.dueOn) }, after: { title, dueOn: formatDateOnly(dueOn) },
      note: "Changed as the next step",
    })
    await writeCopy(tx, deal, { nextStep: title, nextStepDueOn: dueOn }, actor.sub, note)
  } else {
    const task = await createTaskIn(tx, {
      salesAccountId: deal.salesAccountId, opportunityId: deal.id, title, dueOn, assignToEmployeeId: deal.ownerEmployeeId,
    }, actor)
    await linkNextStepIn(tx, deal, task, actor, note)
  }
  await emitEvent(tx, {
    type: "sales.opportunity.next_step_changed", entity: "OPPORTUNITY", entityId: deal.id,
    actorUserId: actor.sub, subjectEmployeeId: deal.ownerEmployeeId, managerEmployeeId: null,
    title: `${deal.serial} next step changed`, meta: title, href: `/opportunities/${deal.id}`,
  })
}

export interface FinishInput {
  outcome?: string
  doneOn?: string
  next?: { title: string; dueOn: string }
}

/** Done, pressed on the Opportunity or in the Funnel. It finishes the task itself. */
export async function finishNextStepIn(
  tx: Prisma.TransactionClient, deal: StepDeal, input: FinishInput, actor: AccessTokenPayload, now: Date = new Date()
): Promise<void> {
  const task = await openTask(tx, deal)
  if (task) {
    await setTaskStatusIn(tx, task, { status: "DONE", ...input }, actor, now)
    return
  }
  if (!deal.nextStep) throw new AppError(400, NO_STEP)
  // A step saved before it was a task. It goes into the log of the day, as work done.
  const today = officeDateOf(now)
  const doneOn = input.doneOn ? dayOf(input.doneOn) : today
  if (doneOn.getTime() > today.getTime()) throw new AppError(400, "Choose a day that is today or earlier.")
  const long = deal.nextStep.length > TITLE_LIMIT
  await createTaskIn(tx, {
    salesAccountId: deal.salesAccountId, opportunityId: deal.id,
    title: long ? `${deal.nextStep.slice(0, TITLE_LIMIT - 3)}...` : deal.nextStep, detail: long ? deal.nextStep : null,
    dueOn: doneOn, assignToEmployeeId: deal.ownerEmployeeId, outcome: input.outcome,
    completed: { at: officeInstantOf(doneOn, "00:00"), by: actor.sub },
  }, actor)
  await writeCopy(tx, deal, { nextStep: null, nextStepDueOn: null }, actor.sub, "The next step was finished")
  if (input.next) {
    await setNextStepIn(tx, { ...deal, nextStep: null, nextStepDueOn: null }, {
      nextStep: input.next.title, nextStepDueOn: input.next.dueOn, mode: "REPLACE",
    }, actor)
  }
}

/** A new owner gets the job too, unless it is already late: late work stays with the person who was late. */
export async function moveNextStepIn(
  tx: Prisma.TransactionClient, deal: StepDeal, toEmployeeId: string, actor: AccessTokenPayload, now: Date = new Date()
): Promise<void> {
  const task = await openTask(tx, deal)
  if (!task || task.assignedToEmployeeId !== deal.ownerEmployeeId) return
  if ((task.firstDueOn ?? task.dueOn).getTime() < officeDateOf(now).getTime()) return
  await tx.salesTask.update({ where: { id: task.id }, data: { assignedToEmployeeId: toEmployeeId } })
  await writeAudit(tx, {
    entity: "SALES_TASK", entityId: task.id, action: "UPDATE", changedBy: actor.sub,
    before: { assignedToEmployeeId: task.assignedToEmployeeId }, after: { assignedToEmployeeId: toEmployeeId },
    note: "The Opportunity has a new owner",
  })
}

