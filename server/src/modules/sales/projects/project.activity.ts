import prisma from "../../../config/prisma"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { loadProjectRow } from "./project.access"
import { MOVED_WITH_MILESTONE } from "./project.milestone.service"

/** How a Project status reads in a sentence. Same words the Status tab uses. */
const STATUS_WORDS: Record<string, string> = {
  NOT_STARTED: "Not started", IN_PROGRESS: "In progress", BLOCKED: "Blocked",
  ON_HOLD: "On hold", COMPLETED: "Completed", CANCELLED: "Cancelled",
}
const TASK_STATUS_WORDS: Record<string, string> = { PENDING: "Open again", DONE: "Done", CANCELLED: "Cancelled" }
const PRIORITY_WORDS: Record<string, string> = { LOW: "Low", NORMAL: "Normal", HIGH: "High" }
const DECISION_WORDS: Record<string, string> = { WAITING: "Waiting", AGREED: "Agreed", REFUSED: "Refused" }
/** The Project's own fields, as the page names them. */
const FIELD_WORDS: Record<string, string> = {
  name: "Name", managerEmployeeId: "Project Manager", startOn: "Start date", dueOn: "Our target date",
  nextRenewalOn: "Next renewal", goLiveOn: "Go live date", supportEndsOn: "Support ends", priority: "Priority", budget: "Budget",
}
const HOW_MANY = 100

type Json = Record<string, unknown>
interface AuditRow { entity: string; entityId: string; action: string; before: unknown; after: unknown; note: string | null }
export interface ActivityNames {
  employees: Map<string, string>
  milestones: Map<string, string>
  modules: Map<string, string>
  tasks: Map<string, string>
}

const show = (value: unknown) => (value === null || value === undefined || value === "" ? "none" : String(value))
const day = (value: unknown) => {
  const found = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""))
  return found ? `${found[3]}/${found[2]}/${found[1]}` : "no date"
}
const fromTo = (label: string, before: string, after: string) => `${label}: ${before} to ${after}`
const named = (names: Map<string, string>, id: unknown, missing: string) => (id ? (names.get(String(id)) ?? missing) : "none")

function projectFieldText(field: string, before: Json, after: Json, names: ActivityNames): string {
  const label = FIELD_WORDS[field]
  if (field.endsWith("On")) return fromTo(label, day(before[field]), day(after[field]))
  if (field === "managerEmployeeId") return fromTo(label, named(names.employees, before[field], "someone"), named(names.employees, after[field], "someone"))
  if (field === "priority") return fromTo(label, PRIORITY_WORDS[String(before[field])] ?? "none", PRIORITY_WORDS[String(after[field])] ?? "none")
  return fromTo(label, show(before[field]), show(after[field]))
}

function milestoneText(before: Json, after: Json, note: string | null, names: ActivityNames): string {
  const title = String(after.milestone ?? before.milestone)
  const parts: string[] = []
  if (after.title !== undefined && after.title !== before.milestone) parts.push(`new name ${show(after.title)}`)
  // Rows written before 2026-12-24 kept only the new date.
  if (after.dueOn !== undefined) {
    if (!("dueOn" in before)) parts.push(`date ${day(after.dueOn)}`)
    else if (before.dueOn !== after.dueOn) parts.push(`date ${day(before.dueOn)} to ${day(after.dueOn)}`)
  }
  if (after.moduleId !== undefined && after.moduleId !== before.moduleId) parts.push(`module ${named(names.modules, after.moduleId, "removed module")}`)
  if (after.tasksMoved) parts.push(after.tasksMoved === 1 ? "1 open task moved too" : `${after.tasksMoved} open tasks moved too`)
  if (after.done === false && before.done === true) parts.push("not reached any more")
  return `${note ?? "Milestone changed"}: ${title}${parts.length ? ` (${parts.join(", ")})` : ""}`
}

function teamText(before: string[], after: string[], names: ActivityNames): string {
  const list = (ids: string[]) => ids.map((id) => names.employees.get(id) ?? "someone").join(", ")
  const added = after.filter((id) => !before.includes(id))
  const removed = before.filter((id) => !after.includes(id))
  const parts = [...(added.length ? [`added ${list(added)}`] : []), ...(removed.length ? [`removed ${list(removed)}`] : [])]
  return `Project Team changed${parts.length ? `: ${parts.join(", ")}` : ""}`
}

function taskText(row: AuditRow, before: Json, after: Json, names: ActivityNames): string {
  const title = names.tasks.get(row.entityId) ?? show(after.title ?? before.title)
  if (row.action === "CREATE") {
    return `Task added: ${show(after.title)} (due ${day(after.dueOn)}, ${named(names.employees, after.assignedToEmployeeId, "someone")})`
  }
  if (after.status) return `Task ${title}: ${TASK_STATUS_WORDS[String(after.status)] ?? "Changed"}`
  const parts: string[] = []
  if (after.title !== undefined) parts.push(`name ${show(before.title)} to ${show(after.title)}`)
  if (after.dueOn !== undefined) parts.push(`date ${day(before.dueOn)} to ${day(after.dueOn)}`)
  if (after.assignedToEmployeeId !== undefined) {
    parts.push(`person ${named(names.employees, before.assignedToEmployeeId, "someone")} to ${named(names.employees, after.assignedToEmployeeId, "someone")}`)
  }
  if (after.milestoneId !== undefined) parts.push(`milestone ${named(names.milestones, before.milestoneId, "removed milestone")} to ${named(names.milestones, after.milestoneId, "removed milestone")}`)
  if (after.opportunityLineId !== undefined) parts.push(`module ${named(names.modules, before.opportunityLineId, "removed module")} to ${named(names.modules, after.opportunityLineId, "removed module")}`)
  return `Task changed: ${title}${parts.length ? ` (${parts.join(", ")})` : ""}`
}

