import { z } from "zod"
import { officeDateOf } from "../../attendance/attendance.time"
import { formatDateOnly } from "../../../utils/dates"

import { dateOnly, money, realDay, searchText } from "../sales.primitives"

export const projectStatus = z.enum(["NOT_STARTED", "IN_PROGRESS", "BLOCKED", "ON_HOLD", "COMPLETED", "CANCELLED"])

export const listProjectSchema = z.object({
  /** Number, name or account. */
  q: searchText,
  status: projectStatus.optional(),
  managerEmployeeId: z.string().uuid().optional(),
  salesAccountId: z.string().uuid().optional(),
  track: z.enum(["NETWORKING", "SOFTWARE_DEVELOPMENT"]).optional(),
})

export const updateProjectSchema = z.object({
  goLiveOn: realDay().nullable().optional(),
  supportEndsOn: realDay().nullable().optional(),
  name: z.string().trim().min(2, "A Project needs a name").max(180).optional(),
  managerEmployeeId: z.string().uuid().optional(),
  startOn: dateOnly.nullable().optional(),
  dueOn: dateOnly.nullable().optional(),
  /** Only for projects that are subscription only (owner, 2026-10-18). */
  nextRenewalOn: dateOnly.nullable().optional(),
  priority: z.enum(["LOW", "NORMAL", "HIGH"]).optional(),
  budget: money.nullable().optional(),
}).refine((b) => Object.keys(b).length > 0, { message: "Nothing was changed" })

export const setProjectTeamSchema = z.object({
  members: z.array(z.object({
    employeeId: z.string().uuid(),
    responsibility: z.string().trim().max(300).nullable().optional(),
  })).max(50).refine((m) => new Set(m.map((x) => x.employeeId)).size === m.length, { message: "A person is on the team twice" }),
})

export const changeProjectStatusSchema = z.object({
  status: projectStatus,
  reason: z.string().trim().max(500).optional(),
})

export const addMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Give the milestone a name").max(180),
  dueOn: realDay().nullable().optional(),
  moduleId: z.string().uuid().nullable().optional(),
})

export const updateMilestoneSchema = z.object({
  title: z.string().trim().min(1, "Give the milestone a name").max(180).optional(),
  dueOn: realDay().nullable().optional(),
  done: z.boolean().optional(),
  /** The module this milestone delivers. Null takes the link away. */
  moduleId: z.string().uuid().nullable().optional(),
  /** Move the milestone's open tasks by the same number of days as its date. */
  moveTasks: z.boolean().optional(),
}).refine((b) => Object.keys(b).some((k) => k !== "moveTasks"), { message: "Nothing was changed" })

/**
 * A Project Task carries only what to do, a date and who does it (spec §2.1).
 * No assignee means the caller: the page cannot know who is asking, the
 * server does, so a person taking their own work sends nothing.
 */
export const addProjectTaskSchema = z.object({
  milestoneId: z.string().uuid().optional(),
  /** The module (the Opportunity's line) this task builds. */
  moduleId: z.string().uuid().optional(),
  title: z.string().trim().min(2, "Say what needs to be done").max(180, "Keep the task name under 180 letters."),
  dueOn: dateOnly,
  assigneeEmployeeId: z.string().uuid().optional(),
})
export type AddProjectTaskBody = z.infer<typeof addProjectTaskSchema>

/** Many tasks in one save (owner, 2026-12-24). All of them are added, or none. */
export const MAX_TASKS_AT_ONCE = 100
export const addProjectTasksSchema = z.object({
  tasks: z.array(addProjectTaskSchema).min(1, "Add at least one task.")
    .max(MAX_TASKS_AT_ONCE, `Add up to ${MAX_TASKS_AT_ONCE} tasks at one time.`),
})
export type AddProjectTasksBody = z.infer<typeof addProjectTasksSchema>

