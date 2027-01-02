/**
 * The Sales Hub landing page, in two bands.
 *
 * **Band 1 is my quarter and my year** — the target in taka, what was won
 * against it, and the margin on what was won. **Band 2 is what needs doing**,
 * and it is the half that makes this page operational rather than
 * decorative. An admin asking for the whole team gets the same two bands,
 * with every roll-up row naming the person it is about.
 *
 * Targets come from `target.plan.ts`: one yearly amount split over the
 * quarters, each ended quarter's shortfall carried into the next. The team's
 * figures are each person's plan added up — carrying is per person, so one
 * person's extra never covers another's shortfall.
 *
 * Presentation-ready, as every dashboard in this codebase is: the tone comes
 * from `dashboard.tone.ts`, so a threshold lives in one file rather than in
 * five components that agreed once. The client renders what it is given and
 * decides nothing.
 *
 * Band 2 has seven rows: phase 3 brought meetings and tasks (revision §24.22)
 * and phase 4 meetings with no minutes (§25.29), so `notBuilt` is empty. It
 * stays in the payload for the next thing that is not built: an absent row
 * must be named, never shown as zero.
 */

import prisma from "../../../config/prisma"
import type { SalesTrack } from "../../../generated/prisma/client"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { addDays } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"
import { bdt } from "../../dashboard/dashboard.format"
import { toneFor } from "../../dashboard/dashboard.tone"
import type { DashboardStat } from "../../dashboard/dashboard.types"
import { dec, sum, toMoneyString, type Money } from "../../payroll/payroll.money"
import { SELLER_ROLES } from "../sales.access"
import { emptyForecast, forecastByOwner, forecastTotals } from "../sales.forecast"
import { removalActionRows } from "./removal.dashboard"
import { marginTotal, type MarginTotal } from "../sales.margin"
import { WAITING_DAYS } from "../meetings/minutes.waiting"
import { weekStartOf } from "../sales.week"
import { QUIET_DAYS, STUCK_DAYS } from "../sales.thresholds"
import { currentQuarter, quarterOf, quarterRange } from "../targets/sales.quarters"
import { planQuarters, quarterOfDate, sumPlans, type PlannedQuarter, type TargetRange } from "../targets/target.plan"
import { phasesOf, presentQuarter, targetRange, winsByQuarter, yearRange } from "../targets/target.service"
import type { DashboardPart } from "./dashboard.validators"
import type { SalesActionRow, SalesDashboardPart, SalesDashboardPayload, SalesPerson, SalesTeamRow } from "../sales.types"
import { endedByQuarter, monthsWon, percentOfTarget } from "./charts.dashboard"
import { assertMaySeeTeam, attendingFor, ownerFilter, salesPeople, subjectOf, type Subject } from "./dashboard.subject"
import { CLOSING_DAYS, workWheres } from "./work.dashboard"
import { liveTask } from "../tasks/task.live"

export { ALL_EMPLOYEES } from "./dashboard.subject"

export interface SalesDashboardQuery {
  /** A uuid, or the literal "all" for the team roll-up. */
  employeeId?: string
  /** Injected so a test can pin the quarter. Production passes nothing. */
  now?: Date
}

/** A won deal, as much of it as this page needs. */
type Win = {
  wonByEmployeeId: string | null
  amount: Money | null
  closedAt: Date | null
  track: SalesTrack
  /** The margin lives on the products, so they come with the deal. */
  lines: { lineValue: Money | null; marginPercent: Money | null }[]
}

/** Count and value of a set of deals, with the unpriced ones named rather than zeroed. */
function money(deals: { amount: unknown }[]): { count: number; value: string; unpriced: number } {
  const priced = deals.filter((deal) => deal.amount !== null && deal.amount !== undefined)
  return {
    count: deals.length,
    value: toMoneyString(sum(priced.map((deal) => dec(deal.amount as never)))),
    unpriced: deals.length - priced.length,
  }
}

