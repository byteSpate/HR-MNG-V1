import prisma from "../../../config/prisma"
import { containsText } from "../sales.primitives"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { dealCostLineWhere } from "../../dealMoney/dealMoney.cost"
import { officeDateOf } from "../../attendance/attendance.time"
import { healthOf, progressOf } from "./project.numbers"
import { daysLeftOf, lastUpdateOf, quietDaysOf } from "./project.overview"
import { isFinance } from "../../receivables/receivables.access"
import { dec, ZERO } from "../../payroll/payroll.money"
import { accountScopeFor, employeeIdFor, OPPORTUNITY_NOT_VISIBLE } from "../sales.access"
import { copyDeliveries, createProjectIn } from "./project.make"
import { lockOpportunity } from "../opportunities/quote.write"
import type { ProjectListRow, ProjectSummary } from "../sales.types"
import { loadProjectRow, peopleOf, requireManage, type ProjectRow } from "./project.access"
import { presentProject } from "./project.present"
import type {
  ChangeProjectStatusBody, ListProjectQuery, SetProjectTeamBody, UpdateProjectBody,
} from "./project.validators"

type Client = typeof prisma
const ALREADY_HAS_PROJECT = "This Opportunity already has a Project."
export const asClient = (tx: Prisma.TransactionClient) => tx as unknown as Client

async function namesForUsers(client: Client, userIds: string[]): Promise<Map<string, string>> {
  if (userIds.length === 0) return new Map()
  const users = await client.user.findMany({
    where: { id: { in: [...new Set(userIds)] } },
    select: { id: true, displayName: true, email: true, employee: { select: { fullName: true } } },
  })
  return new Map(users.map((u) => [u.id, u.employee?.fullName ?? u.displayName ?? u.email]))
}

/**
 * What the deal has cost so far, or null when it cannot be worked out because
 * the exchange posting rules are not set up yet.
 *
 * Only Finance and Super Admin get this number, and every write re-reads the
 * Project. Letting that refusal through locked exactly those people out of
 * the whole page and undid each save. The page says "Not known" for null.
 * Any other failure still goes up.
 */
async function spentOn(client: Client, opportunityId: string): Promise<string | null> {
  let costWhere: Prisma.JournalLineWhereInput
  try {
    costWhere = await dealCostLineWhere()
  } catch (err) {
    if (err instanceof AppError && err.details?.event === "FX") return null
    throw err
  }
  const agg = await client.journalLine.aggregate({
    where: { ...costWhere, opportunityId },
    _sum: { debit: true, credit: true },
  })
  return (agg._sum.debit ?? ZERO).minus(agg._sum.credit ?? ZERO).toFixed(2)
}

/** The ProjectSummary for a row, with the spend only for Finance and Super Admin. */
export async function summarise(client: Client, row: ProjectRow, actor: AccessTokenPayload, employeeId: string | null): Promise<ProjectSummary> {
  const canSeeCost = isFinance(actor)
  const spentSoFar = canSeeCost ? await spentOn(client, row.opportunityId) : null
  const tickUserIds = row.opportunity.lines.flatMap((l) => l.projectTicks.filter((t) => t.projectId === row.id).map((t) => t.doneBy))
  const tickNames = await namesForUsers(client, tickUserIds)
  return presentProject(row, { actor, employeeId, spentSoFar, canSeeCost, tickNames })
}

/** Start a project later for a Won opportunity. */
export async function startProject(opportunityId: string, actor: AccessTokenPayload): Promise<ProjectSummary> {
  try {
    return await startProjectOnce(opportunityId, actor)
  } catch (err) {
    // Two people pressing Start project together: the unique index on
    // Project.opportunityId lets one through. Say what happened, not "500".
    if (typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002") {
      throw new AppError(409, ALREADY_HAS_PROJECT)
    }
    throw err
  }
}

async function startProjectOnce(opportunityId: string, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, opportunityId)
    const employeeId = await employeeIdFor(actor, asClient(tx))
    const opp = await tx.opportunity.findFirst({
      where: { AND: [{ id: opportunityId }, { salesAccount: accountScopeFor(actor, employeeId) }] },
      select: {
        id: true, serial: true, name: true, status: true, track: true, salesAccountId: true, ownerEmployeeId: true,
        lines: { select: { id: true, deliveredOn: true, deliveredBy: true } },
        project: { select: { id: true } },
      },
    })
    if (!opp) throw new AppError(404, OPPORTUNITY_NOT_VISIBLE)
    if (opp.status !== "WON") throw new AppError(409, "Only a Won Opportunity can have a Project.")
    if (opp.project) throw new AppError(409, ALREADY_HAS_PROJECT)
    await tx.opportunity.update({ where: { id: opportunityId }, data: { saleType: "PROJECT" } })
    const row = await createProjectIn(tx, opp, actor)
    await copyDeliveries(tx, row.id, opp.lines)
    // The row was read before the milestones existed, so it is read again
    // rather than summarised from a Project that no longer matches the table.
    return rereadProject(tx, row.id, actor)
  })
}

