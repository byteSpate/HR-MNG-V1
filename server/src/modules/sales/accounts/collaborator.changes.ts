import type { Prisma } from "../../../generated/prisma/client"
import type prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { ACCOUNT_NOT_VISIBLE, isSalesLead } from "../sales.access"
import { canBeAccountOwner, employmentAllowsSales } from "../sales.eligibility"
import { assertWorksAccount } from "./account.owner-rules"
import { lockAccountRow, standingOf } from "./account.service"
import { assertNoOngoingOpportunities, closePendingRemovals } from "./removal.shared"

/**
 * Adding, removing and asking to remove a collaborator, each inside a
 * transaction the caller has opened. The single routes open one for a single
 * change; `saveSalesAccount` runs several of them with the account's fields, so
 * one refusal undoes them all.
 */

export const MAY_NOT_ADD_COLLABORATOR = "Only the Owner, a collaborator, a Sales Manager or a Sales Admin can add a collaborator."
export const ONLY_PEOPLE_ON_IT_ASK = "Only the Owner or a collaborator can ask to remove a collaborator."

/** Shared by every read of a removal request: one shape, one place. */
export const ROW_INCLUDE = {
  salesAccount: { select: { name: true, ownerEmployeeId: true } },
  employee: { select: { fullName: true } },
} as const

/** The Sales Account row, locked, with who owns it and who already collaborates. */
export async function loadLocked(tx: Prisma.TransactionClient, accountId: string) {
  await lockAccountRow(tx as typeof prisma, accountId)
  const account = await tx.salesAccount.findUnique({
    where: { id: accountId },
    select: { id: true, name: true, ownerEmployeeId: true, assignments: { select: { employeeId: true } } },
  })
  if (!account) throw new AppError(404, ACCOUNT_NOT_VISIBLE)
  return account
}

/** The same four sentences creating a Sales Account uses for a collaborator. */
function assertEligibleCollaborator(employee: Parameters<typeof standingOf>[0] & { fullName: string }) {
  if (!employee.user?.salesRole) {
    throw new AppError(
      400,
      `${employee.fullName} does not have Techno Sales Hub access yet. Grant it from their employee record first.`
    )
  }
  if (!employmentAllowsSales(employee.employmentStatus, employee.lastWorkingDay)) {
    throw new AppError(400, `${employee.fullName} has left the company and cannot be added as a collaborator.`)
  }
  if (!employee.user.isActive) {
    throw new AppError(400, `${employee.fullName}'s login has been deactivated, so they cannot open the hub.`)
  }
  if (!canBeAccountOwner(standingOf(employee))) {
    throw new AppError(
      400,
      `${employee.fullName} is a Sales Admin and already has access to every Sales Account. They do not need to be added as a collaborator.`
    )
  }
}

/**
 * The Owner, a collaborator or a Sales Admin adds a collaborator. A Sales User
 * also needs the `account.edit` switch: the route checks that. Adding through an
 * Opportunity (`addAssignment`) is unchanged.
 */
export async function addCollaboratorIn(
  tx: Prisma.TransactionClient,
  accountId: string,
  employeeId: string,
  actor: AccessTokenPayload,
  actorEmployeeId: string | null
): Promise<{ id: string; fullName: string }> {
  const account = await loadLocked(tx, accountId)
  assertWorksAccount(actor, actorEmployeeId, account, MAY_NOT_ADD_COLLABORATOR)

  const employee = await tx.employee.findUnique({
    where: { id: employeeId },
    select: {
      id: true,
      fullName: true,
      employmentStatus: true,
      lastWorkingDay: true,
      user: { select: { salesRole: true, isActive: true } },
    },
  })
  if (!employee) throw new AppError(400, "That person is not an employee")

  if (employee.id === account.ownerEmployeeId) {
    throw new AppError(400, `${employee.fullName} is already the Owner of this Sales Account.`)
  }
  if (account.assignments.some((a) => a.employeeId === employee.id)) {
    throw new AppError(409, `${employee.fullName} is already a collaborator on this Sales Account.`)
  }
  assertEligibleCollaborator(employee)

  await tx.salesAccountAssignment.create({
    data: { salesAccountId: account.id, employeeId: employee.id, assignedBy: actor.sub },
  })
  await writeAudit(tx, {
    entity: "SALES_ACCOUNT_ASSIGNMENT",
    entityId: account.id,
    action: "ASSIGN",
    changedBy: actor.sub,
    after: { employeeId: employee.id },
    note: `${employee.fullName} added as a collaborator`,
  })
  return { id: employee.id, fullName: employee.fullName }
}