/** One audit row as one plain sentence, with the old and the new value. */
export function activityText(row: AuditRow, names: ActivityNames): string {
  const before = (row.before ?? {}) as Json
  const after = (row.after ?? {}) as Json
  if (row.entity === "SALES_TASK") return taskText(row, before, after, names)
  if (row.action === "CREATE") return "Project started"
  if (after.status && before.status) {
    const reason = row.note ? ` (${row.note})` : ""
    return `Status: ${STATUS_WORDS[String(before.status)]} to ${STATUS_WORDS[String(after.status)]}${reason}`
  }
  if (after.milestone || before.milestone) return milestoneText(before, after, row.note, names)
  if (before.task) return `Task deleted: ${show(before.task)}`
  if (after.clientItem || before.clientItem) return `${row.note ?? "Client item changed"}: ${show(before.clientItem ?? after.clientItem)}`
  if ("approvedBy" in after && !("reason" in after)) return `Client approved ${day(after.promisedOn)}: ${show(after.approvedBy)}`
  if ("promisedOn" in after) {
    return before.promisedOn
      ? `Promised date: ${day(before.promisedOn)} to ${day(after.promisedOn)}${after.reason ? ` (${show(after.reason)})` : ""}`
      : `Promised date set: ${day(after.promisedOn)}`
  }
  if (Array.isArray(before.team) && Array.isArray(after.team)) return teamText(before.team as string[], after.team as string[], names)
  if (after.lineId) return `${row.note ?? "Line changed"}: ${named(names.modules, after.lineId, "removed line")}`
  if (after.change && typeof after.change === "object") {
    const now = after.change as Json
    const old = before.change as Json | undefined
    if (!old) return `Change request added: ${show(now.title)}`
    return old.decision !== now.decision
      ? `Change request ${show(now.title)}: ${DECISION_WORDS[String(now.decision)]}`
      : `Change request changed: ${show(now.title)}`
  }
  const fields = Object.keys(after).filter((field) => FIELD_WORDS[field])
  if (fields.length > 0) return fields.map((field) => projectFieldText(field, before, after, names)).join(". ")
  return row.note ?? "Project changed"
}

/**
 * A short, newest-first list of what happened on a Project (spec §1.7; left
 * out of Phase 1). Read from the audit rows of the Project and of its tasks
 * rather than a second table: the audit log already records every write, so a
 * table here would be the same facts written twice and able to disagree.
 */
export async function listProjectActivity(projectId: string, actor: AccessTokenPayload) {
  const { row: project } = await loadProjectRow(prisma, projectId, actor)
  const tasks = await prisma.salesTask.findMany({ where: { projectId }, select: { id: true, title: true } })
  const rows = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entity: "PROJECT", entityId: projectId },
        // A task moved with its milestone is told once, on the milestone's row.
        { entity: "SALES_TASK", entityId: { in: tasks.map((t) => t.id) }, OR: [{ note: null }, { note: { not: MOVED_WITH_MILESTONE } }] },
      ],
    },
    orderBy: { changedAt: "desc" },
    take: HOW_MANY,
  })
  const userIds = [...new Set(rows.map((r) => r.changedBy).filter((v): v is string => !!v))]
  const employeeIds = [...new Set(rows.flatMap((r) => [r.before, r.after].flatMap((side) => {
    const json = (side ?? {}) as Json
    return [json.assignedToEmployeeId, json.managerEmployeeId, ...(Array.isArray(json.team) ? json.team : [])]
      .filter((v): v is string => typeof v === "string")
  })))]
  const [users, employees] = await Promise.all([
    userIds.length
      ? prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, displayName: true, role: true, employee: { select: { fullName: true } } },
        })
      : [],
    employeeIds.length ? prisma.employee.findMany({ where: { id: { in: employeeIds } }, select: { id: true, fullName: true } }) : [],
  ])
  // An admin account may have no name at all. Its role says more than an email.
  const people = new Map(users.map((u) => [u.id, u.employee?.fullName ?? u.displayName ?? (u.role === "SUPER_ADMIN" ? "Super Admin" : "Someone")]))
  const names: ActivityNames = {
    employees: new Map(employees.map((e) => [e.id, e.fullName])),
    milestones: new Map(project.milestones.map((m) => [m.id, m.title])),
    modules: new Map(project.opportunity.lines.map((l) => [l.id, l.product])),
    tasks: new Map(tasks.map((t) => [t.id, t.title])),
  }
  return rows.map((r) => ({
    id: r.id,
    at: r.changedAt.toISOString(),
    byName: r.changedBy ? (people.get(r.changedBy) ?? null) : null,
    text: activityText(r, names),
  }))
}
