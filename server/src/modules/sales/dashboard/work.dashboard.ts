/**
 * The records behind each line of "What needs doing". The rules are here once:
 * the number on the line, the list under it and the count for each person all
 * read the same `where`, so they cannot disagree.
 */

import prisma from "../../../config/prisma"
import type { Prisma } from "../../../generated/prisma/client"
import { addDays } from "../../../utils/dates"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { toMoneyString } from "../../payroll/payroll.money"
import { liveContact } from "../contacts/contact.live"
import { waitingForMinutesWhere } from "../meetings/minutes.waiting"
import { QUIET_DAYS, STUCK_DAYS } from "../sales.thresholds"
import type { SalesWorkList, SalesWorkloadRow } from "../sales.types"
import { assertMaySeeTeam, attendingFor, ownerFilter, salesPeople, subjectOf, type Subject } from "./dashboard.subject"
import type { WorkKey } from "./dashboard.validators"
import { liveTask } from "../tasks/task.live"

const MS_PER_DAY = 86_400_000
/** How far ahead the closing-soon row looks. */
export const CLOSING_DAYS = 30
/** "This week" for meetings: today and the six days after it. */
export const WEEK_DAYS = 7
/** A list on the page is a first look. The full list has its own page. */
const LIST_LIMIT = 20

export function workWheres(subject: Subject, now: Date) {
  // Office-local start of today, not the current instant. `expectedCloseDate`
  // is date-only at UTC midnight, so a window opening at "now" drops
  // everything due today the moment midnight passes.
  const today = officeDateOf(now)
  const daysAgo = (days: number) => new Date(now.getTime() - days * MS_PER_DAY)
  const owned = ownerFilter(subject.employeeIds)
  const open = { ...owned, status: "ONGOING" as const }
  const pending = {
    status: "PENDING" as const,
    ...(subject.employeeIds ? { assignedToEmployeeId: { in: subject.employeeIds } } : {}),
  }
  // Meetings run on instants, so "today" is the office day's own start and end.
  const meetingsBefore = (day: Date) => ({
    status: "SCHEDULED" as const,
    ...attendingFor(subject),
    scheduledAt: { gte: officeInstantOf(today, "00:00"), lt: officeInstantOf(day, "00:00") },
  })
  return {
    closing: {
      ...open,
      expectedCloseDate: { gte: today, lte: new Date(today.getTime() + CLOSING_DAYS * MS_PER_DAY) },
    } satisfies Prisma.OpportunityWhereInput,
    quiet: { ...open, lastActivityAt: { lt: daysAgo(QUIET_DAYS) } } satisfies Prisma.OpportunityWhereInput,
    stuck: { ...open, stageChangedAt: { lt: daysAgo(STUCK_DAYS) } } satisfies Prisma.OpportunityWhereInput,
    unverified: {
      ...owned,
      contacts: { none: { status: "VERIFIED", ...liveContact } },
    } satisfies Prisma.SalesAccountWhereInput,
    tasks: { ...pending, dueOn: { lte: today } } satisfies Prisma.SalesTaskWhereInput,
    tasksOverdue: { ...pending, dueOn: { lt: today } } satisfies Prisma.SalesTaskWhereInput,
    meetings: meetingsBefore(addDays(today, WEEK_DAYS)) satisfies Prisma.SalesMeetingWhereInput,
    meetingsToday: meetingsBefore(addDays(today, 1)) satisfies Prisma.SalesMeetingWhereInput,
    minutes: waitingForMinutesWhere(subject.employeeIds, now),
  }
}

const iso = (date: Date | null) => date?.toISOString() ?? null
const NAME = { select: { name: true } }
const FULL_NAME = { select: { fullName: true } }

async function deals(
  where: Prisma.OpportunityWhereInput,
  dateField: "expectedCloseDate" | "lastActivityAt" | "stageChangedAt"
): Promise<SalesWorkList> {
  const [total, rows] = await Promise.all([
    prisma.opportunity.count({ where }),
    prisma.opportunity.findMany({
      where,
      orderBy: [{ [dateField]: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true, name: true, amount: true, expectedCloseDate: true, lastActivityAt: true, stageChangedAt: true,
        salesAccount: NAME, owner: FULL_NAME,
      },
    }),
  ])
  return {
    total,
    rows: rows.map((row) => ({
      id: row.id,
      title: row.name,
      account: row.salesAccount.name,
      amount: row.amount === null ? null : toMoneyString(row.amount),
      on: iso(row[dateField]),
      who: row.owner.fullName,
      href: `/opportunities/${row.id}`,
    })),
  }
}

async function meetings(where: Prisma.SalesMeetingWhereInput): Promise<SalesWorkList> {
  const [total, rows] = await Promise.all([
    prisma.salesMeeting.count({ where }),
    prisma.salesMeeting.findMany({
      where,
      orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true, title: true, scheduledAt: true, salesAccountId: true, salesAccount: NAME,
        attendees: { where: { side: "OURS" }, select: { employee: FULL_NAME } },
      },
    }),
  ])
  return {
    total,
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      account: row.salesAccount.name,
      on: iso(row.scheduledAt),
      who: row.attendees.flatMap((a) => (a.employee ? [a.employee.fullName] : [])).join(", ") || null,
      href: `/accounts/${row.salesAccountId}`,
    })),
  }
}

