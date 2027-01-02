/**
 * Follow-up tasks: something one person must do by a date.
 *
 * In phase 3 a task is always its maker's own (revision §24.7): the owner is
 * the caller and the origin is SELF, whatever the request says. Giving a task
 * to somebody else is the funnel meeting's action item (phase 6), which has its
 * own guarded path in `funnel/funnel.actions.ts`; this file's rule is unchanged.
 *
 * Every task hangs off an account its maker works (§24.8), so it shows on that
 * account's Timeline. Reading follows §24.20: the owner, the people who work
 * the account, and Sales Admins. Changing one is the owner's alone.
 */

import prisma from "../../../config/prisma"
import { containsText } from "../sales.primitives"
import type { Prisma, SalesTaskType } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { addDays, formatDateOnly, formatShortDate, parseDateOnly } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"
import { emitEvent } from "../../event/event.emit"
import { closeRequest } from "../../inbox/inbox.fanout"
import { accountScopeFor, canWorkTask, employeeIdFor, isSalesLead, requireAccountAccess } from "../sales.access"
import type { SalesTaskStatusResult, SalesTaskSummary } from "../sales.types"
import type { ChangeTaskStatusBody, CreateTaskBody, ListTaskQuery, LogDoneBody, UpdateTaskBody } from "./task.validators"
import { syncNextStepFromTaskIn, writeCopy } from "../opportunities/next-step.sync"
import { lockOpportunity } from "../opportunities/quote.write"
import { taskDeleteRule } from "./task.delete"
import { liveTask } from "./task.live"
import { presentTask, TASK_STATUS_LABEL } from "./task.present"

export const TASK_NOT_VISIBLE = "That task does not exist, or is not yours"

/** First-plan decision 21: after a follow-up is done, the next is offered 15 days out. */
export const FOLLOW_UP_DAYS = 15
const WEEK_DAYS = 7

const asClient = (tx: Prisma.TransactionClient) => tx as unknown as typeof prisma

const INCLUDE = {
  salesAccount: { select: { name: true } },
  opportunity: { select: { serial: true, name: true } },
  meeting: { select: { title: true } },
  assignedTo: { select: { fullName: true } },
  assignedBy: { select: { fullName: true } },
  nextStepOf: { select: { id: true, status: true } },
} satisfies Prisma.SalesTaskInclude

/** The same include for any read that shows a task, so every list presents it the same way. */
export const TASK_INCLUDE = INCLUDE

/** A date the user picked, refused as a 400 rather than a 500 when it is not on the calendar. */
function dueDate(value: string): Date {
  try {
    return parseDateOnly(value)
  } catch {
    throw new AppError(400, `${value} is not a date on the calendar`)
  }
}

/**
 * Which tasks a caller may read, as `AND` clauses (§24.20). A Sales Admin
 * reads them all. Anyone else reads their own and those on accounts they
 * work. With no employee record there is nothing of theirs to read.
 */
export function taskScopeFor(actor: AccessTokenPayload, employeeId: string | null): Prisma.SalesTaskWhereInput[] {
  if (isSalesLead(actor)) return []
  if (!employeeId) return [{ id: "__none__" }]
  return [{ OR: [{ assignedToEmployeeId: employeeId }, { salesAccount: accountScopeFor(actor, employeeId) }] }]
}

/** The due filters, read against the office date (§24.13). Overdue only means something for a pending task. */
function dueFilter(due: ListTaskQuery["due"], today: Date): Prisma.SalesTaskWhereInput {
  if (due === "overdue") return { status: "PENDING", dueOn: { lt: today } }
  if (due === "today") return { dueOn: today }
  if (due === "now") return { status: "PENDING", dueOn: { lte: today } }
  if (due === "week") return { dueOn: { gte: today, lt: addDays(today, WEEK_DAYS) } }
  return {}
}

/**
 * The day a task counts for (owner, 2026-11-02): a done task counts for the
 * office day it was done, any other task for its due day. `from` and `to` are
 * both included.
 */