const plural = (count: number, word: string, many = `${word}s`) => `${count} ${count === 1 ? word : many}`
const sumCounts = (values: number[]) => values.reduce((a, b) => a + b, 0)
const withUnpriced = (text: string, unpriced: number) =>
  unpriced > 0 ? `${text}, ${unpriced} with no price yet` : text
/** `part` as a percentage of `whole`. Callers only ask when `whole` is above zero. */
const percentOf = (part: Money, whole: Money) => Number(part.dividedBy(whole).times(100))
const moneyOrNull = (value: Money | null) => (value === null ? null : toMoneyString(value))

/**
 * Distinct accounts somebody actually did something on, in a window.
 *
 * *Worked on* is an action, so it is counted from actions (C4). Two sources,
 * and the choice of both is deliberate:
 *
 * - **Communications** carry a frozen `employeeId` — authorship survives the
 *   account changing hands — and an `occurredAt` that records when the call
 *   happened rather than when it was typed.
 * - **Opportunity changes** are read from the **audit log**, not from the
 *   opportunity row. `ownerEmployeeId` is the *current* owner, so counting on
 *   it would hand a new owner credit for work they did not do and take it from
 *   the person who did. And `lastActivityAt` holds only the most recent touch,
 *   so a deal worked in Q1 and again in Q3 would vanish from Q1 entirely — a
 *   later edit silently rewriting an earlier quarter. An audit row is written
 *   once, attributed to the actor, and never moves.
 *
 * - **Completed meetings** are the third source C4 names: a meeting that
 *   happened, attended on our side, counted in the window it was held.
 */
async function accountsWorkedOn(
  subject: Subject,
  window?: { gte: Date; lt: Date }
): Promise<number> {
  const [communications, audits, meetings] = await Promise.all([
    prisma.salesCommunication.findMany({
      where: {
        ...(subject.employeeIds ? { employeeId: { in: subject.employeeIds } } : {}),
        ...(window ? { occurredAt: window } : {}),
      },
      select: { salesAccountId: true },
    }),
    prisma.auditLog.findMany({
      where: {
        entity: "OPPORTUNITY",
        ...(subject.userIds
          ? subject.userIds.length === 1
            ? { changedBy: subject.userIds[0] }
            : { changedBy: { in: subject.userIds } }
          : {}),
        ...(window ? { changedAt: window } : {}),
      },
      select: { entityId: true },
    }),
    prisma.salesMeeting.findMany({
      where: {
        status: "COMPLETED",
        ...attendingFor(subject),
        ...(window ? { scheduledAt: window } : {}),
      },
      select: { salesAccountId: true },
    }),
  ])

  const ids = new Set<string>()
  for (const row of communications) ids.add(row.salesAccountId)
  for (const row of meetings) ids.add(row.salesAccountId)

  // The audit row knows which opportunity moved, not which account it hangs
  // off. One extra query rather than one per row.
  const touched = [...new Set(audits.map((row) => row.entityId))]
  if (touched.length > 0) {
    const opportunities = await prisma.opportunity.findMany({
      where: { id: { in: touched } },
      select: { salesAccountId: true },
    })
    for (const row of opportunities) ids.add(row.salesAccountId)
  }
  return ids.size
}

/** Everything in Band 1 that is not a win: open, lost and cancelled deals, and the all-time count. */
async function pipelineFor(subject: Subject, calendarYear: number, quarter: number) {
  const { start, end } = quarterRange(calendarYear, quarter)
  const window = { gte: start, lt: end }
  const owned = ownerFilter(subject.employeeIds)

  const [ongoing, lost, cancelled, total] = await Promise.all([
    prisma.opportunity.findMany({ where: { ...owned, status: "ONGOING" }, select: { amount: true } }),
    prisma.opportunity.count({ where: { ...owned, status: "LOST", closedAt: window } }),
    prisma.opportunity.count({ where: { ...owned, status: "CANCELLED", closedAt: window } }),
    prisma.opportunity.count({ where: owned }),
  ])

  return { ongoing: money(ongoing), lost, cancelled, total }
}