async function tasks(where: Prisma.SalesTaskWhereInput): Promise<SalesWorkList> {
  const [total, rows] = await Promise.all([
    prisma.salesTask.count({ where: { ...where, ...liveTask } }),
    prisma.salesTask.findMany({
      where: { ...where, ...liveTask },
      orderBy: [{ dueOn: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: {
        id: true, title: true, dueOn: true, opportunityId: true, salesAccountId: true, salesAccount: NAME, assignedTo: FULL_NAME,
      },
    }),
  ])
  return {
    total,
    rows: rows.map((row) => ({
      id: row.id,
      title: row.title,
      account: row.salesAccount?.name ?? null,
      on: iso(row.dueOn),
      who: row.assignedTo.fullName,
      href: row.opportunityId
        ? `/opportunities/${row.opportunityId}`
        : row.salesAccountId
          ? `/accounts/${row.salesAccountId}`
          : "/tasks?due=now",
    })),
  }
}

async function accounts(where: Prisma.SalesAccountWhereInput): Promise<SalesWorkList> {
  const [total, rows] = await Promise.all([
    prisma.salesAccount.count({ where }),
    prisma.salesAccount.findMany({
      where,
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: LIST_LIMIT,
      select: { id: true, name: true, owner: FULL_NAME },
    }),
  ])
  return {
    total,
    rows: rows.map((row) => ({
      id: row.id, title: row.name, account: null, on: null, who: row.owner.fullName, href: `/accounts/${row.id}`,
    })),
  }
}

/** The first records behind one line, the oldest or soonest first. */
export async function listWork(
  query: { key: WorkKey; employeeId?: string; now?: Date },
  actor: AccessTokenPayload
): Promise<SalesWorkList> {
  const { subject } = await subjectOf(query.employeeId, actor)
  const where = workWheres(subject, query.now ?? new Date())
  switch (query.key) {
    case "closing": return deals(where.closing, "expectedCloseDate")
    case "quiet": return deals(where.quiet, "lastActivityAt")
    case "stuck": return deals(where.stuck, "stageChangedAt")
    case "tasks": return tasks(where.tasks)
    case "meetings": return meetings(where.meetings)
    case "minutes": return meetings(where.minutes)
    case "unverified": return accounts(where.unverified)
  }
}

/** How much of each kind of work every person has. One read for each kind, not for each person. */
export async function getWorkload(actor: AccessTokenPayload, now = new Date()): Promise<SalesWorkloadRow[]> {
  await assertMaySeeTeam(actor)
  const people = await salesPeople()
  const where = workWheres({ employeeIds: people.map((row) => row.id), userIds: null }, now)
  const dealsOf = async (filter: Prisma.OpportunityWhereInput) => {
    const rows = await prisma.opportunity.groupBy({ by: ["ownerEmployeeId"], where: filter, _count: { _all: true } })
    return new Map(rows.map((row) => [row.ownerEmployeeId, row._count._all]))
  }
  const [closing, quiet, stuck, taskRows, accountRows] = await Promise.all([
    dealsOf(where.closing),
    dealsOf(where.quiet),
    dealsOf(where.stuck),
    prisma.salesTask.groupBy({ by: ["assignedToEmployeeId"], where: { ...where.tasks, ...liveTask }, _count: { _all: true } }),
    prisma.salesAccount.groupBy({ by: ["ownerEmployeeId"], where: where.unverified, _count: { _all: true } }),
  ])
  const tasksOf = new Map(taskRows.map((row) => [row.assignedToEmployeeId, row._count._all]))
  const accountsOf = new Map(accountRows.map((row) => [row.ownerEmployeeId, row._count._all]))
  return people.map(({ id, fullName }) => ({
    employeeId: id,
    employeeName: fullName,
    closing: closing.get(id) ?? 0,
    quiet: quiet.get(id) ?? 0,
    stuck: stuck.get(id) ?? 0,
    tasks: tasksOf.get(id) ?? 0,
    unverified: accountsOf.get(id) ?? 0,
  }))
}