/** Only the fields that changed. Null takes a milestone or a module off the task. */
export const updateProjectTaskSchema = z.object({
  title: z.string().trim().min(2, "Say what needs to be done").max(180, "Keep the task name under 180 letters.").optional(),
  dueOn: dateOnly.optional(),
  assigneeEmployeeId: z.string().uuid().optional(),
  milestoneId: z.string().uuid().nullable().optional(),
  moduleId: z.string().uuid().nullable().optional(),
}).refine((b) => Object.keys(b).length > 0, { message: "Nothing was changed" })
export type UpdateProjectTaskBody = z.infer<typeof updateProjectTaskSchema>

export const cancelProjectTaskSchema = z.object({
  reason: z.string().trim().min(2, "Say why the task is cancelled").max(500),
})
export type CancelProjectTaskBody = z.infer<typeof cancelProjectTaskSchema>

export type ListProjectQuery = z.infer<typeof listProjectSchema>
export type UpdateProjectBody = z.infer<typeof updateProjectSchema>
export type SetProjectTeamBody = z.infer<typeof setProjectTeamSchema>
export type ChangeProjectStatusBody = z.infer<typeof changeProjectStatusSchema>
export type AddMilestoneBody = z.infer<typeof addMilestoneSchema>
export type UpdateMilestoneBody = z.infer<typeof updateMilestoneSchema>

/**
 * One Daily Log line (spec §2.2). "No work" and a line are alternatives: with
 * no text and no tick there is nothing to record, and a silent blank day is
 * exactly what the gap marker is for.
 */
export const saveProjectLogSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected a YYYY-MM-DD date"),
    projectId: z.string().uuid(),
    noWork: z.boolean(),
    text: z.string().trim().max(2000).nullable().default(null),
  })
  .refine((b) => b.noWork || (b.text ?? "").trim().length > 0, {
    message: "Write what you did, or tick No work on this Project today",
    path: ["text"],
  })
export type SaveProjectLogBody = z.infer<typeof saveProjectLogSchema>

const WHOLE_DAYS = "Extra days must be a whole number, 0 or more."
const pastOrToday = realDay().refine((date) => date <= formatDateOnly(officeDateOf(new Date())), "Choose today or an earlier date")
const changeFields = z.object({
  title: z.string().trim().min(1, "Write what the customer asked for.").max(180, "Keep the title under 180 letters."),
  detail: z.string().trim().max(2000, "Keep the detail under 2,000 letters.").nullable().optional(),
  extraCost: money.nullable().optional(),
  extraDays: z.number(WHOLE_DAYS).int(WHOLE_DAYS).min(0, WHOLE_DAYS).max(2147483647, "That is too many days.").nullable().optional(),
})
export const addChangeSchema = changeFields.extend({ askedOn: pastOrToday })
export const updateChangeSchema = changeFields.partial().extend({
  decision: z.enum(["WAITING", "AGREED", "REFUSED"]).optional(),
  decidedOn: pastOrToday.optional(),
}).refine((b) => Object.keys(b).length > 0, "Nothing was changed")

const clientName = z.string().trim().min(2, "Write who approved it at the client.").max(120, "Keep the name under 120 letters.")
/** The delivery date promised to the client. A change needs a reason; the service checks that. */
export const addPromiseSchema = z.object({
  promisedOn: realDay(),
  reason: z.string().trim().max(500, "Keep the reason under 500 letters.").optional(),
  approvedBy: clientName.optional(),
  approvedOn: pastOrToday.optional(),
}).refine((b) => !b.approvedOn || b.approvedBy, { message: "Write who approved it at the client.", path: ["approvedBy"] })
export type AddPromiseBody = z.infer<typeof addPromiseSchema>
export const approvePromiseSchema = z.object({ approvedBy: clientName, approvedOn: pastOrToday })
export type ApprovePromiseBody = z.infer<typeof approvePromiseSchema>

const itemName = z.string().trim().min(2, "Write what you need from the client.").max(180, "Keep it under 180 letters.")
export const addClientItemSchema = z.object({ item: itemName, neededOn: realDay(), receivedOn: pastOrToday.nullable().optional() })
export type AddClientItemBody = z.infer<typeof addClientItemSchema>
export const updateClientItemSchema = addClientItemSchema.partial()
  .refine((b) => Object.keys(b).length > 0, { message: "Nothing was changed" })
export type UpdateClientItemBody = z.infer<typeof updateClientItemSchema>
