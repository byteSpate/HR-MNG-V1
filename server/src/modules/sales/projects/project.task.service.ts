import { randomUUID } from "node:crypto"

import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { officeDateOf } from "../../attendance/attendance.time"
import { emitEvent } from "../../event/event.emit"
import { closeRequest } from "../../inbox/inbox.fanout"
import { canWorkTask } from "../sales.access"
import type { SalesTaskSummary } from "../sales.types"
import { presentTask } from "../tasks/task.present"
import { canManageProject, loadProjectRow } from "./project.access"
import { asClient } from "./project.service"
import type { AddProjectTaskBody, AddProjectTasksBody, CancelProjectTaskBody, UpdateProjectTaskBody } from "./project.validators"

/**
 * A Project Task is a `SalesTask` with `origin: PROJECT` (spec §2.1), so it
 * shows on the same Tasks page, carries the same reminders and closes on the
 * same rule as every other piece of work. One task system, not two.
 */
const TASK_INCLUDE = {
  salesAccount: { select: { name: true } },
  opportunity: { select: { serial: true, name: true } },
  meeting: { select: { title: true } },
  assignedTo: { select: { fullName: true } },
} satisfies Prisma.SalesTaskInclude

const TASK_NOT_FOUND = "That task does not exist, or is not yours"

export async function listProjectTasks(projectId: string, actor: AccessTokenPayload): Promise<SalesTaskSummary[]> {
  const { employeeId } = await loadProjectRow(prisma, projectId, actor)
  const tasks = await prisma.salesTask.findMany({
    where: { projectId },
    include: TASK_INCLUDE,
    orderBy: [{ status: "asc" }, { dueOn: "asc" }],
  })
  const today = officeDateOf(new Date())
  // `canManage` on a task is "may close it": the assignee, or a Super Admin.
  // The status endpoint asks the same `canWorkTask` and refuses anybody else. The Project Manager's power over a
  // task is to cancel it, and the page reads that from the Project.
  return tasks.map((t) => presentTask(t, canWorkTask(actor, employeeId, t), today))
}

const MANAGERS_ONLY = (what: string) => `Only the Project Manager, a Sales Manager or a Sales Admin can ${what}.`

type NewTask = AddProjectTaskBody
type Loaded = Awaited<ReturnType<typeof loadProjectRow>>

function realDate(value: string): Date {
  try {
    return parseDateOnly(value)
  } catch {
    throw new AppError(400, `${value} is not a date on the calendar`)
  }
}

/** The assignee must be somebody this Project can actually use. */
async function requireOnProject(tx: Prisma.TransactionClient, row: Loaded["row"], assigneeId: string) {
  if (assigneeId === row.managerEmployeeId || row.team.some((m) => m.employeeId === assigneeId)) return
  const who = await tx.employee.findUnique({ where: { id: assigneeId }, select: { fullName: true } })
  throw new AppError(400, `${who?.fullName ?? "That person"} is not on this Project's team. Add them to the team first.`)
}

function requireOwnParts(row: Loaded["row"], ids: { milestoneId?: string | null; moduleId?: string | null }) {
  if (ids.milestoneId && !row.milestones.some((m) => m.id === ids.milestoneId)) {
    throw new AppError(400, "Choose a milestone on this project.")
  }
  if (ids.moduleId && !row.opportunity.lines.some((l) => l.id === ids.moduleId)) {
    throw new AppError(400, "Choose a module on this project.")
  }
}

/** Checks one new task against the Project, and hands back the row to store. */
async function newTaskData(tx: Prisma.TransactionClient, { row, employeeId }: Loaded, body: NewTask, actor: AccessTokenPayload) {
  const manages = canManageProject(actor, employeeId, row.managerEmployeeId)
  // Nobody named means the caller takes it, which is what a team member does.
  const assigneeId = body.assigneeEmployeeId ?? employeeId
  if (!assigneeId) throw new AppError(403, "Only somebody with an employee record can be given a task.")
  const onTeam = employeeId !== null && row.team.some((m) => m.employeeId === employeeId)
  if (!manages && !onTeam) throw new AppError(403, "Only the Project Team, the Project Manager, a Sales Manager or a Sales Admin can add a task.")
  // A team member can take work on themselves, but handing work to somebody
  // else is the Project Manager's call.
  if (!manages && assigneeId !== employeeId) {
    throw new AppError(403, "You can add a task only for yourself. The Project Manager gives tasks to others.")
  }
  // Checked after the permission checks, so the refusal is about the person,
  // not about who is asking.
  await requireOnProject(tx, row, assigneeId)
  requireOwnParts(row, body)
  const dueOn = realDate(body.dueOn)
  return {
    origin: "PROJECT" as const, projectId: row.id, salesAccountId: row.salesAccountId, opportunityId: row.opportunityId,
    title: body.title, dueOn, firstDueOn: dueOn, priority: "NORMAL" as const,
    milestoneId: body.milestoneId,
    opportunityLineId: body.moduleId,
    assignedToEmployeeId: assigneeId,
    // A task somebody took for themselves was given by nobody.
    assignedByEmployeeId: assigneeId === employeeId ? null : employeeId,
  }
}

