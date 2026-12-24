import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, MS_PER_DAY } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { canManageProject, loadProjectRow, requireManage } from "./project.access"
import { asClient, rereadProject } from "./project.service"
import type { AddMilestoneBody, UpdateMilestoneBody } from "./project.validators"

const toDay = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00.000Z`) : null)
/** On the audit row of each task that moved. The milestone's own row tells the story once. */
export const MOVED_WITH_MILESTONE = "Moved with its milestone"
const MILESTONE_NOT_FOUND = "That milestone does not exist, or is not yours"

async function managed(tx: Prisma.TransactionClient, projectId: string, actor: AccessTokenPayload) {
  const { row, employeeId } = await loadProjectRow(asClient(tx), projectId, actor)
  requireManage(actor, employeeId, row.managerEmployeeId)
  return row
}

function requireModule(row: Awaited<ReturnType<typeof managed>>, moduleId: string | null | undefined) {
  if (moduleId && !row.opportunity.lines.some((l) => l.id === moduleId)) throw new AppError(400, "Choose a module on this project.")
}

/**
 * Moves the milestone's open tasks by the same number of days (owner,
 * 2026-12-24). One statement, so fifty tasks take no longer than one.
 */
async function moveOpenTasks(tx: Prisma.TransactionClient, milestoneId: string, days: number, actor: AccessTokenPayload): Promise<number> {
  const moved = await tx.$queryRaw<Array<{ id: string; dueOn: Date }>>`
    UPDATE "SalesTask" SET "dueOn" = "dueOn" + make_interval(days => ${days}::int), "updatedAt" = ${new Date()}
    WHERE "milestoneId" = ${milestoneId} AND "status" = 'PENDING' RETURNING "id", "dueOn"`
  if (moved.length === 0) return 0
  await tx.auditLog.createMany({
    data: moved.map((t) => ({
      entity: "SALES_TASK", entityId: t.id, action: "UPDATE", changedBy: actor.sub,
      before: { dueOn: formatDateOnly(new Date(t.dueOn.getTime() - days * MS_PER_DAY)) }, after: { dueOn: formatDateOnly(t.dueOn) },
      note: MOVED_WITH_MILESTONE,
    })),
  })
  return moved.length
}

export async function addMilestone(projectId: string, body: AddMilestoneBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    requireModule(await managed(tx, projectId, actor), body.moduleId)
    // New milestones go on the end, so the order somebody built the list in
    // is the order it is read in.
    const order = await tx.projectMilestone.count({ where: { projectId } })
    const created = await tx.projectMilestone.create({
      data: { projectId, title: body.title, dueOn: toDay(body.dueOn), order, opportunityLineId: body.moduleId ?? null },
    })
    await writeAudit(tx, { entity: "PROJECT", entityId: projectId, action: "UPDATE", changedBy: actor.sub, after: { milestone: created.title, ...(body.dueOn ? { dueOn: body.dueOn } : {}) }, note: "Milestone added" })
    return rereadProject(tx, projectId, actor)
  })
}

export async function updateMilestone(milestoneId: string, body: UpdateMilestoneBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const m = await tx.projectMilestone.findUnique({ where: { id: milestoneId } })
    if (!m) throw new AppError(404, MILESTONE_NOT_FOUND)
    requireModule(await managed(tx, m.projectId, actor), body.moduleId)
    const { moveTasks, ...changed } = body
    const nextDue = body.dueOn === undefined ? m.dueOn : toDay(body.dueOn)
    const days = m.dueOn && nextDue ? Math.round((nextDue.getTime() - m.dueOn.getTime()) / MS_PER_DAY) : 0
    if (moveTasks && days === 0) throw new AppError(400, "The tasks can only move when the milestone date changes from one day to another.")
    await tx.projectMilestone.update({
      where: { id: milestoneId },
      data: {
        ...(body.title !== undefined ? { title: body.title } : {}),
        ...(body.dueOn !== undefined ? { dueOn: toDay(body.dueOn) } : {}),
        ...(body.moduleId !== undefined ? { opportunityLineId: body.moduleId } : {}),
        // Reaching a milestone is credited to whoever first ticked it, so a
        // later re-tick never moves the credit.
        ...(body.done === true ? { doneAt: m.doneAt ?? new Date(), doneBy: m.doneBy ?? actor.sub } : {}),
        ...(body.done === false ? { doneAt: null, doneBy: null } : {}),
      },
    })
    const tasksMoved = moveTasks ? await moveOpenTasks(tx, milestoneId, days, actor) : 0
    await writeAudit(tx, {
      entity: "PROJECT", entityId: m.projectId, action: "UPDATE", changedBy: actor.sub,
      before: {
        milestone: m.title, done: m.doneAt !== null,
        ...(body.dueOn !== undefined ? { dueOn: m.dueOn ? formatDateOnly(m.dueOn) : null } : {}),
        ...(body.moduleId !== undefined ? { moduleId: m.opportunityLineId } : {}),
      },
      after: { ...changed, ...(tasksMoved ? { tasksMoved } : {}) } as Prisma.InputJsonObject,
      note: body.done === true ? "Milestone reached" : "Milestone changed",
    })
    return rereadProject(tx, m.projectId, actor)
  })
}

export async function removeMilestone(milestoneId: string, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const m = await tx.projectMilestone.findUnique({ where: { id: milestoneId } })
    if (!m) throw new AppError(404, MILESTONE_NOT_FOUND)
    await managed(tx, m.projectId, actor)
    await tx.projectMilestone.delete({ where: { id: milestoneId } })
    await writeAudit(tx, { entity: "PROJECT", entityId: m.projectId, action: "UPDATE", changedBy: actor.sub, before: { milestone: m.title }, note: "Milestone removed" })
    return rereadProject(tx, m.projectId, actor)
  })
}

/** The Project Team, the Project Manager or a Sales Admin may tick a line Done (spec §1.7). */
async function tickable(tx: Prisma.TransactionClient, projectId: string, lineId: string, actor: AccessTokenPayload) {
  const { row, employeeId } = await loadProjectRow(asClient(tx), projectId, actor)
  const onTeam = employeeId !== null && row.team.some((m) => m.employeeId === employeeId)
  if (!onTeam && !canManageProject(actor, employeeId, row.managerEmployeeId)) {
    throw new AppError(403, "Only the Project Team, the Project Manager, a Sales Manager or a Sales Admin can tick a line.")
  }
  const line = await tx.opportunityLine.findFirst({ where: { id: lineId, opportunityId: row.opportunityId }, select: { id: true } })
  if (!line) throw new AppError(400, "That line is not on this Project's Opportunity.")
}

export async function tickLine(projectId: string, lineId: string, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await tickable(tx, projectId, lineId, actor)
    await tx.projectLineDone.upsert({
      where: { projectId_opportunityLineId: { projectId, opportunityLineId: lineId } },
      create: { projectId, opportunityLineId: lineId, doneBy: actor.sub },
      update: {},
    })
    await writeAudit(tx, { entity: "PROJECT", entityId: projectId, action: "UPDATE", changedBy: actor.sub, after: { lineId, done: true }, note: "Line marked done" })
    return rereadProject(tx, projectId, actor)
  })
}

export async function untickLine(projectId: string, lineId: string, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await tickable(tx, projectId, lineId, actor)
    await tx.projectLineDone.deleteMany({ where: { projectId, opportunityLineId: lineId } })
    await writeAudit(tx, { entity: "PROJECT", entityId: projectId, action: "UPDATE", changedBy: actor.sub, after: { lineId, done: false }, note: "Line marked not done" })
    return rereadProject(tx, projectId, actor)
  })
}