export function dayRange(from?: string, to?: string): Prisma.SalesTaskWhereInput[] {
  if (!from && !to) return []
  const start = from ? dueDate(from) : undefined
  const end = to ? dueDate(to) : undefined
  const doneWindow = {
    ...(start ? { gte: officeInstantOf(start, "00:00") } : {}),
    ...(end ? { lt: officeInstantOf(addDays(end, 1), "00:00") } : {}),
  }
  const dueWindow = { ...(start ? { gte: start } : {}), ...(end ? { lte: end } : {}) }
  return [{ OR: [{ status: "DONE", completedAt: doneWindow }, { status: { not: "DONE" }, dueOn: dueWindow }] }]
}

interface NewTask {
  /** Optional (owner, 2026-11-02): learning and office work have no account. */
  salesAccountId?: string | null
  opportunityId?: string | null
  meetingId?: string | null
  title: string
  detail?: string | null
  dueOn: Date
  priority?: "LOW" | "NORMAL" | "HIGH"
  type?: SalesTaskType
  /** Set for "I did this": the task is made already done. */
  completed?: { at: Date; by: string }
  /**
   * Who gets the task when the caller has no Employee record (a Super Admin).
   * A meeting's next step goes to the account owner then, so completing a
   * meeting never fails just because an admin did it.
   */
  fallbackEmployeeId?: string
  /** A next step belongs to the Opportunity's owner, whoever typed it. */
  assignToEmployeeId?: string
  outcome?: string | null
}

/**
 * Makes one task for the caller inside the caller's transaction, with its
 * audit row and event. Shared with a deal's Next step, whose box can make one
 * too (§24.11), so both ways in keep the same rules.
 */
export async function createTaskIn(tx: Prisma.TransactionClient, input: NewTask, actor: AccessTokenPayload) {
  let accountId: string | null = null
  let employeeId: string | null
  if (input.salesAccountId) {
    const access = await requireAccountAccess(input.salesAccountId, actor, asClient(tx))
    accountId = access.accountId
    employeeId = access.employeeId
  } else {
    // An Opportunity and a meeting always belong to an account.
    if (input.opportunityId || input.meetingId) {
      throw new AppError(400, "A task with an Opportunity or a meeting needs an account.")
    }
    employeeId = await employeeIdFor(actor, asClient(tx))
  }
  employeeId = input.assignToEmployeeId ?? employeeId ?? input.fallbackEmployeeId ?? null
  // Super Admin and HR Admin are seeded with no Employee row, and a task needs
  // somebody to belong to.
  if (!employeeId) {
    throw new AppError(400, "Only an employee can have tasks, and your account has no employee record")
  }
  if (accountId && input.opportunityId) {
    const deal = await tx.opportunity.findFirst({
      where: { id: input.opportunityId, salesAccountId: accountId },
      select: { id: true },
    })
    if (!deal) throw new AppError(400, "That Opportunity is not on this account")
  }
  if (accountId && input.meetingId) {
    const meeting = await tx.salesMeeting.findFirst({
      where: { id: input.meetingId, salesAccountId: accountId },
      select: { id: true },
    })
    if (!meeting) throw new AppError(400, "That meeting is not on this account")
  }

  const priority = input.priority ?? "NORMAL"
  const type = input.type ?? "OTHER"
  const created = await tx.salesTask.create({
    data: {
      origin: "SELF",
      type,
      salesAccountId: accountId,
      opportunityId: input.opportunityId ?? null,
      meetingId: input.meetingId ?? null,
      title: input.title,
      detail: input.detail ?? null,
      dueOn: input.dueOn,
      firstDueOn: input.dueOn,
      loggedDone: !!input.completed,
      priority,
      assignedToEmployeeId: employeeId,
      assignedByEmployeeId: null,
      ...(input.completed
        ? { status: "DONE" as const, outcome: input.outcome ?? null, completedAt: input.completed.at, completedBy: input.completed.by }
        : {}),
    },
    include: INCLUDE,
  })

  await writeAudit(tx, {
    entity: "SALES_TASK",
    entityId: created.id,
    action: "CREATE",
    changedBy: actor.sub,
    after: {
      salesAccountId: accountId,
      title: input.title,
      dueOn: formatDateOnly(input.dueOn),
      priority,
      type,
      opportunityId: input.opportunityId ?? null,
      meetingId: input.meetingId ?? null,
      ...(input.completed ? { status: "DONE" } : {}),
    },
  })
  // Keyed to the task, not the account. The account's Timeline is open to every
  // hub member and a task is not; the Timeline reads tasks itself, for the
  // people allowed to see them.
  await emitEvent(tx, {
    type: input.completed ? "sales.task.completed" : "sales.task.created",
    entity: "SALES_TASK",
    entityId: created.id,
    actorUserId: actor.sub,
    subjectEmployeeId: employeeId,
    managerEmployeeId: null,
    title: input.completed ? `Task done: ${input.title}` : `Task added: ${input.title}`,
    meta: input.completed ? null : `Due ${formatShortDate(input.dueOn)}`,
    href: "/tasks",
  })
  return created
}

