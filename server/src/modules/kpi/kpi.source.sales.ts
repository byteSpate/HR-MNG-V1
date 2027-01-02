/**
 * New opportunities, customer visits and follow-ups on time, read from Sales.
 * This file never writes. Each one reads a fact that was saved at the time and
 * that later edits cannot move: the first owner, the people who were there, the
 * first due day and the moment Done was pressed.
 */

import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import { addDays, formatDateOnly } from "../../utils/dates"
import { officeDateOf, officeInstantOf } from "../attendance/attendance.time"
import type { KpiPeriodRange } from "./kpi.period"
import { onAccountsOf, PEOPLE_SELECT, sharersOf, teamsOf } from "./kpi.source.team"
import type { Db, EvidenceItem, SourceInput } from "./kpi.sources"
import { liveTask } from "../sales/tasks/task.live"

type ByEmployee = Map<string, EvidenceItem[]>

const officeDay = (at: Date) => formatDateOnly(officeDateOf(at))

const listsFor = (employeeIds: string[]): ByEmployee => new Map(employeeIds.map((id) => [id, []]))

/* ---- new opportunities ---- */

/** A deal handed over to the Software team is a copy of a deal that was already counted, so it is left out. */
const openedIn = ({ start, end }: KpiPeriodRange) =>
  ({ handedOverFromId: null, createdAt: { gte: start, lt: end } }) satisfies Prisma.OpportunityWhereInput

export async function openedByEmployee({ employeeIds, period }: SourceInput, db: Db): Promise<ByEmployee> {
  const rows = await db.opportunity.findMany({
    where: { ...openedIn(period), OR: [{ firstOwnerEmployeeId: { in: employeeIds } }, onAccountsOf(employeeIds)] },
    select: { id: true, serial: true, firstOwnerEmployeeId: true, createdAt: true, ...PEOPLE_SELECT },
    orderBy: [{ createdAt: "asc" }, { serial: "asc" }],
  })
  const teams = await teamsOf(employeeIds, db)
  const lists = listsFor(employeeIds)
  for (const row of rows) {
    for (const employeeId of sharersOf(row, row.firstOwnerEmployeeId, teams)) {
      lists.get(employeeId)?.push({ id: row.id, serial: row.serial, on: officeDay(row.createdAt), counted: true })
    }
  }
  return lists
}

/** Of the whole company: without a first owner we cannot say whose. */
export const countOpenedWithNoOwner = (period: KpiPeriodRange) =>
  prisma.opportunity.count({ where: { ...openedIn(period), firstOwnerEmployeeId: null } })

/* ---- customer visits and meetings ---- */

/** `mode` null means any place. */
function completedMeetings({ employeeIds, period, today }: SourceInput, db: Db, mode: "CUSTOMER_SITE" | null) {
  const endOfToday = officeInstantOf(addDays(today, 1), "00:00")
  return db.salesMeeting.findMany({
    where: {
      status: "COMPLETED",
      completedMode: mode ?? { not: null },
      completedEmployeeIds: { hasSome: employeeIds },
      scheduledAt: { gte: period.start, lt: period.end < endOfToday ? period.end : endOfToday },
    },
    select: { id: true, salesAccountId: true, scheduledAt: true, completedEmployeeIds: true },
    orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
  })
}

export async function meetingsByEmployee(input: SourceInput, db: Db): Promise<ByEmployee> {
  const lists = listsFor(input.employeeIds)
  for (const row of await completedMeetings(input, db, null)) {
    for (const employeeId of row.completedEmployeeIds) {
      lists.get(employeeId)?.push({ id: row.id, serial: null, on: officeDay(row.scheduledAt), counted: true })
    }
  }
  return lists
}

/**
 * "I did this" with the type Visit follow-up. A planned task is left out, because
 * "follow up on the visit" can be a call. `firstDueOn` is the day the person said
 * they went, and later edits do not move it.
 */
const loggedVisit = {
  loggedDone: true,
  status: "DONE",
  type: "VISIT_FOLLOW_UP",
  salesAccountId: { not: null },
} satisfies Prisma.SalesTaskWhereInput

