import prisma from "../../../config/prisma"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { officeDateOf } from "../../attendance/attendance.time"
import { toMoneyString } from "../../payroll/payroll.money"
import { liveContact } from "../contacts/contact.live"
import { canManageAccount, commentKindScopeFor, employeeIdFor, requireAccountVisible } from "../sales.access"
import { currentQuarter, quarterRange } from "../targets/sales.quarters"
import { liveTask } from "../tasks/task.live"

/**
 * One account at a glance (owner, 2026-12-31): the facts at the top of About,
 * the Relationship box, and the numbers on the tabs. One request, so the
 * header and the tabs do not each ask on their own.
 *
 * The account is visible to everyone in the hub, but its deals are not. A
 * reader who cannot work it gets `facts: null` and only the contact count.
 */
export interface AccountOverview {
  facts: {
    openDealCount: number
    openDealAmount: string | null
    wonThisYearCount: number
    wonThisYearAmount: string | null
    wonCount: number
    wonAmount: string | null
    lastSale: { id: string; name: string; closedAt: string | null } | null
    lastActivityAt: string | null
    nextMeeting: { title: string; scheduledAt: string } | null
    meetingsThisYear: number
  } | null
  counts: {
    contacts: number
    opportunities: number | null
    meetings: number | null
    tasks: number | null
    lateTasks: number | null
    remarks: number | null
  }
}

export async function accountOverview(accountId: string, actor: AccessTokenPayload, now: Date = new Date()): Promise<AccountOverview> {
  await requireAccountVisible(accountId, actor)
  const [employeeId, account, contacts] = await Promise.all([
    employeeIdFor(actor),
    prisma.salesAccount.findUniqueOrThrow({
      where: { id: accountId },
      select: { ownerEmployeeId: true, assignments: { select: { employeeId: true } } },
    }),
    prisma.salesContact.count({ where: { salesAccountId: accountId, ...liveContact } }),
  ])
  if (!canManageAccount(actor, employeeId, account.ownerEmployeeId, account.assignments.map((a) => a.employeeId))) {
    return { facts: null, counts: { contacts, opportunities: null, meetings: null, tasks: null, lateTasks: null, remarks: null } }
  }

  const on = { salesAccountId: accountId }
  const year = currentQuarter(now).calendarYear
  const thisYear = { gte: quarterRange(year, 1).start, lt: quarterRange(year, 4).end }
  const pending = { ...on, status: "PENDING" as const }
  const [byStatus, wonYear, lastSale, lastMeeting, nextMeeting, meetings, meetingsThisYear, tasks, lateTasks, remarks] = await Promise.all([
    prisma.opportunity.groupBy({ by: ["status"], where: on, _count: { _all: true }, _sum: { amount: true }, _max: { lastActivityAt: true } }),
    prisma.opportunity.aggregate({ where: { ...on, status: "WON", closedAt: thisYear }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.opportunity.findFirst({ where: { ...on, status: "WON" }, orderBy: { closedAt: { sort: "desc", nulls: "last" } }, select: { id: true, name: true, closedAt: true } }),
    prisma.salesMeeting.aggregate({ where: { ...on, status: "COMPLETED" }, _max: { completedAt: true } }),
    prisma.salesMeeting.findFirst({ where: { ...on, status: "SCHEDULED", scheduledAt: { gte: now } }, orderBy: { scheduledAt: "asc" }, select: { title: true, scheduledAt: true } }),
    prisma.salesMeeting.count({ where: on }),
    prisma.salesMeeting.count({ where: { ...on, status: "COMPLETED", scheduledAt: thisYear } }),
    prisma.salesTask.count({ where: { ...pending, ...liveTask } }),
    prisma.salesTask.count({ where: { ...pending, ...liveTask, dueOn: { lt: officeDateOf(now) } } }),
    prisma.salesComment.count({ where: { entity: "SALES_ACCOUNT", entityId: accountId, ...commentKindScopeFor(actor) } }),
  ])
  const of = (status: string) => byStatus.find((r) => r.status === status)
  const money = (value: Parameters<typeof toMoneyString>[0] | null | undefined) => (value ? toMoneyString(value) : null)
  const moments = [...byStatus.map((r) => r._max.lastActivityAt), lastMeeting._max.completedAt].filter((d): d is Date => d !== null)

  return {
    facts: {
      openDealCount: of("ONGOING")?._count._all ?? 0,
      openDealAmount: money(of("ONGOING")?._sum.amount),
      wonThisYearCount: wonYear._count._all,
      wonThisYearAmount: money(wonYear._sum.amount),
      wonCount: of("WON")?._count._all ?? 0,
      wonAmount: money(of("WON")?._sum.amount),
      lastSale: lastSale ? { id: lastSale.id, name: lastSale.name, closedAt: lastSale.closedAt?.toISOString() ?? null } : null,
      lastActivityAt: moments.length > 0 ? new Date(Math.max(...moments.map((d) => d.getTime()))).toISOString() : null,
      nextMeeting: nextMeeting ? { title: nextMeeting.title, scheduledAt: nextMeeting.scheduledAt.toISOString() } : null,
      meetingsThisYear,
    },
    counts: { contacts, opportunities: byStatus.reduce((n, r) => n + r._count._all, 0), meetings, tasks, lateTasks, remarks },
  }
}