/**
 * Deals these people won in the year. Two filters do the work, and both are
 * load-bearing: `wonByEmployeeId`, because credit belongs to whoever ran the
 * deal on the day it was won and does not follow the account (C3); and
 * `status: WON`, because the winner id survives a reopen, so a deal won,
 * reopened and then lost still carries it.
 */
function winsInYear(employeeIds: string[], calendarYear: number): Promise<Win[]> {
  return prisma.opportunity.findMany({
    where: {
      wonByEmployeeId: employeeIds.length === 1 ? employeeIds[0] : { in: employeeIds },
      status: "WON",
      closedAt: yearRange(calendarYear),
    },
    select: {
      wonByEmployeeId: true,
      amount: true,
      closedAt: true,
      track: true,
      lines: { select: { lineValue: true, marginPercent: true } },
    },
  })
}

/** Band 2. Only rows with a table behind them; see the module comment. */
async function actionRows(
  subject: Subject,
  now: Date,
  /** Whose own week to report on: a Sales User reading their overview, or null for the roll-up. */
  writerEmployeeId: string | null
): Promise<SalesActionRow[]> {
  const where = workWheres(subject, now)

  // A writer reads their own figures; everybody else reads the roll-up.
  const mine = writerEmployeeId
  const weekStart = weekStartOf(officeDateOf(now))
  const lastWeekStart = addDays(weekStart, -7)

  const [closing, unverified, quiet, stuck, meetingsToday, meetingsWeek, tasksDue, tasksOverdue, minutesWaiting, salesUsers, myFunnelOpen, funnelReviewed] = await Promise.all([
    prisma.opportunity.count({ where: where.closing }),
    prisma.salesAccount.count({ where: where.unverified }),
    prisma.opportunity.count({ where: where.quiet }),
    prisma.opportunity.count({ where: where.stuck }),
    prisma.salesMeeting.count({ where: where.meetingsToday }),
    prisma.salesMeeting.count({ where: where.meetings }),
    prisma.salesTask.count({ where: { ...where.tasks, ...liveTask } }),
    prisma.salesTask.count({ where: { ...where.tasksOverdue, ...liveTask } }),
    // The Meeting Minutes page's own rule, so this row, its badge and that
    // page's "Waiting for minutes" can never disagree.
    prisma.salesMeeting.count({ where: where.minutes }),
    // How many active Sales Users there are. The Funnel row below says "Of N
    // Sales Users", and an admin's count of people not yet walked is out of it.
    mine
      ? Promise.resolve(0)
      : prisma.employee.count({
          where: { user: { salesRole: { in: SELLER_ROLES }, isActive: true }, employmentStatus: "ACTIVE" },
        }),
    // The funnel (§27.14). A writer is told how many of their own quoted
    // deals are still live; an admin is told how many people have not been
    // walked yet in the week under review.
    mine
      ? prisma.opportunity.count({
          where: {
            ownerEmployeeId: mine,
            offeredOn: { not: null },
            status: { notIn: ["LOST", "CANCELLED"] },
          },
        })
      : Promise.resolve(0),
    mine
      ? Promise.resolve(0)
      : prisma.funnelMeetingReview.count({
          where: {
            funnelMeeting: { weekStart: lastWeekStart },
            // The same people `salesUsers` counts. Reviews are recorded for
            // anybody in the team list, admins included, so counting them all
            // would let a reviewed admin cancel out an unreviewed writer.
            employee: {
              user: { salesRole: { in: SELLER_ROLES }, isActive: true },
              employmentStatus: "ACTIVE",
            },
          },
        }),
  ])

  return [
    {
      key: "meetings",
      label: "Meetings today and this week",
      count: meetingsWeek,
      detail:
        meetingsWeek === 0
          ? "Nothing in the next 7 days"
          : meetingsToday === 0
            ? "None today"
            : `${meetingsToday} today`,
      // Work booked, not work behind: a full diary is not a warning.
      tone: toneFor.informational(),
      href: "/meetings",
    },
    {
      key: "tasks",
      label: "Tasks due or overdue",
      count: tasksDue,
      detail:
        tasksDue === 0 ? "Nothing due today" : tasksOverdue > 0 ? `${tasksOverdue} overdue` : "All due today",
      tone: toneFor.queue(tasksDue),
      href: "/tasks?due=now",
    },
    {
      key: "minutes",
      label: "Meetings with no minutes",
      count: minutesWaiting,
      detail:
        minutesWaiting === 0
          ? `Every meeting from the last ${WAITING_DAYS} days has minutes`
          : `Completed in the last ${WAITING_DAYS} days`,
      tone: toneFor.queue(minutesWaiting),
      href: "/meetings/minutes",
    },
    // The funnel row (§27.14).
    mine
      ? {
          key: "funnel",
          label: "Opportunities in your funnel",
          count: myFunnelOpen,
          // Informational, not a queue: a full funnel is the good outcome.
          // Colouring it as work would make the number read as a warning.
          detail: myFunnelOpen === 0 ? "Nothing quoted and still open" : "Quoted and still open",
          tone: toneFor.informational(),
          href: "/funnel",
        }
      : {
          key: "funnel",
          label: "Funnels not reviewed last week",
          count: Math.max(salesUsers - funnelReviewed, 0),
          detail:
            salesUsers - funnelReviewed <= 0
              ? "Everybody was walked"
              : `Of ${salesUsers} Sales Users`,
          tone: toneFor.queue(Math.max(salesUsers - funnelReviewed, 0)),
          href: "/funnel",
        },
    {
      key: "closing",
      label: `Closing in ${CLOSING_DAYS} days`,
      count: closing,
      detail: closing === 0 ? "Nothing due to close this month" : "Expected to close soon",
      tone: toneFor.queue(closing),
      href: "/opportunities?closing=30",
    },
    {
      key: "unverified",
      label: "Accounts with no verified contact",
      count: unverified,
      detail:
        unverified === 0
          ? "Every account has somebody we have reached"
          : "Nobody has been reached at these yet",
      tone: toneFor.queue(unverified),
      href: "/accounts?unverified=true",
    },
    {
      key: "quiet",
      label: `Quiet for ${QUIET_DAYS}+ days`,
      count: quiet,
      detail: quiet === 0 ? "Every open Opportunity has moved recently" : "No activity recorded",
      tone: toneFor.queue(quiet),
      href: `/opportunities?quiet=${QUIET_DAYS}`,
    },
    {
      key: "stuck",
      label: `Stuck in one stage ${STUCK_DAYS}+ days`,
      count: stuck,
      detail: stuck === 0 ? "Every open Opportunity has changed stage recently" : "Stage has not moved",
      tone: toneFor.queue(stuck),
      href: `/opportunities?stuck=${STUCK_DAYS}`,
    },
  ]
}