export async function createTask(body: CreateTaskBody, actor: AccessTokenPayload): Promise<SalesTaskSummary> {
  const dueOn = dueDate(body.dueOn)
  return prisma.$transaction(async (tx) => {
    const created = await createTaskIn(tx, { ...body, dueOn }, actor)
    return presentTask(created, true, officeDateOf(new Date()))
  })
}

/**
 * "I did this" (owner, 2026-11-02): one line about something already done. It
 * is made Done, dated to the day the person picked (office time), and a day in
 * the future is refused: nobody has done tomorrow's work yet.
 */
export async function logDoneTask(body: LogDoneBody, actor: AccessTokenPayload, now: Date = new Date()): Promise<SalesTaskSummary> {
  const doneOn = dueDate(body.doneOn)
  const today = officeDateOf(now)
  if (doneOn.getTime() > today.getTime()) throw new AppError(400, "Choose a day that is today or earlier.")
  return prisma.$transaction(async (tx) => {
    const created = await createTaskIn(
      tx,
      {
        salesAccountId: body.salesAccountId ?? null,
        opportunityId: body.opportunityId ?? null,
        meetingId: body.meetingId ?? null,
        title: body.title,
        detail: body.detail ?? null,
        dueOn: doneOn,
        type: body.type,
        completed: { at: officeInstantOf(doneOn, "00:00"), by: actor.sub },
      },
      actor
    )
    return presentTask(created, true, today)
  })
}

/**
 * The task, if the caller may work it (`canWorkTask`). Anyone else gets the words a missing task
 * gets, as every write gate in the hub does: a Sales Admin can read somebody's
 * task but not change it.
 */
async function taskForWrite(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const employeeId = await employeeIdFor(actor, asClient(tx))
  const read = () => tx.salesTask.findFirst({ where: { ...liveTask, id }, include: INCLUDE })
  let task = await read()
  // The next step is also on the Opportunity. That row is locked first, as
  // `next-step.sync.ts` says, and the task is read again after the wait.
  if (task?.nextStepOf) {
    await lockOpportunity(tx, task.nextStepOf.id)
    task = await read()
  }
  if (!task || !canWorkTask(actor, employeeId, task)) {
    throw new AppError(404, TASK_NOT_VISIBLE)
  }
  return task
}

async function requireOnAccount(
  tx: Prisma.TransactionClient,
  kind: "deal" | "meeting",
  id: string,
  salesAccountId: string | null
) {
  const where = { id, salesAccountId: salesAccountId ?? "__none__" }
  const found =
    kind === "deal"
      ? await tx.opportunity.findFirst({ where, select: { id: true } })
      : await tx.salesMeeting.findFirst({ where, select: { id: true } })
  if (!found) throw new AppError(400, `That ${kind === "deal" ? "Opportunity" : kind} is not on this account`)
}