export async function getProject(id: string, actor: AccessTokenPayload): Promise<ProjectSummary> {
  const { row, employeeId } = await loadProjectRow(prisma, id, actor)
  return summarise(prisma, row, actor, employeeId)
}

export async function listProjects(query: ListProjectQuery, actor: AccessTokenPayload): Promise<ProjectListRow[]> {
  const employeeId = await employeeIdFor(actor)
  const rows = await prisma.project.findMany({
    where: {
      salesAccount: accountScopeFor(actor, employeeId),
      ...(query.status ? { status: query.status } : {}),
      ...(query.managerEmployeeId ? { managerEmployeeId: query.managerEmployeeId } : {}),
      ...(query.salesAccountId ? { salesAccountId: query.salesAccountId } : {}),
      // The track lives on the Opportunity; a Project always has exactly one.
      ...(query.track ? { opportunity: { track: query.track } } : {}),
      ...(query.q
        ? {
            OR: [
              { serial: containsText(query.q) },
              { name: containsText(query.q) },
              { salesAccount: { name: containsText(query.q) } },
            ],
          }
        : {}),
    },
    select: projectListSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  })
  const now = new Date()
  const today = officeDateOf(now)
  return rows.map((r) => projectRowOf(r, today, now))
}

export const projectListSelect = {
  id: true, serial: true, name: true, status: true, dueOn: true, nextRenewalOn: true, updatedAt: true,
  salesAccount: { select: { name: true } },
  opportunity: { select: { serial: true, track: true } },
  manager: { select: { fullName: true } },
  milestones: { select: { doneAt: true } },
  // Enough to work out health, progress, open and late tasks, and the last update.
  tasks: { select: { status: true, dueOn: true, updatedAt: true } },
  lineTicks: { select: { doneAt: true } },
  dailyLogs: { orderBy: { updatedAt: "desc" }, take: 1, select: { updatedAt: true } },
} as const satisfies Prisma.ProjectSelect

type ListRow = Prisma.ProjectGetPayload<{ select: typeof projectListSelect }>

export function projectRowOf(r: ListRow, today: Date, now: Date): ProjectListRow {
  const pending = r.tasks.filter((t) => t.status === "PENDING")
  const lastUpdate = lastUpdateOf({
    projectUpdatedAt: r.updatedAt,
    logs: r.dailyLogs.map((l) => l.updatedAt),
    tasks: r.tasks.map((t) => t.updatedAt),
    milestonesDoneAt: r.milestones.map((m) => m.doneAt),
    lineTicks: r.lineTicks.map((t) => t.doneAt),
  })
  return {
    id: r.id, serial: r.serial, name: r.name, salesAccountName: r.salesAccount.name,
    opportunitySerial: r.opportunity.serial, track: r.opportunity.track, managerName: r.manager.fullName, status: r.status,
    dueOn: r.dueOn ? r.dueOn.toISOString().slice(0, 10) : null,
    nextRenewalOn: r.nextRenewalOn ? r.nextRenewalOn.toISOString().slice(0, 10) : null,
    milestonesDone: r.milestones.filter((m) => m.doneAt !== null).length,
    milestonesTotal: r.milestones.length,
    health: healthOf(r, r.tasks, today),
    progressPercent: progressOf(r.tasks)?.percent ?? null,
    openTasks: pending.length,
    lateTasks: pending.filter((t) => t.dueOn.getTime() < today.getTime()).length,
    daysLeft: daysLeftOf(r.dueOn, r.status, today),
    quietDays: quietDaysOf(r.status, lastUpdate, now),
    lastUpdateAt: lastUpdate.toISOString(),
  }
}

