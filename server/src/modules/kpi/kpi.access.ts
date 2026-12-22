/**
 * Who may set and check KPI targets: HR Admin and Super Admin only (owner,
 * 2026-12-22). A direct manager may not. The route checks the role; this file
 * keeps people away from their own targets.
 */

import { Role } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"

export const KPI_SETUP_ROLES = [Role.HR_ADMIN, Role.SUPER_ADMIN] as const

export function assertNotOwn(ownEmployeeId: string | null, employeeId: string): void {
  if (ownEmployeeId === employeeId) {
    throw new AppError(403, "You cannot set your own KPI targets. Ask another HR Admin or the Super Admin.")
  }
}