const createdAudit = (data: { projectId: string; title: string; dueOn: Date; assignedToEmployeeId: string }) => ({
  projectId: data.projectId, title: data.title, dueOn: formatDateOnly(data.dueOn), assignedToEmployeeId: data.assignedToEmployeeId,
})

export async function addProjectTask(
  projectId: string, body: AddProjectTaskBody, actor: AccessTokenPayload,
): Promise<SalesTaskSummary> {
  return prisma.$transaction(async (tx) => {
    const loaded = await loadProjectRow(asClient(tx), projectId, actor)
    const data = await newTaskData(tx, loaded, body, actor)
    const created = await tx.salesTask.create({ data, include: TASK_INCLUDE })
    await writeAudit(tx, {
      entity: "SALES_TASK", entityId: created.id, action: "CREATE", changedBy: actor.sub, after: createdAudit(data),
    })
    await emitEvent(tx, {
      type: "sales.task.created", entity: "SALES_TASK", entityId: created.id, actorUserId: actor.sub,
      subjectEmployeeId: data.assignedToEmployeeId, managerEmployeeId: null,
      title: `Project task: ${body.title}`, meta: loaded.row.serial, href: "/tasks",
    })
    return presentTask(created, canWorkTask(actor, loaded.employeeId, created), officeDateOf(new Date()))
  })
}

/**
 * Many tasks in one save (owner, 2026-12-24): every one is added, or none.
 * Written in batches, because a save per row would outlast the transaction,
 * and each person gets one message about all their new tasks, not one each.
 */
export async function addProjectTasks(
  projectId: string, body: AddProjectTasksBody, actor: AccessTokenPayload,
): Promise<{ added: number }> {
  return prisma.$transaction(async (tx) => {
    const loaded = await loadProjectRow(asClient(tx), projectId, actor)
    const rows: Array<Awaited<ReturnType<typeof newTaskData>> & { id: string }> = []
    for (const [i, task] of body.tasks.entries()) {
      try {
        rows.push({ id: randomUUID(), ...(await newTaskData(tx, loaded, task, actor)) })
      } catch (err) {
        if (err instanceof AppError) throw new AppError(err.statusCode, `Task ${i + 1} (${task.title}): ${err.message} Nothing was added.`)
        throw err
      }
    }
    await tx.salesTask.createMany({ data: rows })
    await tx.auditLog.createMany({
      data: rows.map((r) => ({ entity: "SALES_TASK", entityId: r.id, action: "CREATE", changedBy: actor.sub, after: createdAudit(r) })),
    })
    for (const assigneeId of new Set(rows.map((r) => r.assignedToEmployeeId))) {
      const theirs = rows.filter((r) => r.assignedToEmployeeId === assigneeId)
      await emitEvent(tx, {
        type: "sales.task.created", entity: "SALES_TASK", entityId: theirs[0].id, actorUserId: actor.sub,
        subjectEmployeeId: assigneeId, managerEmployeeId: null,
        title: theirs.length === 1 ? `Project task: ${theirs[0].title}` : `${theirs.length} new project tasks for you`,
        meta: loaded.row.serial, href: "/tasks",
      })
    }
    return { added: rows.length }
  })
}

/** A Project Task with its Project, for somebody who may see that Project. */
async function loadTask(tx: Prisma.TransactionClient, taskId: string, actor: AccessTokenPayload) {
  const task = await tx.salesTask.findUnique({ where: { id: taskId }, include: TASK_INCLUDE })
  if (!task || !task.projectId || task.origin !== "PROJECT") throw new AppError(404, TASK_NOT_FOUND)
  const { row, employeeId } = await loadProjectRow(asClient(tx), task.projectId, actor)
  return { task, row, employeeId, manages: canManageProject(actor, employeeId, row.managerEmployeeId) }
}

/**
 * Changes an open task (owner, 2026-12-24). The people who manage the Project
 * change anything. The person doing the task may put its name or date right,
 * but not hand it on or move it in the plan.
 */
