import { apiFetch } from "../client"
import type { ProjectChange, WonSaleRow, SaleType, ProjectDailyLogView, ProjectListRow, ProjectStatus, ProjectSummary, SalesTaskSummary, SalesTrack } from "../types"

export interface ListProjectsQuery {
  /** The search box (owner, 2026-11-10). Searched on the server. */
  q?: string
  status?: ProjectStatus
  managerEmployeeId?: string
  salesAccountId?: string
  /** The Opportunity's track, so a list can show one track or both. */
  track?: SalesTrack
}

export function listWonSales(accessToken: string, filters: Pick<ListProjectsQuery, "q" | "status" | "track"> & { type?: SaleType | "NOT_SORTED" }) {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) if (value) search.set(key, value)
  return apiFetch<{ rows: WonSaleRow[]; truncated: boolean; team: SalesTrack | null }>(`/api/sales/won-sales?${search}`, { accessToken })
}

export function listProjects(accessToken: string, query: ListProjectsQuery = {}): Promise<ProjectListRow[]> {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(query)) if (v) search.set(k, String(v))
  const qs = search.toString()
  return apiFetch<ProjectListRow[]>(`/api/sales/projects${qs ? `?${qs}` : ""}`, { accessToken })
}

export function getProject(accessToken: string, id: string): Promise<ProjectSummary> {
  return apiFetch<ProjectSummary>(`/api/sales/projects/${id}`, { accessToken })
}

export function startProject(accessToken: string, opportunityId: string): Promise<ProjectSummary> {
  return apiFetch<ProjectSummary>(`/api/sales/opportunities/${opportunityId}/project`, { method: "POST", accessToken })
}

export interface UpdateProjectBody {
  name?: string
  managerEmployeeId?: string
  goLiveOn?: string | null
  supportEndsOn?: string | null
  nextRenewalOn?: string | null
  startOn?: string | null
  dueOn?: string | null
  priority?: "LOW" | "NORMAL" | "HIGH"
  budget?: string | null
}

const send = (accessToken: string, path: string, method: string, body?: unknown) =>
  apiFetch<ProjectSummary>(path, { method, accessToken, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })

export const updateProject = (t: string, id: string, body: UpdateProjectBody) => send(t, `/api/sales/projects/${id}`, "PATCH", body)
export const setProjectTeam = (t: string, id: string, members: Array<{ employeeId: string; responsibility: string | null }>) =>
  send(t, `/api/sales/projects/${id}/team`, "PUT", { members })
export const changeProjectStatus = (t: string, id: string, body: { status: ProjectStatus; reason?: string }) =>
  send(t, `/api/sales/projects/${id}/status`, "PATCH", body)
export const addMilestone = (t: string, id: string, body: { title: string; dueOn?: string | null }) =>
  send(t, `/api/sales/projects/${id}/milestones`, "POST", body)
export const updateMilestone = (t: string, milestoneId: string, body: { title?: string; dueOn?: string | null; done?: boolean; moduleId?: string | null; moveTasks?: boolean }) =>
  send(t, `/api/sales/project-milestones/${milestoneId}`, "PATCH", body)
export const removeMilestone = (t: string, milestoneId: string) => send(t, `/api/sales/project-milestones/${milestoneId}`, "DELETE")
export const tickProjectLine = (t: string, id: string, lineId: string) => send(t, `/api/sales/projects/${id}/lines/${lineId}/done`, "PUT")
export const untickProjectLine = (t: string, id: string, lineId: string) => send(t, `/api/sales/projects/${id}/lines/${lineId}/done`, "DELETE")

// ── Project Tasks (spec §2.1) ───────────────────────────────────────────────
export const listProjectTasks = (t: string, id: string) =>
  apiFetch<SalesTaskSummary[]>(`/api/sales/projects/${id}/tasks`, { accessToken: t })

export interface NewProjectTask { title: string; dueOn: string; milestoneId?: string; moduleId?: string; assigneeEmployeeId?: string }

export const addProjectTask = (t: string, id: string, body: NewProjectTask) =>
  apiFetch<SalesTaskSummary>(`/api/sales/projects/${id}/tasks`, { method: "POST", accessToken: t, body: JSON.stringify(body) })

/** All of them are added, or none. */
export const addProjectTasks = (t: string, id: string, tasks: NewProjectTask[]) =>
  apiFetch<{ added: number }>(`/api/sales/projects/${id}/tasks/many`, { method: "POST", accessToken: t, body: JSON.stringify({ tasks }) })

