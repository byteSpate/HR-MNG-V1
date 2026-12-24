import { z } from "zod"
import { listChanges, addChange, updateChange } from "./project.changes"
import { addChangeSchema, updateChangeSchema } from "./project.validators"

import type { NextFunction, Request, Response } from "express"

import { removeProjectLog, saveProjectLog } from "./project.log"
import { changeProjectStatus, getProject, listProjects, setProjectTeam, startProject, updateProject } from "./project.service"
import { addMilestone, removeMilestone, tickLine, untickLine, updateMilestone } from "./project.milestone.service"
import {
  addClientItemSchema,
  addMilestoneSchema,
  addPromiseSchema,
  addProjectTaskSchema,
  addProjectTasksSchema,
  approvePromiseSchema,
  updateClientItemSchema,
  updateProjectTaskSchema,
  cancelProjectTaskSchema,
  changeProjectStatusSchema,
  listProjectSchema,
  saveProjectLogSchema,
  setProjectTeamSchema,
  updateMilestoneSchema,
  updateProjectSchema,
} from "./project.validators"
import { addProjectTask, addProjectTasks, cancelProjectTask, deleteProjectTask, listProjectTasks, updateProjectTask } from "./project.task.service"
import { readTaskFile } from "./project.task.file"
import { addClientItem, addPromise, approvePromise, removeClientItem, updateClientItem } from "./project.promise"
import { AppError } from "../../../middleware/errorHandler"
import { listProjectActivity } from "./project.activity"
import { getProjectDailyLog } from "./project.dailylog"

export async function startProjectHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await startProject(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function listProjectsHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listProjects(listProjectSchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function getProjectHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await getProject(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function updateProjectHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await updateProject(req.params.id, updateProjectSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function setProjectTeamHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await setProjectTeam(req.params.id, setProjectTeamSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function changeProjectStatusHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await changeProjectStatus(req.params.id, changeProjectStatusSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function addMilestoneHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await addMilestone(req.params.id, addMilestoneSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function updateMilestoneHandler(req: Request<{ milestoneId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await updateMilestone(req.params.milestoneId, updateMilestoneSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function removeMilestoneHandler(req: Request<{ milestoneId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await removeMilestone(req.params.milestoneId, req.user!)) }
  catch (err) { return next(err) }
}

export async function tickLineHandler(req: Request<{ id: string; lineId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await tickLine(req.params.id, req.params.lineId, req.user!)) }
  catch (err) { return next(err) }
}

export async function untickLineHandler(req: Request<{ id: string; lineId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await untickLine(req.params.id, req.params.lineId, req.user!)) }
  catch (err) { return next(err) }
}

export async function listProjectTasksHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listProjectTasks(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function addProjectTaskHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await addProjectTask(req.params.id, addProjectTaskSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function cancelProjectTaskHandler(req: Request<{ taskId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await cancelProjectTask(req.params.taskId, cancelProjectTaskSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function listProjectActivityHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listProjectActivity(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

/**
 * A Daily Log line, written or taken back. The URLs keep their old
 * `/weekly/project-log` names so nothing that calls them has to change, even
 * though the Weekly Report itself is retired (owner, 2026-11-02).
 */
export async function saveProjectLogHandler(req: Request, res: Response, next: NextFunction) {
  try { await saveProjectLog(saveProjectLogSchema.parse(req.body), req.user!); return res.status(204).send() }
  catch (err) { return next(err) }
}

export async function removeProjectLogHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { await removeProjectLog(req.params.id, req.user!); return res.status(204).send() }
  catch (err) { return next(err) }
}

/** The Project's Daily Log for a week, as a date string or absent for this one. */
export async function getProjectDailyLogHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try {
    const { week } = z.object({
      week: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-09-28").optional(),
    }).parse(req.query)
    return res.status(200).json(await getProjectDailyLog(req.params.id, { week }, req.user!))
  }
  catch (err) { return next(err) }
}

export async function listChangesHandler(req: Request<{ id: string }>, res: Response) {
  res.json(await listChanges(req.params.id, req.user!))
}

export async function addChangeHandler(req: Request<{ id: string }>, res: Response) {
  res.status(201).json(await addChange(req.params.id, addChangeSchema.parse(req.body), req.user!))
}

export async function updateChangeHandler(req: Request<{ id: string }>, res: Response) {
  res.json(await updateChange(req.params.id, updateChangeSchema.parse(req.body), req.user!))
}

type ById = Request<{ id: string }>
type ByTask = Request<{ taskId: string }>

export async function addProjectTasksHandler(req: ById, res: Response) {
  res.status(201).json(await addProjectTasks(req.params.id, addProjectTasksSchema.parse(req.body), req.user!))
}

export async function readTaskFileHandler(req: ById, res: Response) {
  if (!req.file) throw new AppError(400, "Choose an Excel (.xlsx) or CSV file.")
  res.json(await readTaskFile(req.params.id, req.file, req.user!))
}

export async function updateProjectTaskHandler(req: ByTask, res: Response) {
  res.json(await updateProjectTask(req.params.taskId, updateProjectTaskSchema.parse(req.body), req.user!))
}

export async function deleteProjectTaskHandler(req: ByTask, res: Response) {
  await deleteProjectTask(req.params.taskId, req.user!)
  res.status(204).send()
}

export async function addPromiseHandler(req: ById, res: Response) {
  res.status(201).json(await addPromise(req.params.id, addPromiseSchema.parse(req.body), req.user!))
}

export async function approvePromiseHandler(req: ById, res: Response) {
  res.json(await approvePromise(req.params.id, approvePromiseSchema.parse(req.body), req.user!))
}

export async function addClientItemHandler(req: ById, res: Response) {
  res.status(201).json(await addClientItem(req.params.id, addClientItemSchema.parse(req.body), req.user!))
}

export async function updateClientItemHandler(req: ById, res: Response) {
  res.json(await updateClientItem(req.params.id, updateClientItemSchema.parse(req.body), req.user!))
}

export async function removeClientItemHandler(req: ById, res: Response) {
  res.json(await removeClientItem(req.params.id, req.user!))
}