export async function updateTask(id: string, body: UpdateTaskBody, actor: AccessTokenPayload): Promise<SalesTaskSummary> {
  return prisma.$transaction(async (tx) => {
    const current = await taskForWrite(tx, id, actor)
    const data: Prisma.SalesTaskUncheckedUpdateInput = {}
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}

    for (const field of ["title", "detail", "priority", "type"] as const) {
      const next = body[field]
      if (next === undefined || next === current[field]) continue
      data[field] = next as never
      before[field] = current[field]
      after[field] = next
    }
    if (body.dueOn !== undefined) {
      const next = dueDate(body.dueOn)
      if (next.getTime() !== current.dueOn.getTime()) {
        data.dueOn = next
        // A done task counts for the day it was done, so editing its day moves that too.
        if (current.status === "DONE") {
          if (next.getTime() > officeDateOf(new Date()).getTime()) throw new AppError(400, "Choose a day that is today or earlier.")
          data.completedAt = officeInstantOf(next, "00:00")
        }
        before.dueOn = formatDateOnly(current.dueOn)
        after.dueOn = body.dueOn
      }
    }
    if (body.outcome !== undefined && (body.outcome || null) !== current.outcome) {
      if (current.status !== "DONE") throw new AppError(400, "Finish the task first. Then you can write what came of it.")
      data.outcome = body.outcome || null
      before.outcome = current.outcome
      after.outcome = body.outcome || null
    }
    let accountId = current.salesAccountId
    let { opportunityId, meetingId } = body
    if (body.salesAccountId !== undefined && body.salesAccountId !== accountId) {
      if (current.origin === "PROJECT") throw new AppError(409, "This task belongs to a Project, so its account cannot change.")
      if (body.salesAccountId !== null) await requireAccountAccess(body.salesAccountId, actor, asClient(tx))
      accountId = body.salesAccountId
      data.salesAccountId = accountId
      before.accountName = current.salesAccount?.name ?? null
      after.accountName = accountId
        ? (await tx.salesAccount.findUniqueOrThrow({ where: { id: accountId }, select: { name: true } })).name : null
      // What belonged to the old account does not come along.
      opportunityId ??= null
      meetingId ??= null
    }
    if (opportunityId !== undefined && opportunityId !== current.opportunityId) {
      if (opportunityId !== null) await requireOnAccount(tx, "deal", opportunityId, accountId)
      data.opportunityId = opportunityId
      before.opportunityId = current.opportunityId
      after.opportunityId = opportunityId
    }
    if (meetingId !== undefined && meetingId !== current.meetingId) {
      if (meetingId !== null) await requireOnAccount(tx, "meeting", meetingId, accountId)
      data.meetingId = meetingId
      before.meetingId = current.meetingId
      after.meetingId = meetingId
    }

    const today = officeDateOf(new Date())
    if (Object.keys(data).length === 0) return presentTask(current, true, today)

    const updated = await tx.salesTask.update({ where: { id }, data, include: INCLUDE })
    await writeAudit(tx, {
      entity: "SALES_TASK",
      entityId: id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: before as Prisma.InputJsonObject,
      after: after as Prisma.InputJsonObject,
    })
    if (current.nextStepOf) await syncNextStepFromTaskIn(tx, updated, actor.sub)
    return presentTask(updated, true, today)
  })
}

/**
 * Done, Cancelled, or back to Pending (§24.10). Done takes an optional
 * outcome and offers the next follow-up; Cancelled needs a reason; reopening
 * clears whatever closed it, and the audit row keeps what that was.
 */
export const PROJECT_TASK_CANCEL =
  "Only the Project Manager, a Sales Manager or a Sales Admin can cancel a Project Task. Ask them to cancel it on the Project's Tasks tab."
export const PROJECT_TASK_CANCELLED = "This Project Task was cancelled by the Project Manager. Ask them to add it again."

export async function changeTaskStatus(
  id: string,
  body: ChangeTaskStatusBody,
  actor: AccessTokenPayload,
  now: Date = new Date()
): Promise<SalesTaskStatusResult> {
  return prisma.$transaction(async (tx) => {
    const updated = await setTaskStatusIn(tx, await taskForWrite(tx, id, actor), body, actor, now)
    const today = officeDateOf(now)
    return {
      ...presentTask(updated, true, today),
      nextFollowUpOn: body.status === "DONE" && !body.next ? formatDateOnly(addDays(today, FOLLOW_UP_DAYS)) : null,
    }
  })
}

type TaskRow = Prisma.SalesTaskGetPayload<{ include: typeof INCLUDE }>

/**
 * The change itself, for a task the caller has checked. Shared with Done on an
 * Opportunity's next step, which is the same job.
 */
