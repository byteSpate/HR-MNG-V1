/**
 * The weekly funnel report (owner, 2026-12-31): what each person did on their
 * deals from Sunday to Thursday. The page and the Thursday email both read
 * this, so they cannot disagree.
 *
 * Work is counted on the day it was saved, by the person who saved it. Friday
 * and Saturday belong to the week that follows them, so nothing is lost
 * between two reports.
 */

import prisma from "../../../config/prisma"
import type { Prisma, SalesTrack } from "../../../generated/prisma/client"
import { addDays, formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { officeDateOf, officeInstantOf } from "../../attendance/attendance.time"
import { dec, sum, toMoneyString } from "../../payroll/payroll.money"
import { canWorkAccounts } from "../sales.eligibility"
import { firstStageFor, STAGE_LABEL } from "../sales.stages"
import { weekEndOf, weekStartOf } from "../sales.week"
import { sharePerPerson } from "./funnel.members"
import { liveTask } from "../tasks/task.live"

/** A deal, as a line of the report names it. */
export interface ReportDeal {
  opportunityId: string
  serial: string
  name: string
  accountName: string
}

export interface WeeklyFunnelPerson {
  employeeId: string
  employeeName: string
  salesTeam: SalesTrack | null
  added: ReportDeal[]
  stages: (ReportDeal & { kind: "TECHNICAL" | "SALES"; stage: string; reachedOn: string })[]
  quotes: (ReportDeal & { amount: string })[]
  /** `amount` is null when the deal has no price. */
  won: (ReportDeal & { amount: string | null })[]
  lost: (ReportDeal & { status: "LOST" | "CANCELLED"; reason: string | null })[]
  meetings: { id: string; title: string; accountName: string }[]
  tasks: { id: string; title: string; accountName: string | null }[]
  /** Their funnel now: ongoing and quoted. Null when nothing has a price. */
  funnelCount: number
  funnelValue: string | null
}

export interface WeeklyFunnelReport {
  /** The Sunday and the Thursday. */
  weekStart: string
  weekEnd: string
  people: WeeklyFunnelPerson[]
}

const DEAL = { id: true, serial: true, name: true, salesAccount: { select: { name: true } } } as const satisfies Prisma.OpportunitySelect

const dealOf = (row: { id: string; serial: string; name: string; salesAccount: { name: string } }): ReportDeal => ({
  opportunityId: row.id, serial: row.serial, name: row.name, accountName: row.salesAccount.name,
})

const priceOf = (amount: Prisma.Decimal | null) => (amount === null ? null : toMoneyString(dec(amount)))

export async function getWeeklyFunnelReport(week?: string, now: Date = new Date()): Promise<WeeklyFunnelReport> {
  const weekStart = week ? parseDateOnly(week) : weekStartOf(officeDateOf(now))
  // From the Friday before to the end of the Thursday.
  const inWeek = { gte: officeInstantOf(addDays(weekStart, -2), "00:00"), lt: officeInstantOf(addDays(weekStart, 5), "00:00") }

  const staff = await prisma.employee.findMany({
    // The same people as the Funnel's team list.
    where: { user: { salesRole: { not: null } } },
    select: {
      id: true, fullName: true, salesTeam: true, employmentStatus: true, lastWorkingDay: true,
      user: { select: { id: true, salesRole: true, isActive: true } },
    },
    orderBy: { fullName: "asc" },
  })
  const people = staff.filter((p) =>
    canWorkAccounts({ salesRole: p.user.salesRole, employmentStatus: p.employmentStatus, lastWorkingDay: p.lastWorkingDay, loginActive: p.user.isActive }, now)
  )
  const ids = people.map((p) => p.id)
  const userIds = people.map((p) => p.user.id)

  const [added, stages, quotes, closed, meetings, tasks, open] = await Promise.all([
    prisma.opportunity.findMany({
      where: { createdBy: { in: userIds }, createdAt: inWeek }, select: { ...DEAL, createdBy: true }, orderBy: { createdAt: "asc" },
    }),
    prisma.opportunityStageEntry.findMany({
      where: { createdBy: { in: userIds }, createdAt: inWeek },
      select: { kind: true, technicalStage: true, salesStage: true, reachedOn: true, createdBy: true, opportunity: { select: { ...DEAL, track: true, status: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.opportunityQuote.findMany({
      where: { createdBy: { in: userIds }, createdAt: inWeek },
      select: { amount: true, createdBy: true, opportunity: { select: DEAL } }, orderBy: { createdAt: "asc" },
    }),
    prisma.opportunity.findMany({
      where: { status: { not: "ONGOING" }, closedAt: inWeek, OR: [{ wonByEmployeeId: { in: ids } }, { ownerEmployeeId: { in: ids } }] },
      select: { ...DEAL, status: true, statusReason: true, amount: true, wonByEmployeeId: true, ownerEmployeeId: true }, orderBy: { closedAt: "asc" },
    }),
    prisma.salesMeeting.findMany({
      where: { status: "COMPLETED", completedAt: inWeek, completedEmployeeIds: { hasSome: ids } },
      select: { id: true, title: true, completedEmployeeIds: true, salesAccount: { select: { name: true } } }, orderBy: { scheduledAt: "asc" },
    }),
    prisma.salesTask.findMany({
      where: {
        ...liveTask, assignedToEmployeeId: { in: ids }, status: "DONE",
        // "I did this" is saved already done, so it has no moment of pressing Done.
        OR: [{ doneMarkedAt: inWeek }, { loggedDone: true, createdAt: inWeek }],
      },
      select: { id: true, title: true, assignedToEmployeeId: true, salesAccount: { select: { name: true } } }, orderBy: { createdAt: "asc" },
    }),
    prisma.opportunity.groupBy({
      by: ["salesAccountId", "ownerEmployeeId", "track"],
      where: { status: "ONGOING", offeredOn: { not: null } }, _count: { _all: true }, _sum: { amount: true },
    }),
  ])

  const accounts = await prisma.salesAccount.findMany({
    where: { id: { in: [...new Set(open.map((g) => g.salesAccountId))] } },
    select: { id: true, ownerEmployeeId: true, assignments: { select: { employeeId: true } } },
  })
  const funnels = sharePerPerson(
    open.map((g) => ({ ...g, count: g._count._all, amount: g._sum.amount === null ? null : dec(g._sum.amount) })),
    accounts.map((a) => ({ id: a.id, ownerEmployeeId: a.ownerEmployeeId, assigneeIds: a.assignments.map((x) => x.employeeId) })),
    new Map(people.map((p) => [p.id, p.salesTeam]))
  )

  return {
    weekStart: formatDateOnly(weekStart),
    weekEnd: formatDateOnly(weekEndOf(weekStart)),
    people: people.map((person) => {
      const userId = person.user.id
      const funnel = funnels.get(person.id)
      return {
        employeeId: person.id,
        employeeName: person.fullName,
        salesTeam: person.salesTeam,
        added: added.filter((d) => d.createdBy === userId).map(dealOf),
        stages: stages
          .filter((e) => e.createdBy === userId)
          // The first stage comes with adding the deal, and is not a move.
          .filter((e) => e.kind === "SALES" || e.technicalStage !== firstStageFor(e.opportunity.track))
          .map((e) => ({
            ...dealOf(e.opportunity), kind: e.kind,
            stage: e.kind === "TECHNICAL" ? STAGE_LABEL[e.technicalStage!] : sentence(e.salesStage!), reachedOn: formatDateOnly(e.reachedOn),
          })),
        quotes: quotes.filter((q) => q.createdBy === userId).map((q) => ({ ...dealOf(q.opportunity), amount: toMoneyString(dec(q.amount)) })),
        won: closed.filter((d) => d.status === "WON" && d.wonByEmployeeId === person.id).map((d) => ({ ...dealOf(d), amount: priceOf(d.amount) })),
        lost: closed.flatMap((d) =>
          (d.status === "LOST" || d.status === "CANCELLED") && d.ownerEmployeeId === person.id
            ? [{ ...dealOf(d), status: d.status, reason: d.statusReason }] : []
        ),
        meetings: meetings.filter((m) => m.completedEmployeeIds.includes(person.id)).map((m) => ({ id: m.id, title: m.title, accountName: m.salesAccount.name })),
        tasks: tasks.filter((t) => t.assignedToEmployeeId === person.id).map((t) => ({ id: t.id, title: t.title, accountName: t.salesAccount?.name ?? null })),
        funnelCount: funnel?.count ?? 0,
        funnelValue: funnel?.amount ? toMoneyString(funnel.amount) : null,
      }
    }),
  }
}

/** "PURCHASE_ORDER_RECEIVED" to "Purchase order received". */
const sentence = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ")

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const moneyIn = (rows: { amount: string | null }[]) => sum(rows.map((r) => dec(r.amount ?? 0)))

/** One person's week in a line, for the email. Only what happened is named. */
export function weekInWords(person: WeeklyFunnelPerson, taka: (amount: ReturnType<typeof sum>) => string): string {
  const parts = [
    person.added.length && plural(person.added.length, "deal added", "deals added"),
    person.stages.length && plural(person.stages.length, "stage update", "stage updates"),
    person.quotes.length && `${plural(person.quotes.length, "quote", "quotes")} (${taka(moneyIn(person.quotes))})`,
    person.won.length && `${person.won.length} won (${taka(moneyIn(person.won))})`,
    person.lost.length && `${person.lost.length} lost or cancelled`,
    person.meetings.length && plural(person.meetings.length, "meeting", "meetings"),
    person.tasks.length && plural(person.tasks.length, "task done", "tasks done"),
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(", ") : "Nothing saved this week"
}
