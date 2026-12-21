import type { Opportunity, Prisma } from "../../../generated/prisma/client"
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

export async function isUntouched(tx: Prisma.TransactionClient, projectId: string): Promise<boolean> {
  await tx.$queryRaw`SELECT "id" FROM "Project" WHERE "id" = ${projectId} FOR UPDATE`
  const project = await tx.project.findUnique({
    where: {
      id: projectId, status: "NOT_STARTED",
      tasks: { none: {} }, dailyLogs: { none: {} }, lineTicks: { none: {} },
      milestones: { none: { doneAt: { not: null } } }, changes: { none: {} },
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
