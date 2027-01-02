import type { CreateTaskBody, LogDoneBody, SalesTaskPriority, SalesTaskSummary, SalesTaskType, UpdateTaskBody } from "@/lib/api/types"

/** What the task and log windows hold. Empty text means "not set". */
export interface TaskFields {
  title: string
  day: string
  type: SalesTaskType
  priority: SalesTaskPriority
  accountId: string
  opportunityId: string
  meetingId: string
  detail: string
  outcome: string
}

export const EMPTY_TASK: TaskFields = {
  title: "", day: "", type: "OTHER", priority: "NORMAL", accountId: "", opportunityId: "", meetingId: "", detail: "", outcome: "",
}

export const fieldsOf = (task: SalesTaskSummary): TaskFields => ({
  title: task.title, day: task.status === "DONE" ? (task.doneOn ?? task.dueOn) : task.dueOn, type: task.type, priority: task.priority,
  accountId: task.salesAccountId ?? "", opportunityId: task.opportunityId ?? "", meetingId: task.meetingId ?? "",
  detail: task.detail ?? "", outcome: task.outcome ?? "",
})

/** The first thing that is missing, and its field. Null when it can be saved. */
export function taskProblem(f: TaskFields, kind: "task" | "log", today: string): { field: "title" | "day"; text: string } | null {
  if (f.title.trim().length < 2) return { field: "title", text: kind === "log" ? "Write what you did, in a few words." : "Write what the task is." }
  if (!f.day) return { field: "day", text: kind === "log" ? "Pick the day you did it." : "Pick the day it is due." }
  if (kind === "log" && f.day > today) return { field: "day", text: "Choose today or an earlier day. This work is already done." }
  return null
}

const links = (f: TaskFields) => ({
  ...(f.accountId ? { salesAccountId: f.accountId } : {}),
  ...(f.accountId && f.opportunityId ? { opportunityId: f.opportunityId } : {}),
  ...(f.accountId && f.meetingId ? { meetingId: f.meetingId } : {}),
  ...(f.detail.trim() ? { detail: f.detail.trim() } : {}),
})

export const newTaskBody = (f: TaskFields): CreateTaskBody => ({ title: f.title.trim(), dueOn: f.day, type: f.type, priority: f.priority, ...links(f) })
export const newLogBody = (f: TaskFields): LogDoneBody => ({ title: f.title.trim(), doneOn: f.day, type: f.type, ...links(f) })

/** Only what changed, so an edit never touches a part the person did not open. Null when nothing did. */
export function changedTaskBody(task: SalesTaskSummary, f: TaskFields): UpdateTaskBody | null {
  const was = fieldsOf(task)
  const body: UpdateTaskBody = {}
  if (f.title.trim() !== was.title) body.title = f.title.trim()
  if (f.day !== was.day) body.dueOn = f.day
  if (f.type !== was.type) body.type = f.type
  if (f.priority !== was.priority) body.priority = f.priority
  if (f.detail.trim() !== was.detail) body.detail = f.detail.trim() || null
  if (task.status === "DONE" && f.outcome.trim() !== was.outcome) body.outcome = f.outcome.trim() || null
  const moved = f.accountId !== was.accountId
  if (moved) body.salesAccountId = f.accountId || null
  if (moved || f.opportunityId !== was.opportunityId) body.opportunityId = f.opportunityId || null
  if (moved || f.meetingId !== was.meetingId) body.meetingId = f.meetingId || null
  return Object.keys(body).length > 0 ? body : null
}