/** The year Band 1 describes: this quarter from the plan, the whole year, and the margin on both. */
interface YearFigures {
  calendarYear: number
  quarter: number
  current: PlannedQuarter
  currentDeals: number
  currentUnpriced: number
  yearlyTarget: Money | null
  /** The dates the target covers. Null for the team, which has no single range, and with no target. */
  range: TargetRange | null
  yearWon: Money
  yearDeals: number
  yearUnpriced: number
  marginQuarter: MarginTotal
  marginYear: MarginTotal
}

const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
/** "2026-03-15" as "15 Mar". */
function dayMonth(iso: string): string {
  return `${Number(iso.slice(8, 10))} ${MONTH[Number(iso.slice(5, 7)) - 1]}`
}
const isWholeYear = (range: TargetRange) => range.from.endsWith("-01-01") && range.to.endsWith("-12-31")

function yearFigures(
  plan: PlannedQuarter[],
  bucket: ReturnType<typeof winsByQuarter>,
  wins: Win[],
  calendarYear: number,
  quarter: number,
  yearlyTarget: Money | null,
  range: TargetRange | null
): YearFigures {
  const index = quarter - 1
  return {
    calendarYear,
    quarter,
    current: plan[index],
    currentDeals: bucket.deals[index],
    currentUnpriced: bucket.unpriced[index],
    yearlyTarget,
    range,
    yearWon: sum(bucket.value),
    yearDeals: sumCounts(bucket.deals),
    yearUnpriced: sumCounts(bucket.unpriced),
    marginQuarter: marginTotal(wins.filter((win) => win.closedAt && quarterOf(win.closedAt) === quarter)),
    marginYear: marginTotal(wins),
  }
}

