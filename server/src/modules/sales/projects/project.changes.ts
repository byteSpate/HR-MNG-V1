import type { z } from "zod"
import prisma from "../../../config/prisma"
import type { Prisma, ProjectChange } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { loadProjectRow, requireManage } from "./project.access"
import { asClient } from "./project.service"
import type { addChangeSchema, updateChangeSchema } from "./project.validators"

async function checkAccess(projectId: string, actor: AccessTokenPayload, tx?: Prisma.TransactionClient) {
  const { row, employeeId } = await loadProjectRow(tx ? asClient(tx) : prisma, projectId, actor)
  if (tx) requireManage(actor, employeeId, row.managerEmployeeId)
  if (row.opportunity.track !== "SOFTWARE_DEVELOPMENT") throw new AppError(400, "Only Application projects have change requests.")
}

function present(c: ProjectChange) {
  return {
    id: c.id, title: c.title, detail: c.detail, decision: c.decision,
    askedOn: formatDateOnly(c.askedOn), decidedOn: c.decidedOn ? formatDateOnly(c.decidedOn) : null,
    extraCost: c.extraCost?.toFixed(2) ?? null, extraDays: c.extraDays,
  }
}

export async function listChanges(projectId: string, actor: AccessTokenPayload) {
  await checkAccess(projectId, actor)
  const rows = await prisma.projectChange.findMany({ where: { projectId }, orderBy: [{ askedOn: "desc" }, { createdAt: "desc" }] })
  return rows.map(present)
}

export function addChange(projectId: string, body: z.infer<typeof addChangeSchema>, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await checkAccess(projectId, actor, tx)
    const change = await tx.projectChange.create({
      data: { ...body, projectId, askedOn: parseDateOnly(body.askedOn), createdBy: actor.sub },
    })
    await writeAudit(tx, { entity: "PROJECT", entityId: projectId, action: "UPDATE", changedBy: actor.sub, after: { change: present(change) } })
    return present(change)
  })
}

export function updateChange(id: string, body: z.infer<typeof updateChangeSchema>, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const previous = await tx.projectChange.findUnique({ where: { id } })
    if (!previous) throw new AppError(404, "Change request not found.")
    await checkAccess(previous.projectId, actor, tx)
    const { decidedOn: date, ...fields } = body
    const decision = fields.decision ?? previous.decision
    if (date && decision === "WAITING") throw new AppError(400, "Choose Agree or Refuse before setting a decision date.")
    const decidedOn = date ? parseDateOnly(date)
      : fields.decision === "WAITING" ? null
      : fields.decision && fields.decision !== previous.decision ? officeDateOf(new Date()) : undefined
    if (decidedOn && decidedOn < previous.askedOn) throw new AppError(400, "The decision cannot come before the request.")
    const change = await tx.projectChange.update({ where: { id }, data: { ...fields, decidedOn } })
    await writeAudit(tx, {
      entity: "PROJECT", entityId: previous.projectId, action: "UPDATE", changedBy: actor.sub,
      before: { change: present(previous) }, after: { change: present(change) },
    })
    return present(change)
  })
}
