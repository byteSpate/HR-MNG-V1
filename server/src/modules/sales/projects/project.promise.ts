import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import type { ProjectSummary } from "../sales.types"
import { loadProjectRow, requireManage } from "./project.access"
import { asClient, rereadProject } from "./project.service"
import type { AddClientItemBody, AddPromiseBody, ApprovePromiseBody, UpdateClientItemBody } from "./project.validators"

/**
 * What stands between us and the client (owner, 2026-12-24): the delivery date
 * we promised them, and the things we wait for from them.
 */

const NOT_FOUND = "That does not exist, or is not yours"
const dayOrNull = (d: Date | null) => (d ? formatDateOnly(d) : null)

async function managed(tx: Prisma.TransactionClient, projectId: string, actor: AccessTokenPayload) {
  // One promise at a time, so two people cannot both change "the newest" one.
  await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR UPDATE`
  const { row, employeeId } = await loadProjectRow(asClient(tx), projectId, actor)
  requireManage(actor, employeeId, row.managerEmployeeId)
  return row
}

const audit = (
  tx: Prisma.TransactionClient, projectId: string, actor: AccessTokenPayload,
  note: string, before: Prisma.InputJsonObject | undefined, after: Prisma.InputJsonObject | undefined,
) => writeAudit(tx, { entity: "PROJECT", entityId: projectId, action: "UPDATE", changedBy: actor.sub, before, after, note })

/** Sets the promised date. The old one is kept, with the reason it changed. */
export async function addPromise(projectId: string, body: AddPromiseBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const row = await managed(tx, projectId, actor)
    const last = row.promises[0]
    if (last && formatDateOnly(last.promisedOn) === body.promisedOn) throw new AppError(400, "This is already the promised date.")
    if (last && !body.reason) throw new AppError(400, "Say why the promised date changes.")
    const promisedOn = parseDateOnly(body.promisedOn)
    await tx.projectPromise.create({
      data: {
        projectId, promisedOn, reason: body.reason || null, createdBy: actor.sub,
        approvedBy: body.approvedBy ?? null,
        approvedOn: body.approvedBy ? (body.approvedOn ? parseDateOnly(body.approvedOn) : officeDateOf(new Date())) : null,
      },
    })
    await tx.project.update({ where: { id: projectId }, data: { promisedOn } })
    await audit(tx, projectId, actor, "Promised date changed",
      { promisedOn: last ? formatDateOnly(last.promisedOn) : null },
      { promisedOn: body.promisedOn, reason: body.reason || null, approvedBy: body.approvedBy ?? null })
    return rereadProject(tx, projectId, actor)
  })
}

/** Writes down who at the client said yes to the newest date. */
export async function approvePromise(promiseId: string, body: ApprovePromiseBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const promise = await tx.projectPromise.findUnique({ where: { id: promiseId } })
    if (!promise) throw new AppError(404, NOT_FOUND)
    const row = await managed(tx, promise.projectId, actor)
    if (row.promises[0]?.id !== promiseId) throw new AppError(409, "The promised date has changed since. Reload the page and try again.")
    await tx.projectPromise.update({ where: { id: promiseId }, data: { approvedBy: body.approvedBy, approvedOn: parseDateOnly(body.approvedOn) } })
    await audit(tx, promise.projectId, actor, "Client approved the promised date", undefined,
      { promisedOn: formatDateOnly(promise.promisedOn), approvedBy: body.approvedBy })
    return rereadProject(tx, promise.projectId, actor)
  })
}

export async function addClientItem(projectId: string, body: AddClientItemBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    await managed(tx, projectId, actor)
    await tx.projectClientItem.create({
      data: {
        projectId, item: body.item, neededOn: parseDateOnly(body.neededOn), createdBy: actor.sub,
        receivedOn: body.receivedOn ? parseDateOnly(body.receivedOn) : null,
      },
    })
    await audit(tx, projectId, actor, "Waiting for client", undefined, { clientItem: body.item, neededOn: body.neededOn })
    return rereadProject(tx, projectId, actor)
  })
}

async function clientItem(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const item = await tx.projectClientItem.findUnique({ where: { id } })
  if (!item) throw new AppError(404, NOT_FOUND)
  await managed(tx, item.projectId, actor)
  return item
}

export async function updateClientItem(id: string, body: UpdateClientItemBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const item = await clientItem(tx, id, actor)
    await tx.projectClientItem.update({
      where: { id },
      data: {
        ...(body.item !== undefined ? { item: body.item } : {}),
        ...(body.neededOn !== undefined ? { neededOn: parseDateOnly(body.neededOn) } : {}),
        ...(body.receivedOn !== undefined ? { receivedOn: body.receivedOn ? parseDateOnly(body.receivedOn) : null } : {}),
      },
    })
    const cameNow = Boolean(body.receivedOn) && item.receivedOn === null
    await audit(tx, item.projectId, actor, cameNow ? "Received from client" : "Client item changed",
      { clientItem: item.item, neededOn: formatDateOnly(item.neededOn), receivedOn: dayOrNull(item.receivedOn) }, { ...body })
    return rereadProject(tx, item.projectId, actor)
  })
}

export async function removeClientItem(id: string, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const item = await clientItem(tx, id, actor)
    await tx.projectClientItem.delete({ where: { id } })
    await audit(tx, item.projectId, actor, "Client item removed", { clientItem: item.item }, undefined)
    return rereadProject(tx, item.projectId, actor)
  })
}
