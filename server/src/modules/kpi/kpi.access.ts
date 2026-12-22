/**
 * Who may set and check KPI targets: HR Admin and Super Admin only (owner,
 * 2026-12-22). A direct manager can look at their people's started scorecards,
 * but cannot change them.
 */

import { Role } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import type { AccessTokenPayload } from "../auth/auth.types"

export const KPI_SETUP_ROLES = [Role.HR_ADMIN, Role.SUPER_ADMIN] as const

export function assertNotOwn(ownEmployeeId: string | null, employeeId: string): void {
  if (ownEmployeeId === employeeId) {
    throw new AppError(403, "You cannot set your own KPI targets. Ask another HR Admin or the Super Admin.")
  }
}

export const isKpiAdmin = (actor: AccessTokenPayload): boolean =>
  (KPI_SETUP_ROLES as readonly Role[]).includes(actor.role)

/** Refuses anybody who may not read this scorecard. Drafts are for HR, and never for the person themselves. */
export function assertCanSee(
  actor: AccessTokenPayload,
  ownEmployeeId: string | null,
  card: { status: string; employeeId: string; employee: { reportingManagerId: string | null } }
): void {
  const isOwn = ownEmployeeId === card.employeeId
  if (card.status === "DRAFT") {
    if (isKpiAdmin(actor) && !isOwn) return
    if (isOwn) throw new AppError(403, "Your KPI targets are not ready yet. You can see them when they are started.")
    throw new AppError(403, "You cannot see this scorecard.")
  }
  // Read from the employee now, so a former manager loses access at once.
  const isDirectManager =
    actor.role === Role.REPORTING_MANAGER && ownEmployeeId !== null && card.employee.reportingManagerId === ownEmployeeId
  if (isOwn || isKpiAdmin(actor) || isDirectManager) return
  throw new AppError(403, "You cannot see this scorecard.")
}