const toDay = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00.000Z`) : null)

const REASON_NEEDED: Partial<Record<string, string>> = {
  BLOCKED: "Say why the Project is blocked.",
  ON_HOLD: "Say why the Project is on hold.",
  CANCELLED: "Say why the Project is cancelled.",
}

async function namesOf(tx: Prisma.TransactionClient, ids: string[]): Promise<Map<string, string>> {
  const rows = await tx.employee.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } })
  return new Map(rows.map((r) => [r.id, r.fullName]))
}

/** Loads for a write, checks the manager rule, and hands back what the write needs. */
async function forWrite(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const { row, employeeId } = await loadProjectRow(asClient(tx), id, actor)
  requireManage(actor, employeeId, row.managerEmployeeId)
  return { row, employeeId, people: peopleOf(row.salesAccount) }
}

export async function rereadProject(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload): Promise<ProjectSummary> {
  const { row, employeeId } = await loadProjectRow(asClient(tx), id, actor)
  return summarise(asClient(tx), row, actor, employeeId)
}

/**
 * Details only. Every field is optional, so a field nobody touched is never
 * written and never audited (spec §1.7): sending a whole form as a patch
 * would put the Project's history full of no-op changes.
 */
export async function updateProject(id: string, body: UpdateProjectBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const { row, people } = await forWrite(tx, id, actor)
    if (body.managerEmployeeId && !people.has(body.managerEmployeeId)) {
      throw new AppError(400, `The Project Manager must be the Owner or a collaborator on ${row.salesAccount.name}.`)
    }
    const data: Record<string, unknown> = {}
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}
    const set = (field: string, next: unknown, prev: unknown) => {
      if (next !== undefined && String(next) !== String(prev)) {
        data[field] = next
        before[field] = prev
        after[field] = next
      }
    }
    set("name", body.name, row.name)
    if (body.goLiveOn !== undefined) set("goLiveOn", toDay(body.goLiveOn), row.goLiveOn)
    if (body.supportEndsOn !== undefined) set("supportEndsOn", toDay(body.supportEndsOn), row.supportEndsOn)
    set("managerEmployeeId", body.managerEmployeeId, row.managerEmployeeId)
    if (body.startOn !== undefined) set("startOn", toDay(body.startOn), row.startOn)
    if (body.dueOn !== undefined) set("dueOn", toDay(body.dueOn), row.dueOn)
    if (body.nextRenewalOn !== undefined) set("nextRenewalOn", toDay(body.nextRenewalOn), row.nextRenewalOn)
    set("priority", body.priority, row.priority)
    if (body.budget !== undefined) set("budget", body.budget === null ? null : dec(body.budget), row.budget)
    const start = ("startOn" in data ? data.startOn : row.startOn) as Date | null
    const due = ("dueOn" in data ? data.dueOn : row.dueOn) as Date | null
    if (start && due && due.getTime() < start.getTime()) {
      throw new AppError(400, "The target date cannot be before the start date.")
    }
    if (Object.keys(data).length > 0) {
      await tx.project.update({ where: { id }, data: data as Prisma.ProjectUncheckedUpdateInput })
      await writeAudit(tx, {
        entity: "PROJECT", entityId: id, action: "UPDATE", changedBy: actor.sub,
        before: before as Prisma.InputJsonObject, after: after as Prisma.InputJsonObject,
      })
    }
    return rereadProject(tx, id, actor)
  })
}

/**
 * The Project Team, replaced wholesale rather than added to: a person taken
 * off the team must actually come off it, and a diff would need every
 * intermediate state to be a legal one.
 */
export async function setProjectTeam(id: string, body: SetProjectTeamBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const { row, people } = await forWrite(tx, id, actor)
    const outsiders = body.members.map((m) => m.employeeId).filter((e) => !people.has(e))
    if (outsiders.length > 0) {
      const names = await namesOf(tx, outsiders)
      const who = outsiders.map((e) => names.get(e) ?? "Someone").join(", ")
      throw new AppError(400, `${who} is not the Owner or a collaborator on ${row.salesAccount.name}. A Sales Admin can add them to the account first.`)
    }
    await tx.projectTeamMember.deleteMany({ where: { projectId: id } })
    if (body.members.length > 0) {
      await tx.projectTeamMember.createMany({
        data: body.members.map((m) => ({ projectId: id, employeeId: m.employeeId, responsibility: m.responsibility?.trim() || null })),
      })
    }
    await writeAudit(tx, {
      entity: "PROJECT", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { team: row.team.map((m) => m.employeeId) }, after: { team: body.members.map((m) => m.employeeId) },
      note: "Project Team changed",
    })
    return rereadProject(tx, id, actor)
  })
}

export async function changeProjectStatus(id: string, body: ChangeProjectStatusBody, actor: AccessTokenPayload): Promise<ProjectSummary> {
  return prisma.$transaction(async (tx) => {
    const { row } = await forWrite(tx, id, actor)
    const reason = body.reason?.trim() || null
    const needs = REASON_NEEDED[body.status]
    if (needs && !reason) throw new AppError(400, needs)
    const nextReason = needs ? reason : null
    // The first day of work, filled in for them. Left empty when our target date
    // is already past, because a start after the finish could not be saved again.
    const today = officeDateOf(new Date())
    const startOn = body.status === "IN_PROGRESS" && !row.startOn && !(row.dueOn && row.dueOn < today) ? today : null
    if (row.status !== body.status || (row.statusReason ?? null) !== nextReason) {
      await tx.project.update({
        where: { id },
        data: {
          status: body.status,
          statusReason: nextReason,
          completedAt: body.status === "COMPLETED" ? (row.completedAt ?? new Date()) : null,
          ...(startOn ? { startOn } : {}),
        },
      })
      await writeAudit(tx, {
        entity: "PROJECT", entityId: id, action: "UPDATE", changedBy: actor.sub,
        before: { status: row.status }, after: { status: body.status, ...(startOn ? { startOn: startOn.toISOString() } : {}) }, note: reason,
      })
    }
    return rereadProject(tx, id, actor)
  })
}