export async function setTaskStatusIn(
  tx: Prisma.TransactionClient, current: TaskRow, body: ChangeTaskStatusBody, actor: AccessTokenPayload, now: Date
): Promise<TaskRow> {
  const id = current.id
  if (current.status === body.status) {
    throw new AppError(400, `This task is already ${TASK_STATUS_LABEL[body.status].toLowerCase()}`)
  }

  // The Project Manager owns the plan: cancelling a Project Task, and undoing
  // that, happens on the Project (project.task.service.ts), never from the
  // assignee's own list.
  if (current.origin === "PROJECT") {
    if (body.status === "CANCELLED") throw new AppError(403, PROJECT_TASK_CANCEL)
    if (current.status === "CANCELLED") throw new AppError(403, PROJECT_TASK_CANCELLED)
  }

  // The day the work was done counts, not the day the button was pressed.
  let completedAt = now
  if (body.status === "DONE" && body.doneOn) {
    const doneOn = dueDate(body.doneOn)
    if (doneOn.getTime() > officeDateOf(now).getTime()) throw new AppError(400, "Choose a day that is today or earlier.")
    completedAt = officeInstantOf(doneOn, "00:00")
  }
  const cleared = { outcome: null, cancelReason: null, completedAt: null, completedBy: null, doneMarkedAt: null }
  const data: Prisma.SalesTaskUncheckedUpdateInput =
    body.status === "DONE"
      ? { ...cleared, status: "DONE", outcome: body.outcome ?? null, completedAt, completedBy: actor.sub, doneMarkedAt: now }
      : body.status === "CANCELLED"
        ? { ...cleared, status: "CANCELLED", cancelReason: body.reason }
        : { ...cleared, status: "PENDING" }

  const updated = await tx.salesTask.update({ where: { id }, data, include: INCLUDE })
  await writeAudit(tx, {
    entity: "SALES_TASK",
    entityId: id,
    action: "UPDATE",
    changedBy: actor.sub,
    before: {
      status: current.status,
      ...(current.outcome ? { outcome: current.outcome } : {}),
      ...(current.cancelReason ? { cancelReason: current.cancelReason } : {}),
    },
    after: {
      status: body.status,
      ...(body.status === "DONE" ? { outcome: body.outcome ?? null } : {}),
      ...(body.status === "CANCELLED" ? { cancelReason: body.reason } : {}),
    },
  })
  // A cancelled task emits no event, so its "new task", "due today" and
  // "late" items are closed here.
  if (body.status === "CANCELLED") {
    await closeRequest(tx, { entity: "SALES_TASK", entityIds: [id] })
  }
  if (body.status === "DONE") {
    await emitEvent(tx, {
      type: "sales.task.completed",
      entity: "SALES_TASK",
      entityId: id,
      actorUserId: actor.sub,
      subjectEmployeeId: current.assignedToEmployeeId,
      managerEmployeeId: null,
      title: `Task done: ${current.title}`,
      meta: body.outcome ?? null,
      href: "/tasks",
    })
  }

  if (current.nextStepOf) await syncNextStepFromTaskIn(tx, updated, actor.sub)
  if (body.status === "DONE" && body.next) await planNextIn(tx, current, body.next, actor)
  return updated
}

/** "Plan the next one": the same account and Opportunity, for the same person. After a next step, it is the new next step. */
async function planNextIn(tx: Prisma.TransactionClient, done: TaskRow, next: { title: string; dueOn: string }, actor: AccessTokenPayload) {
  const task = await createTaskIn(tx, {
    salesAccountId: done.salesAccountId, opportunityId: done.opportunityId, title: next.title, dueOn: dueDate(next.dueOn),
    type: done.type, assignToEmployeeId: done.assignedToEmployeeId,
  }, actor)
  if (done.nextStepOf?.status !== "ONGOING") return
  const deal = await tx.opportunity.findUniqueOrThrow({
    where: { id: done.nextStepOf.id }, select: { id: true, nextStep: true, nextStepDueOn: true },
  })
  await writeCopy(tx, deal, { nextStep: task.title, nextStepDueOn: task.dueOn, nextStepTaskId: task.id }, actor.sub)
}

/** How long Undo works after a delete. */
const UNDO_MS = 10 * 60_000
export const UNDO_TOO_LATE = "It is too late to undo this. Add it again."

export async function deleteTask(id: string, actor: AccessTokenPayload, now: Date = new Date()): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const current = await taskForWrite(tx, id, actor)
    const rule = taskDeleteRule(current, officeDateOf(now))
    if (!rule.can) throw new AppError(409, rule.why)
    const deleted = await tx.salesTask.update({ where: { id }, data: { deletedAt: now, deletedBy: actor.sub } })
    await writeAudit(tx, {
      entity: "SALES_TASK", entityId: id, action: "DELETE", changedBy: actor.sub,
      before: { title: current.title, dueOn: formatDateOnly(current.dueOn), status: current.status, type: current.type },
    })
    await closeRequest(tx, { entity: "SALES_TASK", entityIds: [id] })
    if (current.nextStepOf) await syncNextStepFromTaskIn(tx, deleted, actor.sub)
  })
}

