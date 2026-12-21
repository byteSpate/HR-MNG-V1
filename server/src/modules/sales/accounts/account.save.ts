import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { employeeIdFor, isSalesAdmin } from "../sales.access"
import type { SalesAccountSummary } from "../sales.types"
import { updateSalesAccountIn, withClearNameClash } from "./account.service"
import type { UpdateSalesAccountBody } from "./account.validators"
import { addCollaboratorIn, loadLocked, removeCollaboratorIn, requestRemovalIn } from "./collaborator.changes"

export const OWNER_AND_REMOVAL =
  "Save the new Owner first. After that, the new Owner can ask to remove a collaborator."

export interface CollaboratorChanges {
  /** Full names, so the screen can say who. */
  added: string[]
  removed: string[]
  /** Waiting for a Sales Admin to decide. */
  requested: string[]
}

/**
 * The Edit Sales Account box saves everything with one button (owner,
 * 2026-12-20): the account's own fields and its collaborators, all or nothing.
 *
 * Collaborators are added first, so an Owner can add a person and make them the
 * Owner in the same save. A change of Owner closes the waiting removal requests,
 * so a Sales User may not do both at once: their request would vanish.
 */
export async function saveSalesAccount(
  id: string,
  body: UpdateSalesAccountBody,
  actor: AccessTokenPayload
): Promise<SalesAccountSummary & { collaboratorChanges: CollaboratorChanges }> {
  const employeeId = await employeeIdFor(actor)
  const { collaborators, ...fields } = body
  const { add, remove } = { add: [], remove: [], ...collaborators }

  return withClearNameClash(id, body.name, () =>
    prisma.$transaction(async (tx) => {
      const changes: CollaboratorChanges = { added: [], removed: [], requested: [] }
      const account = await loadLocked(tx, id)
      const ownerMoves = fields.ownerEmployeeId !== undefined && fields.ownerEmployeeId !== account.ownerEmployeeId
      if (ownerMoves && remove.length > 0 && !isSalesAdmin(actor)) throw new AppError(409, OWNER_AND_REMOVAL)

      for (const person of add) {
        changes.added.push((await addCollaboratorIn(tx, id, person, actor, employeeId)).fullName)
      }
      for (const person of remove) {
        if (isSalesAdmin(actor)) changes.removed.push((await removeCollaboratorIn(tx, id, person, actor)).fullName)
        else changes.requested.push((await requestRemovalIn(tx, id, person, actor, employeeId)).fullName)
      }
      const saved = await updateSalesAccountIn(tx, id, fields, actor, employeeId)
      return { ...saved, collaboratorChanges: changes }
    })
  )
}