/**
 * A Sales Admin takes a collaborator off at once. No request is needed: an admin
 * is who a request goes to. A Sales User must ask (`requestRemovalIn`).
 */
export async function removeCollaboratorIn(
  tx: Prisma.TransactionClient,
  accountId: string,
  employeeId: string,
  actor: AccessTokenPayload
): Promise<{ id: string; fullName: string }> {
  if (!isSalesLead(actor)) {
    throw new AppError(403, "Only a Sales Manager or a Sales Admin can remove a collaborator at once. Ask one of them, or send a request.")
  }
  const account = await loadLocked(tx, accountId)
  if (!account.assignments.some((a) => a.employeeId === employeeId)) {
    throw new AppError(404, "That person is not a collaborator on this Sales Account.")
  }
  const person = await tx.employee.findUnique({ where: { id: employeeId }, select: { id: true, fullName: true } })
  await assertNoOngoingOpportunities(tx, accountId, employeeId, person?.fullName ?? "That person")

  await tx.salesAccountAssignment.deleteMany({ where: { salesAccountId: accountId, employeeId } })
  await writeAudit(tx, {
    entity: "SALES_ACCOUNT_ASSIGNMENT",
    entityId: accountId,
    action: "DELETE",
    changedBy: actor.sub,
    before: { employeeId },
    note: `${person?.fullName ?? "A collaborator"} removed by a Sales Manager or Sales Admin`,
  })
  await closePendingRemovals(tx, { salesAccountId: accountId, employeeId }, "APPROVED", actor.sub)
  return { id: employeeId, fullName: person?.fullName ?? "That person" }
}

/**
 * The Owner or a collaborator asks for a person to be removed. The person keeps
 * full access until a Sales Admin approves. Checked under the Sales Account row
 * lock, so two requests at once cannot both pass the "already waiting" check.
 */
export async function requestRemovalIn(
  tx: Prisma.TransactionClient,
  accountId: string,
  employeeId: string,
  actor: AccessTokenPayload,
  actorEmployeeId: string | null
) {
  if (isSalesLead(actor)) {
    throw new AppError(400, "A Sales Manager or Sales Admin can remove a collaborator directly. No request is needed.")
  }
  const account = await loadLocked(tx, accountId)
  assertWorksAccount(actor, actorEmployeeId, account, ONLY_PEOPLE_ON_IT_ASK)

  if (!account.assignments.some((a) => a.employeeId === employeeId)) {
    throw new AppError(404, "That person is not a collaborator on this Sales Account.")
  }
  const person = await tx.employee.findUnique({ where: { id: employeeId }, select: { id: true, fullName: true } })
  const name = person?.fullName ?? "That person"

  await assertNoOngoingOpportunities(tx, accountId, employeeId, name)

  const waiting = await tx.salesCollaboratorRemoval.findFirst({
    where: { salesAccountId: accountId, employeeId, status: "PENDING" },
    select: { id: true },
  })
  if (waiting) throw new AppError(409, `A request to remove ${name} is already waiting.`)

  const created = await tx.salesCollaboratorRemoval.create({
    data: { salesAccountId: accountId, employeeId, requestedBy: actor.sub },
    include: ROW_INCLUDE,
  })
  await writeAudit(tx, {
    entity: "SALES_COLLABORATOR_REMOVAL",
    entityId: created.id,
    action: "CREATE",
    changedBy: actor.sub,
    after: { status: "PENDING", employeeId, salesAccountId: accountId },
    note: `Request to remove ${name}`,
  })
  return { request: created, fullName: name }
}