/** Each customer once in the period, on the day of the first visit (the KPI files ask for 30 different accounts). */
export async function accountsVisitedByEmployee(input: SourceInput, db: Db): Promise<ByEmployee> {
  const { employeeIds, period } = input
  const visits: Array<{ id: string; employeeId: string; accountId: string; on: string }> = []
  for (const row of await completedMeetings(input, db, "CUSTOMER_SITE")) {
    for (const employeeId of row.completedEmployeeIds) {
      visits.push({ id: row.id, employeeId, accountId: row.salesAccountId, on: officeDay(row.scheduledAt) })
    }
  }
  const logs = await db.salesTask.findMany({
    where: { ...loggedVisit, ...liveTask, assignedToEmployeeId: { in: employeeIds }, firstDueOn: daysOf(period) },
    select: { id: true, assignedToEmployeeId: true, salesAccountId: true, firstDueOn: true },
  })
  for (const row of logs) {
    visits.push({ id: row.id, employeeId: row.assignedToEmployeeId, accountId: row.salesAccountId!, on: formatDateOnly(row.firstDueOn!) })
  }
  visits.sort((a, b) => a.on.localeCompare(b.on) || a.id.localeCompare(b.id))

  const lists = listsFor(employeeIds)
  const seen = new Set<string>()
  for (const { id, employeeId, accountId, on } of visits) {
    const key = `${employeeId} ${accountId}`
    if (seen.has(key)) continue
    seen.add(key)
    lists.get(employeeId)?.push({ id, serial: null, on, counted: true })
  }
  return lists
}

/**
 * The day is `scheduledAt`: it cannot change once the meeting is completed, and
 * a visit on the 31st that is completed on the 2nd belongs to the 31st. Two
 * meetings with one customer on one day are one visit.
 */
export async function visitsByEmployee(input: SourceInput, db: Db): Promise<ByEmployee> {
  const { employeeIds } = input
  const rows = await completedMeetings(input, db, "CUSTOMER_SITE")
  const lists = listsFor(employeeIds)
  const seen = new Set<string>()
  for (const row of rows) {
    const on = officeDay(row.scheduledAt)
    for (const employeeId of row.completedEmployeeIds) {
      const visit = `${employeeId} ${row.salesAccountId} ${on}`
      if (seen.has(visit)) continue
      seen.add(visit)
      lists.get(employeeId)?.push({ id: row.id, serial: null, on, counted: true })
    }
  }
  return lists
}

/** Old visits that were edited after they were completed, so we cannot be sure who was there. */
export const countUnsureVisits = (employeeId: string, period: KpiPeriodRange) => countUnsure(employeeId, period, "CUSTOMER_SITE")
export const countUnsureMeetings = (employeeId: string, period: KpiPeriodRange) => countUnsure(employeeId, period)

const countUnsure = (employeeId: string, period: KpiPeriodRange, mode?: "CUSTOMER_SITE") =>
  prisma.salesMeeting.count({
    where: {
      status: "COMPLETED", completedMode: null, mode,
      scheduledAt: { gte: period.start, lt: period.end }, attendees: { some: { side: "OURS", employeeId } },
    },
  })

/* ---- follow-ups on time ---- */

/** Work for a customer with a due day. Not Project work, not "I did this", and not what was cancelled. */
const followUp = {
  salesAccountId: { not: null },
  origin: { not: "PROJECT" },
  loggedDone: false,
  status: { not: "CANCELLED" },
} satisfies Prisma.SalesTaskWhereInput

/** Due days are dates with no time, so the period is turned into days first. */
const daysOf = ({ start, end }: KpiPeriodRange) => ({ gte: officeDateOf(start), lt: officeDateOf(end) })

/**
 * On time means that Done was pressed on or before the first due day. One that
 * is not done counts against the person from the day after. Until then it is
 * left out, because nothing is late yet.
 */
export async function followUpsByEmployee({ employeeIds, period, today }: SourceInput, db: Db): Promise<ByEmployee> {
  const rows = await db.salesTask.findMany({
    where: {
      ...followUp, ...liveTask,
      assignedToEmployeeId: { in: employeeIds },
      firstDueOn: daysOf(period),
      OR: [{ status: "DONE", doneMarkedAt: { not: null } }, { status: "PENDING", firstDueOn: { lt: today } }],
    },
    select: { id: true, assignedToEmployeeId: true, firstDueOn: true, doneMarkedAt: true },
    orderBy: [{ firstDueOn: "asc" }, { id: "asc" }],
  })
  const lists = listsFor(employeeIds)
  for (const row of rows) {
    const on = formatDateOnly(row.firstDueOn!)
    const doneOn = row.doneMarkedAt && officeDay(row.doneMarkedAt)
    lists.get(row.assignedToEmployeeId)?.push({ id: row.id, serial: null, on, counted: doneOn !== null && doneOn <= on, doneOn })
  }
  return lists
}

/** Old tasks whose first due day, or the moment they were done, is not known. */
export const countUnsureFollowUps = (employeeId: string, period: KpiPeriodRange) =>
  prisma.salesTask.count({
    where: {
      ...followUp, ...liveTask,
      assignedToEmployeeId: employeeId,
      OR: [
        { firstDueOn: null, dueOn: daysOf(period) },
        { firstDueOn: daysOf(period), status: "DONE", doneMarkedAt: null },
      ],
    },
  })