/** Rendered only when a target exists. "0% of nothing" is a sentence about a decision nobody made. */
function againstTarget(current: PlannedQuarter, quarter: number): DashboardStat[] {
  if (current.target === null || current.gap === null || !current.target.greaterThan(0)) return []
  const rate = percentOf(current.won, current.target)
  return [
    {
      label: "Against Target",
      value: `${Math.round(rate)}%`,
      sub: current.gap.greaterThan(0)
        ? `Q${quarter}: short by ${bdt(current.gap)}`
        : current.gap.lessThan(0)
          ? `Q${quarter}: ahead by ${bdt(current.gap.abs())}`
          : `Q${quarter}: on target`,
      tag: "Progress",
      tone: toneFor.rate(rate, { good: 100, bad: 50 }),
      icon: "progress",
    },
  ]
}

function marginStat(label: string, total: MarginTotal, period: string): DashboardStat {
  // What could not be counted, named rather than folded in as zero.
  const gaps = [
    total.missing > 0 ? `${plural(total.missing, "product")} with no margin yet` : null,
    total.dealsWithoutProducts > 0 ? `${plural(total.dealsWithoutProducts, "won Opportunity", "won Opportunities")} with no products` : null,
  ]
    .filter(Boolean)
    .join(", ")
  // "No margin yet" only when there were wins and none of them carries a
  // margin. A period with no wins at all made ৳0, which is a fact, not a gap.
  const unknown = total.counted === 0 && gaps !== ""
  return {
    label,
    value: unknown ? "No margin yet" : bdt(dec(total.value)),
    sub: gaps
      ? gaps
      : total.counted === 0
        ? `No Opportunities won in ${period}`
        : `From ${plural(total.counted, "product")} on won Opportunities in ${period}`,
    tag: "Margin",
    tone: toneFor.informational(),
    icon: "margin",
  }
}

interface BandOneLabels {
  target: string
  achievement: string
  dealsWon: string
  yearlyTarget: string
  yearlyAchievement: string
  marginWon: string
  yearlyMargin: string
  ongoing: string
}

const TEAM_LABELS: BandOneLabels = {
  target: "Team Target",
  achievement: "Team Achievement",
  dealsWon: "Team Opportunities Won",
  yearlyTarget: "Team Yearly Target",
  yearlyAchievement: "Team Yearly Achievement",
  marginWon: "Team Margin Won",
  yearlyMargin: "Team Yearly Margin",
  ongoing: "Team Ongoing",
}
const PERSON_LABELS: BandOneLabels = {
  target: "Quarterly Target",
  achievement: "Quarterly Achievement",
  dealsWon: "Opportunities Won",
  yearlyTarget: "Yearly Target",
  yearlyAchievement: "Yearly Achievement",
  marginWon: "Margin Won",
  yearlyMargin: "Yearly Margin",
  ongoing: "Ongoing",
}

const marginStats = (year: YearFigures, labels: BandOneLabels): DashboardStat[] => [
  marginStat(labels.marginWon, year.marginQuarter, `Q${year.quarter}`),
  marginStat(labels.yearlyMargin, year.marginYear, String(year.calendarYear)),
]

