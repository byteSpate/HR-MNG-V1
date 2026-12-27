import type { Opportunity, Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"
import { nextProjectSerial } from "../sales.serial"

/** The stages a Software Project is delivered through (spec §2.4). */
export const SOFTWARE_MILESTONES = ["Design", "Development", "Testing", "UAT", "Deployment"] as const

export async function createProjectIn(
  tx: Prisma.TransactionClient,
  opp: Pick<Opportunity, "id" | "serial" | "name" | "track" | "salesAccountId" | "ownerEmployeeId">,
  actor: AccessTokenPayload,
) {
  const serial = await nextProjectSerial(tx)
  const row = await tx.project.create({
    data: {
      serial, name: opp.name, opportunityId: opp.id, salesAccountId: opp.salesAccountId,
      managerEmployeeId: opp.ownerEmployeeId, status: "NOT_STARTED", createdBy: actor.sub,
    },
    select: { id: true, serial: true, name: true, status: true },
  })
  // A Software Project starts with the five stages of its track already
  // there, undated: they are the vocabulary the team works in, not work
  // somebody has committed to. A Networking Project gets none.
  if (opp.track === "SOFTWARE_DEVELOPMENT") {
    await tx.projectMilestone.createMany({
      data: SOFTWARE_MILESTONES.map((title, order) => ({ projectId: row.id, title, order })),
    })
  }
  await writeAudit(tx, {
    entity: "PROJECT", entityId: row.id, action: "CREATE", changedBy: actor.sub,
    after: { serial, opportunityId: opp.id, managerEmployeeId: opp.ownerEmployeeId },
  })
  await emitEvent(tx, {
    type: "sales.project.started", entity: "OPPORTUNITY", entityId: opp.id,
    actorUserId: actor.sub, subjectEmployeeId: opp.ownerEmployeeId, managerEmployeeId: null,
    title: `${serial} started for ${opp.serial}`, meta: opp.name, href: `/projects/${row.id}`,
  })
  return row
}

export async function copyDeliveries(
  tx: Prisma.TransactionClient, projectId: string,
  lines: { id: string; deliveredOn: Date | null; deliveredBy: string | null }[],
) {
  const data = lines.flatMap(line => line.deliveredOn && line.deliveredBy
    ? [{ projectId, opportunityLineId: line.id, doneAt: line.deliveredOn, doneBy: line.deliveredBy }]
    : [])
  if (data.length) await tx.projectLineDone.createMany({ data })
}

/**
 * Takes out the ticks that `copyDeliveries` brought in from the product page:
 * same line, same day, same person. They are not work done in the project, and
 * the delivery itself stays on the line. A tick made in the project is kept.
 */
export async function dropCopiedDeliveries(
  tx: Prisma.TransactionClient, projectId: string,
  lines: { id: string; deliveredOn: Date | null; deliveredBy: string | null }[],
) {
  const copied = lines.flatMap(line => line.deliveredOn && line.deliveredBy
    ? [{ opportunityLineId: line.id, doneAt: line.deliveredOn, doneBy: line.deliveredBy }]
    : [])
  if (copied.length) await tx.projectLineDone.deleteMany({ where: { projectId, OR: copied } })
}

export async function isUntouched(tx: Prisma.TransactionClient, projectId: string, anyStatus = false): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR UPDATE`
  const project = await tx.project.findUnique({
    where: {
      id: projectId, ...(anyStatus ? {} : { status: "NOT_STARTED" as const }),
      tasks: { none: {} }, dailyLogs: { none: {} }, lineTicks: { none: {} },
      milestones: { none: { doneAt: { not: null } } }, changes: { none: {} },
      promises: { none: {} }, clientItems: { none: {} },
    },
    select: { managerEmployeeId: true, team: { select: { employeeId: true } } },
  })
  return !!project && project.team.every(member => member.employeeId === project.managerEmployeeId)
}

export async function deleteProjectIn(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const project = await tx.project.delete({ where: { id } })
  await writeAudit(tx, {
    entity: "PROJECT", entityId: id, action: "DELETE", changedBy: actor.sub,
    before: { serial: project.serial, opportunityId: project.opportunityId },
  })
}

export const OLD_PROJECT_HAS_WORK =
  "This deal has an old cancelled project with work in it. To keep that work, choose \"A solution\" when you mark it Won."

/**
 * Makes the project a Won deal needs. Before part 2, taking a Won back kept
 * the cancelled project on the deal, and a deal has at most one project. So
 * winning such a deal again brings that project back, or removes it when the
 * sale is products only and nobody did any work in it.
 */
export async function projectForWin(
  tx: Prisma.TransactionClient,
  opp: Parameters<typeof createProjectIn>[1] & { project: { id: string; serial: string } | null },
  saleType: "PRODUCT" | "PROJECT" | null,
  actor: AccessTokenPayload,
) {
  const old = opp.project
  if (saleType === "PROJECT") {
    if (!old) return createProjectIn(tx, opp, actor)
    const row = await tx.project.update({
      where: { id: old.id }, data: { status: "NOT_STARTED", statusReason: null, completedAt: null },
      select: { id: true, serial: true, name: true, status: true },
    })
    await writeAudit(tx, {
      entity: "PROJECT", entityId: old.id, action: "UPDATE", changedBy: actor.sub,
      after: { status: "NOT_STARTED" }, note: `Brought back because ${opp.serial} was Won again.`,
    })
    return row
  }
  if (old) {
    if (!await isUntouched(tx, old.id, true)) throw new AppError(409, OLD_PROJECT_HAS_WORK)
    await deleteProjectIn(tx, old.id, actor)
  }
  return null
}
