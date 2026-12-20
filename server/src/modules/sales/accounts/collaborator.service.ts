import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { ACCOUNT_NOT_VISIBLE, employeeIdFor } from "../sales.access"
import { assertWorksAccount } from "./account.owner-rules"
import { listSalesEligibleEmployees, type SalesEligibleEmployee } from "./account.service"
import { addCollaboratorIn, MAY_NOT_ADD_COLLABORATOR, removeCollaboratorIn } from "./collaborator.changes"

/** Adds one collaborator on its own. The rules are in `collaborator.changes.ts`. */
export async function addCollaborator(
  accountId: string,
  body: { employeeId: string },
  actor: AccessTokenPayload
): Promise<{ id: string; fullName: string }> {
  const actorEmployeeId = await employeeIdFor(actor)
  return prisma.$transaction((tx) => addCollaboratorIn(tx, accountId, body.employeeId, actor, actorEmployeeId))
}

/**
 * Who may be added. The same people the create form offers, minus the Owner and
 * the collaborators already on it. A separate route from `GET /employees`
 * because that one needs `account.create`.
 */
export async function listCollaboratorOptions(
  accountId: string,
  actor: AccessTokenPayload
): Promise<SalesEligibleEmployee[]> {
  const actorEmployeeId = await employeeIdFor(actor)
  const account = await prisma.salesAccount.findUnique({
    where: { id: accountId },
    select: { id: true, ownerEmployeeId: true, assignments: { select: { employeeId: true } } },
  })
  if (!account) throw new AppError(404, ACCOUNT_NOT_VISIBLE)
  assertWorksAccount(actor, actorEmployeeId, account, MAY_NOT_ADD_COLLABORATOR)

  const taken = new Set([account.ownerEmployeeId, ...account.assignments.map((a) => a.employeeId)])
  return (await listSalesEligibleEmployees()).filter((person) => !taken.has(person.id))
}

/** A Sales Admin removes one collaborator on its own, at once. */
export async function removeCollaboratorDirect(
  accountId: string,
  employeeId: string,
  actor: AccessTokenPayload
): Promise<void> {
  await prisma.$transaction((tx) => removeCollaboratorIn(tx, accountId, employeeId, actor))
}