/** Band 1, built once and used by both the personal view and the roll-up. */
function bandOne(
  year: YearFigures,
  pipeline: Awaited<ReturnType<typeof pipelineFor>>,
  worked: { period: number; allTime: number },
  labels: BandOneLabels
): DashboardStat[] {
  const { current, quarter, calendarYear } = year
  const carried = current.carried !== null && current.carried.greaterThan(0) ? current.carried : null
  // A quarter with no target while the year has one: the range starts later
  // or ended earlier. Said with the dates, not "Not set" alone.
  const startsLater = current.target === null && year.range !== null && quarterOfDate(year.range.from) > quarter
  const endedEarlier = current.target === null && year.range !== null && quarterOfDate(year.range.to) < quarter

  // Three labelled rows, in the order the page draws them (§23 of the
  // revision). The grouping is decided here; the page only draws consecutive
  // stats that share a group together.
  const inGroup = (group: string, stats: DashboardStat[]): DashboardStat[] =>
    stats.map((stat) => ({ ...stat, group }))

  return [
    ...inGroup("This quarter", [
      {
        label: labels.target,
        // "Not set" and never ৳0: nobody deciding is a different fact from
        // somebody deciding zero.
        value: current.target === null ? "Not set" : bdt(current.target),
        sub: startsLater
          ? `The target starts on ${dayMonth(year.range!.from)}`
          : endedEarlier
            ? `The target ended on ${dayMonth(year.range!.to)}`
            : carried
            ? `Q${quarter} ${calendarYear} · ${bdt(carried)} carried from Q${quarter - 1}`
            : `Q${quarter} ${calendarYear}`,
        tag: "Target",
        tone: toneFor.informational(),
        icon: "target",
      },
      {
        label: labels.achievement,
        value: bdt(current.won),
        sub: withUnpriced("Value of the Opportunities won", year.currentUnpriced),
        tag: "Won",
        tone: toneFor.informational(),
        icon: "won",
      },
      // The count, beside the money. Achievement became a taka figure when
      // targets did, and this keeps the number of deals on the page as a tile.
      {
        label: labels.dealsWon,
        value: String(year.currentDeals),
        sub: `Q${quarter} ${calendarYear}`,
        tag: "Won",
        tone: toneFor.informational(),
        icon: "deals",
      },
      ...againstTarget(current, quarter),
      marginStat(labels.marginWon, year.marginQuarter, `Q${quarter}`),
    ]),
    ...inGroup("This year", [
      {
        label: labels.yearlyTarget,
        value: year.yearlyTarget === null ? "Not set" : bdt(year.yearlyTarget),
        sub:
          year.range !== null && !isWholeYear(year.range)
            ? `${dayMonth(year.range.from)} to ${dayMonth(year.range.to)} ${calendarYear}`
            : String(calendarYear),
        tag: "Target",
        tone: toneFor.informational(),
        icon: "target",
      },
      {
        label: labels.yearlyAchievement,
        value: bdt(year.yearWon),
        sub: withUnpriced(
          year.yearlyTarget !== null && year.yearlyTarget.greaterThan(0)
            ? `${Math.round(percentOf(year.yearWon, year.yearlyTarget))}% of the yearly target`
            : `${plural(year.yearDeals, "Opportunity", "Opportunities")} won in ${calendarYear}`,
          year.yearUnpriced
        ),
        tag: "Won",
        tone: toneFor.informational(),
        icon: "won",
      },
      marginStat(labels.yearlyMargin, year.marginYear, String(calendarYear)),
    ]),
    ...inGroup("Pipeline", [
      {
        label: labels.ongoing,
        value: String(pipeline.ongoing.count),
        sub:
          pipeline.ongoing.unpriced > 0
            ? `${bdt(dec(pipeline.ongoing.value))}, ${pipeline.ongoing.unpriced} with no price yet`
            : bdt(dec(pipeline.ongoing.value)),
        tag: "Open",
        tone: toneFor.informational(),
        icon: "open",
      },
      {
        label: "Lost",
        value: String(pipeline.lost),
        sub: `Q${quarter}`,
        tag: "Lost",
        tone: toneFor.informational(),
        icon: "lost",
      },
      {
        label: "Cancelled",
        value: String(pipeline.cancelled),
        sub: `Q${quarter}`,
        tag: "Cancelled",
        tone: toneFor.informational(),
        icon: "cancelled",
      },
      {
        label: "Total Opportunities",
        value: String(pipeline.total),
        sub: "All time",
        tag: "Total",
        tone: toneFor.informational(),
        icon: "total",
      },
      {
        label: "Accounts Worked On",
        value: String(worked.period),
        // The all-time figure sits beside it: one number says how busy the
        // quarter was, the other how wide the experience is, and neither
        // answers the other's question.
        sub: `${worked.allTime} all time`,
        tag: "Accounts",
        tone: toneFor.informational(),
        icon: "accounts",
      },
    ]),
  ]
}