export async function updateProjectTask(
  taskId: string, body: UpdateProjectTaskBody, actor: AccessTokenPayload,
): Promise<SalesTaskSummary> {
  return prisma.$transaction(async (tx) => {
    const { task, row, employeeId, manages } = await loadTask(tx, taskId, actor)
    if (!manages && task.assignedToEmployeeId !== employeeId) throw new AppError(403, MANAGERS_ONLY("change somebody else's task"))
    if (task.status !== "PENDING") throw new AppError(409, "Only an open task can be changed.")

    const data: Prisma.SalesTaskUncheckedUpdateInput = {}
    const before: Record<string, string | null> = {}
    const after: Record<string, string | null> = {}
    const set = (field: "title" | "assignedToEmployeeId" | "milestoneId" | "opportunityLineId", next: string | null | undefined) => {
      if (next === undefined || next === (task[field] ?? null)) return
      data[field] = next as string
      before[field] = task[field] ?? null
      after[field] = next
    }
    set("title", body.title)
    set("assignedToEmployeeId", body.assigneeEmployeeId)
    set("milestoneId", body.milestoneId)
    set("opportunityLineId", body.moduleId)
    if (body.dueOn !== undefined) {
      const next = realDate(body.dueOn)
      if (next.getTime() !== task.dueOn.getTime()) {
        data.dueOn = next
        before.dueOn = formatDateOnly(task.dueOn)
        after.dueOn = body.dueOn
      }
    }
    const today = officeDateOf(new Date())
    if (Object.keys(data).length === 0) return presentTask(task, canWorkTask(actor, employeeId, task), today)

    if (!manages && ("assignedToEmployeeId" in after || "milestoneId" in after || "opportunityLineId" in after)) {
      throw new AppError(403, MANAGERS_ONLY("change the person, the milestone or the module of a task"))
    }
    requireOwnParts(row, { milestoneId: after.milestoneId, moduleId: after.opportunityLineId })
    const newPerson = after.assignedToEmployeeId
    if (newPerson) {
      await requireOnProject(tx, row, newPerson)
      data.assignedByEmployeeId = newPerson === employeeId ? null : employeeId
    }
    const updated = await tx.salesTask.update({ where: { id: taskId }, data, include: TASK_INCLUDE })
    await writeAudit(tx, { entity: "SALES_TASK", entityId: taskId, action: "UPDATE", changedBy: actor.sub, before, after })
    if (newPerson) {
      // It leaves the first person's list and arrives on the next one's.
      await closeRequest(tx, { entity: "SALES_TASK", entityIds: [taskId] })
      await emitEvent(tx, {
        type: "sales.task.created", entity: "SALES_TASK", entityId: taskId, actorUserId: actor.sub,
        subjectEmployeeId: newPerson, managerEmployeeId: null,
        title: `Project task: ${updated.title}`, meta: row.serial, href: "/tasks",
      })
    }
    return presentTask(updated, canWorkTask(actor, employeeId, updated), today)
  })
}

/**
 * Takes away a task added by mistake. Finished work stays: it is a record of
 * what somebody did. The Project's own history keeps the name of what went.
 */
export async function deleteProjectTask(taskId: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { task, row, manages } = await loadTask(tx, taskId, actor)
    if (!manages) throw new AppError(403, MANAGERS_ONLY("delete a Project Task"))
    if (task.status === "DONE") throw new AppError(409, "This task is done, so it stays as a record of the work.")
    await closeRequest(tx, { entity: "SALES_TASK", entityIds: [taskId] })
    await tx.salesTask.delete({ where: { id: taskId } })
    const before = {
      projectId: row.id, title: task.title, dueOn: formatDateOnly(task.dueOn),
      assignedToEmployeeId: task.assignedToEmployeeId, status: task.status,
    }
    await writeAudit(tx, { entity: "SALES_TASK", entityId: taskId, action: "DELETE", changedBy: actor.sub, before })
    await writeAudit(tx, { entity: "PROJECT", entityId: row.id, action: "UPDATE", changedBy: actor.sub, before: { task: task.title }, note: "Task deleted" })
  })
}

export async function cancelProjectTask(
  taskId: string, body: CancelProjectTaskBody, actor: AccessTokenPayload,
): Promise<SalesTaskSummary> {
  return prisma.$transaction(async (tx) => {
    const task = await tx.salesTask.findUnique({ where: { id: taskId }, include: TASK_INCLUDE })
    if (!task || !task.projectId) throw new AppError(404, TASK_NOT_FOUND)
    const { row, employeeId } = await loadProjectRow(asClient(tx), task.projectId, actor)
    if (!canManageProject(actor, employeeId, row.managerEmployeeId)) {
      throw new AppError(403, "Only the Project Manager, a Sales Manager or a Sales Admin can cancel a Project Task.")
    }
    if (task.status !== "PENDING") throw new AppError(409, "Only a pending task can be cancelled.")
    const updated = await tx.salesTask.update({
      where: { id: taskId },
      data: { status: "CANCELLED", cancelReason: body.reason },
      include: TASK_INCLUDE,
    })
    await writeAudit(tx, {
      entity: "SALES_TASK", entityId: taskId, action: "UPDATE", changedBy: actor.sub,
      before: { status: "PENDING" }, after: { status: "CANCELLED" }, note: body.reason,
    })
    // No event for a cancel: close the assignee's open items for this task here.
    await closeRequest(tx, { entity: "SALES_TASK", entityIds: [taskId] })
    return presentTask(updated, true, officeDateOf(new Date()))
  })
}