/** Undo, for the person who deleted it, for ten minutes. */
export async function restoreTask(id: string, actor: AccessTokenPayload, now: Date = new Date()): Promise<SalesTaskSummary> {
  return prisma.$transaction(async (tx) => {
    const read = () => tx.salesTask.findFirst({ where: { NOT: liveTask, id, deletedBy: actor.sub }, include: INCLUDE })
    let current = await read()
    if (current?.nextStepOf) {
      await lockOpportunity(tx, current.nextStepOf.id)
      current = await read()
    }
    if (!current) throw new AppError(404, TASK_NOT_VISIBLE)
    if (now.getTime() - current.deletedAt!.getTime() > UNDO_MS) throw new AppError(409, UNDO_TOO_LATE)
    const restored = await tx.salesTask.update({ where: { id }, data: { deletedAt: null, deletedBy: null }, include: INCLUDE })
    await writeAudit(tx, {
      entity: "SALES_TASK", entityId: id, action: "UPDATE", changedBy: actor.sub, after: { title: current.title }, note: "Delete undone",
    })
    if (current.nextStepOf) await syncNextStepFromTaskIn(tx, restored, actor.sub)
    return presentTask(restored, true, officeDateOf(now))
  })
}

export async function getTask(id: string, actor: AccessTokenPayload): Promise<SalesTaskSummary> {
  const employeeId = await employeeIdFor(actor)
  const task = await prisma.salesTask.findFirst({
    where: { ...liveTask, AND: [{ id }, ...taskScopeFor(actor, employeeId)] },
    include: INCLUDE,
  })
  if (!task) throw new AppError(404, TASK_NOT_VISIBLE)
  return presentTask(task, task.assignedToEmployeeId === employeeId, officeDateOf(new Date()))
}

/** Soonest due first, the most urgent first within a day. */
export async function listTasks(
  query: ListTaskQuery,
  actor: AccessTokenPayload,
  now: Date = new Date()
): Promise<{ items: SalesTaskSummary[] }> {
  const employeeId = await employeeIdFor(actor)
  const today = officeDateOf(now)
  // Only a Sales Admin may read somebody else's tasks. For anyone else the
  // filter is ignored, so their own scope is all they ever get.
  const pickedPerson = isSalesLead(actor) ? query.assignedToEmployeeId : undefined
  const where: Prisma.SalesTaskWhereInput = {
    AND: [
      ...taskScopeFor(actor, employeeId),
      ...dayRange(query.from, query.to),
      ...(query.q
        ? [{
            OR: [
              { title: containsText(query.q) },
              { salesAccount: { name: containsText(query.q) } },
              { opportunity: { serial: containsText(query.q) } },
              { opportunity: { name: containsText(query.q) } },
            ],
          }]
        : []),
    ],
    ...dueFilter(query.due, today),
    ...(query.status ? { status: query.status } : {}),
    ...(query.origin ? { origin: query.origin } : {}),
    ...(query.takeOuts ? { origin: { in: ["FUNNEL_MEETING", "TAKE_OUT"] as ("FUNNEL_MEETING" | "TAKE_OUT")[] } } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.noAccount ? { salesAccountId: null } : {}),
    ...(pickedPerson ? { assignedToEmployeeId: pickedPerson } : {}),
    ...(query.salesAccountId ? { salesAccountId: query.salesAccountId } : {}),
    ...(query.opportunityId ? { opportunityId: query.opportunityId } : {}),
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.meetingId ? { meetingId: query.meetingId } : {}),
    ...(query.mine ? { assignedToEmployeeId: employeeId ?? "__none__" } : {}),
  }
  const rows = await prisma.salesTask.findMany({
    where: { ...where, ...liveTask },
    include: INCLUDE,
    orderBy: [{ dueOn: "asc" }, { priority: "desc" }, { createdAt: "asc" }],
    take: 500,
  })
  return { items: rows.map((row) => presentTask(row, row.assignedToEmployeeId === employeeId, today)) }
}
