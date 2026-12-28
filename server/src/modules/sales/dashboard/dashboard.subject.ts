/**
 * Who an Overview page is about, and whether this login may ask. One place, so
 * the numbers, the charts and the lists behind them follow the same rule.
 */

import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { employeeIdFor } from "../sales.access"
import { canDo } from "../sales.permissions"

/** The documented spelling for the team roll-up: `?employeeId=all`. */
export const ALL_EMPLOYEES = "all"

export const CANNOT_SEE_TEAM = "You cannot see the whole team. Ask a Sales Admin."

/** Who a set of figures is about: one person, or the whole hub. */
export type Subject = { employeeIds: string[] | null; userIds: string[] | null }

/** `null` means every account. */
export function ownerFilter(employeeIds: string[] | null) {
  return employeeIds ? { ownerEmployeeId: { in: employeeIds } } : {}
}

/** Meetings these people attend on our side. `null` means everybody's. */
export function attendingFor(subject: Subject) {
  return subject.employeeIds
    ? { attendees: { some: { side: "OURS" as const, employeeId: { in: subject.employeeIds } } } }
    : {}
}

export const salesPeople = () =>
  prisma.employee.findMany({
    where: { user: { salesRole: { not: null } } },
    select: { id: true, fullName: true, userId: true },
    orderBy: { fullName: "asc" },
  })

export async function assertMaySeeTeam(actor: AccessTokenPayload): Promise<void> {
  if (!(await canDo(actor, "team.dashboard"))) throw new AppError(403, CANNOT_SEE_TEAM)
}

/**
 * Looking at the whole team or at somebody else needs `team.dashboard`. A
 * Sales Admin always has it. Asking about yourself never needs it.
 */
export async function subjectOf(employeeId: string | undefined, actor: AccessTokenPayload) {
  const ownEmployeeId = await employeeIdFor(actor)

  if (employeeId === ALL_EMPLOYEES) {
    await assertMaySeeTeam(actor)
    const people = await salesPeople()
    const subject: Subject = { employeeIds: people.map((row) => row.id), userIds: people.map((row) => row.userId) }
    return { scope: "all" as const, employeeId: null, employeeName: "Everyone", people, subject, ownEmployeeId }
  }

  if (employeeId && employeeId !== ownEmployeeId && !(await canDo(actor, "team.dashboard"))) {
    throw new AppError(403, "You can only see your own dashboard")
  }
  const subjectId = employeeId ?? ownEmployeeId
  if (!subjectId) {
    throw new AppError(
      400,
      "Your account has no employee record, so it has no sales figures of its own. Choose an employee instead."
    )
  }
  const employee = await prisma.employee.findUnique({
    where: { id: subjectId },
    select: { id: true, fullName: true, userId: true },
  })
  if (!employee) throw new AppError(404, "That employee does not exist")
  const subject: Subject = { employeeIds: [employee.id], userIds: [employee.userId] }
  return {
    scope: employeeId ? ("employee" as const) : ("me" as const),
    employeeId: employee.id,
    employeeName: employee.fullName,
    people: [employee],
    subject,
    ownEmployeeId,
  }
}