/** The names for the person picker, without the figures of every person. */
export async function listSalesPeople(actor: AccessTokenPayload): Promise<SalesPerson[]> {
  await assertMaySeeTeam(actor)
  return (await salesPeople()).map((person) => ({ employeeId: person.id, employeeName: person.fullName }))
}

/** Band 2 and the menu numbers. One count for both, so they cannot disagree. */
async function actionsPart(
  subject: Subject,
  now: Date,
  writerEmployeeId: string | null,
  actor: AccessTokenPayload
): Promise<Pick<SalesDashboardPayload, "actions" | "badges">> {
  const [rows, removals] = await Promise.all([actionRows(subject, now, writerEmployeeId), removalActionRows(actor)])
  const actions = [...rows, ...removals]
  return { actions, badges: Object.fromEntries(actions.map((row) => [row.href, row.count])) }
}

/** Every part at once. */
export const getSalesDashboard = (query: SalesDashboardQuery, actor: AccessTokenPayload) =>
  getSalesDashboardPart(query, actor) as Promise<SalesDashboardPayload>

/**
 * One part of the dashboard, or all of it when `part` is missing. Each
 * Overview page asks for its own part, so opening one never pays for the
 * others (owner, 2026-12-27). Who may see whom is the same for every part.
 */
export async function getSalesDashboardPart(
  query: SalesDashboardQuery & { part?: DashboardPart },
  actor: AccessTokenPayload
): Promise<SalesDashboardPart> {
  const everything = !query.part
  const wants = (part: DashboardPart) => everything || query.part === part
  // Only asked for by name: a browser with the old page open does not know them.
  const charts = query.part === "charts"
  const wantsPlan = charts || wants("targets") || wants("team")
  const now = query.now ?? new Date()
  const { calendarYear, quarter } = currentQuarter(now)
  const { scope, employeeId, employeeName, people, subject, ownEmployeeId } = await subjectOf(query.employeeId, actor)
  const isTeam = scope === "all"
  const ids = people.map((person) => person.id)
  const phases = phasesOf(calendarYear, now)
  const window = quarterRange(calendarYear, quarter)
  const wantsTeam = isTeam && wants("team")
  const ownWork = !isTeam && actor.salesRole && SELLER_ROLES.includes(actor.salesRole) ? employeeId : null

  const [targets, wins, pipeline, actions, workedPeriod, workedAllTime, forecast, forecastBy, opportunities] = await Promise.all([
    !wantsPlan ? [] : prisma.salesTarget.findMany({
      where: { calendarYear, ...(isTeam ? {} : { employeeId: ids[0] }) },
      select: { employeeId: true, amount: true, startDate: true, endDate: true },
    }),
    wantsPlan ? winsInYear(ids, calendarYear) : [],
    everything ? pipelineFor(subject, calendarYear, quarter) : null,
    wants("actions") ? actionsPart(subject, now, ownWork, actor) : null,
    everything ? accountsWorkedOn(subject, { gte: window.start, lt: window.end }) : 0,
    everything || query.part === "team" ? accountsWorkedOn(subject) : 0,
    charts ? forecastTotals(ownerFilter(ids)) : null,
    wantsTeam ? forecastByOwner(ownerFilter(ids)) : null,
    query.part === "team" ? prisma.opportunity.count({ where: ownerFilter(ids) }) : 0,
  ])

  // Each person planned on their own wins first, then added up.
  const perPerson = people.map((person) => {
    const target = isTeam ? (targets.find((row) => row.employeeId === person.id) ?? null) : (targets[0] ?? null)
    const bucket = winsByQuarter(isTeam ? wins.filter((win) => win.wonByEmployeeId === person.id) : wins)
    const yearly = target ? dec(target.amount) : null
    const range = target ? targetRange(target) : null
    return { person, yearly, range, bucket, plan: planQuarters({ yearly, range, won: bucket.value, phases }) }
  })
  const bucket = winsByQuarter(wins)
  const plan = isTeam ? sumPlans(perPerson.map((row) => row.plan), phases) : perPerson[0].plan
  // A year nobody has a target in stays "not set", not a team target of zero.
  const yearlyTargets = perPerson.flatMap((row) => (row.yearly === null ? [] : [row.yearly]))
  const yearly = yearlyTargets.length > 0 ? sum(yearlyTargets) : null
  const year = yearFigures(plan, bucket, wins, calendarYear, quarter, yearly, isTeam ? null : perPerson[0].range)
  const labels = isTeam ? TEAM_LABELS : PERSON_LABELS
  const quarters = plan.map((planned, index) => presentQuarter(planned, bucket.deals[index], bucket.unpriced[index]))

  const team: SalesTeamRow[] = !forecastBy ? [] : perPerson.map((row) => {
    const yearWon = sum(row.bucket.value)
    const open = forecastBy.get(row.person.id) ?? emptyForecast()
    return {
      employeeId: row.person.id,
      employeeName: row.person.fullName,
      target: moneyOrNull(row.plan[quarter - 1].target),
      valueWon: toMoneyString(row.plan[quarter - 1].won),
      dealsWon: row.bucket.deals[quarter - 1],
      ongoing: sumCounts(Object.values(open).map((group) => group.count)),
      yearlyTarget: moneyOrNull(row.yearly),
      yearWon: toMoneyString(yearWon),
      yearPercent: percentOfTarget(yearWon, row.yearly),
      yearDealsWon: sumCounts(row.bucket.deals),
      yearUnpricedWon: sumCounts(row.bucket.unpriced),
      forecast: open,
    }
  })

  return {
    scope,
    employeeId,
    employeeName,
    calendarYear,
    quarter,
    ...(pipeline && { stats: bandOne(year, pipeline, { period: workedPeriod, allTime: workedAllTime }, labels) }),
    ...(wants("targets") && { quarters }),
    ...(query.part === "targets" && {
      targets: perPerson.map((row) => ({
        employeeId: row.person.id, employeeName: row.person.fullName, yearlyTarget: moneyOrNull(row.yearly),
        isYou: row.person.id === ownEmployeeId,
      })),
      margin: marginStats(year, labels),
    }),
    ...actions,
    ...(wantsTeam && { team }),
    ...(wantsTeam && !everything && { totals: { opportunities, accountsWorkedOn: workedAllTime } }),
    ...(charts && {
      charts: {
        year: {
          target: moneyOrNull(yearly),
          won: toMoneyString(year.yearWon),
          percent: percentOfTarget(year.yearWon, yearly),
          dealsWon: year.yearDeals,
          unpricedWonCount: year.yearUnpriced,
        },
        quarters,
        months: monthsWon(wins),
        forecast: forecast!,
        ended: await endedByQuarter(ids, calendarYear, bucket.deals),
        ...(isTeam && {
          people: perPerson
            .map((row) => {
              const won = sum(row.bucket.value)
              return {
                employeeId: row.person.id, employeeName: row.person.fullName,
                target: moneyOrNull(row.yearly), won: toMoneyString(won), percent: percentOfTarget(won, row.yearly),
              }
            })
            .sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1)),
        }),
      },
    }),
    ...(everything && { notBuilt: [] }),
  }
}