export interface TaskFileRow {
  rowNumber: number; title: string; dueOn: string | null; assigneeEmployeeId: string | null
  milestoneId: string | null; moduleId: string | null; problems: string[]
}

/** Reads an Excel or CSV list and hands the rows back. It saves nothing. */
export function readTaskFile(t: string, id: string, file: File): Promise<{ rows: TaskFileRow[] }> {
  const body = new FormData()
  body.append("file", file)
  return apiFetch<{ rows: TaskFileRow[] }>(`/api/sales/projects/${id}/tasks/read-file`, { method: "POST", accessToken: t, body })
}

export interface UpdateProjectTaskBody {
  title?: string; dueOn?: string; assigneeEmployeeId?: string; milestoneId?: string | null; moduleId?: string | null
}
export const updateProjectTask = (t: string, taskId: string, body: UpdateProjectTaskBody) =>
  apiFetch<SalesTaskSummary>(`/api/sales/project-tasks/${taskId}`, { method: "PATCH", accessToken: t, body: JSON.stringify(body) })

export const deleteProjectTask = (t: string, taskId: string) =>
  apiFetch<void>(`/api/sales/project-tasks/${taskId}`, { method: "DELETE", accessToken: t })

// ── The promised date, and what we wait for from the client ─────────────────
export const addPromise = (t: string, id: string, body: { promisedOn: string; reason?: string; approvedBy?: string; approvedOn?: string }) =>
  send(t, `/api/sales/projects/${id}/promises`, "POST", body)
export const approvePromise = (t: string, promiseId: string, body: { approvedBy: string; approvedOn: string }) =>
  send(t, `/api/sales/project-promises/${promiseId}`, "PATCH", body)
export const addClientItem = (t: string, id: string, body: { item: string; neededOn: string }) =>
  send(t, `/api/sales/projects/${id}/client-items`, "POST", body)
export const updateClientItem = (t: string, itemId: string, body: { item?: string; neededOn?: string; receivedOn?: string | null }) =>
  send(t, `/api/sales/project-client-items/${itemId}`, "PATCH", body)
export const removeClientItem = (t: string, itemId: string) => send(t, `/api/sales/project-client-items/${itemId}`, "DELETE")

export const cancelProjectTask = (t: string, taskId: string, reason: string) =>
  apiFetch<SalesTaskSummary>(`/api/sales/project-tasks/${taskId}/cancel`, { method: "POST", accessToken: t, body: JSON.stringify({ reason }) })

// ── How it is going (spec §2.3) ─────────────────────────────────────────────
export const listProjectActivity = (t: string, id: string) =>
  apiFetch<Array<{ id: string; at: string; byName: string | null; text: string }>>(`/api/sales/projects/${id}/activity`, { accessToken: t })

export const getProjectDailyLog = (t: string, id: string, week?: string) =>
  apiFetch<ProjectDailyLogView>(`/api/sales/projects/${id}/daily-log${week ? `?week=${week}` : ""}`, { accessToken: t })

/**
 * One Daily Log line: what I did on this Project that day, or that I did no
 * work on it. The URL keeps its old `/weekly/project-log` name (owner,
 * 2026-11-02): the Weekly Report is gone, the path was not renamed.
 */
export function saveProjectLog(
  accessToken: string,
  body: { date: string; projectId: string; noWork: boolean; text: string | null }
): Promise<void> {
  return apiFetch<void>("/api/sales/weekly/project-log", { method: "PUT", accessToken, body: JSON.stringify(body) })
}

/** A person takes back a line they wrote. Only their own. */
export function removeProjectLog(accessToken: string, id: string): Promise<void> {
  return apiFetch<void>(`/api/sales/weekly/project-log/${id}`, { method: "DELETE", accessToken })
}

export const listChanges = (accessToken: string, id: string) =>
  apiFetch<ProjectChange[]>(`/api/sales/projects/${id}/changes`, { accessToken })

export type NewChange = Omit<ProjectChange, "id" | "decision" | "decidedOn">
export const addChange = (accessToken: string, id: string, body: NewChange) =>
  apiFetch<ProjectChange>(`/api/sales/projects/${id}/changes`, { method: "POST", accessToken, body: JSON.stringify(body) })

export const updateChange = (accessToken: string, id: string, body: Partial<Omit<ProjectChange, "id" | "askedOn" | "decidedOn">> & { decidedOn?: string }) =>
  apiFetch<ProjectChange>(`/api/sales/project-changes/${id}`, { method: "PATCH", accessToken, body: JSON.stringify(body) })
