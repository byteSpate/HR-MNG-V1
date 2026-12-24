import { listWonSales, wonSalesSchema } from "./won-sales"
import { Router } from "express"

import { spreadsheetUpload } from "../../media/media.upload"
import { requireAuth } from "../../../middleware/requireAuth"
import { requireSales } from "../../../middleware/requireSales"
import { requireSalesPermission } from "../../../middleware/requireSalesPermission"
import {
  listChangesHandler, addChangeHandler, updateChangeHandler,
  addMilestoneHandler, addProjectTaskHandler, cancelProjectTaskHandler, changeProjectStatusHandler,
  getProjectDailyLogHandler, getProjectHandler, removeProjectLogHandler, saveProjectLogHandler, listProjectActivityHandler, listProjectsHandler, listProjectTasksHandler,
  removeMilestoneHandler, setProjectTeamHandler, startProjectHandler, tickLineHandler,
  addClientItemHandler, addProjectTasksHandler, addPromiseHandler, approvePromiseHandler, deleteProjectTaskHandler,
  readTaskFileHandler, removeClientItemHandler, updateClientItemHandler, updateProjectTaskHandler,
  untickLineHandler, updateMilestoneHandler, updateProjectHandler,
} from "./project.controller"

const router = Router()

router.get("/projects/:id/changes", requireAuth, requireSales(), listChangesHandler)
router.post("/projects/:id/changes", requireAuth, requireSales(), requireSalesPermission("project.edit"), addChangeHandler)
router.patch("/project-changes/:id", requireAuth, requireSales(), requireSalesPermission("project.edit"), updateChangeHandler)

// Projects (spec 2026-09-28 §1.7, §1.10). Literal paths before `:id`.
// Milestones use `/project-milestones/:milestoneId` rather than
// `/projects/milestones/:milestoneId`, so `/projects/:id` can never read
// "milestones" as an id.
router.post("/opportunities/:id/project", requireAuth, requireSales(), requireSalesPermission("project.start"), startProjectHandler)
router.get("/projects", requireAuth, requireSales(), listProjectsHandler)
router.patch("/project-milestones/:milestoneId", requireAuth, requireSales(), requireSalesPermission("project.edit"), updateMilestoneHandler)
router.delete("/project-milestones/:milestoneId", requireAuth, requireSales(), requireSalesPermission("project.edit"), removeMilestoneHandler)
// Project Tasks (spec §2.1). Same rule as milestones: the task's own cancel
// lives at `/project-tasks/:taskId`, so it can never be read as a Project id.
router.post("/project-tasks/:taskId/cancel", requireAuth, requireSales(), cancelProjectTaskHandler)
router.patch("/project-tasks/:taskId", requireAuth, requireSales(), updateProjectTaskHandler)
router.delete("/project-tasks/:taskId", requireAuth, requireSales(), deleteProjectTaskHandler)
// Many tasks at once: read a file into rows first, then save the rows.
router.post("/projects/:id/tasks/read-file", requireAuth, requireSales(), spreadsheetUpload, readTaskFileHandler)
router.post("/projects/:id/tasks/many", requireAuth, requireSales(), addProjectTasksHandler)
// The date promised to the client, and what we wait for from them.
router.post("/projects/:id/promises", requireAuth, requireSales(), requireSalesPermission("project.edit"), addPromiseHandler)
router.patch("/project-promises/:id", requireAuth, requireSales(), requireSalesPermission("project.edit"), approvePromiseHandler)
router.post("/projects/:id/client-items", requireAuth, requireSales(), requireSalesPermission("project.edit"), addClientItemHandler)
router.patch("/project-client-items/:id", requireAuth, requireSales(), requireSalesPermission("project.edit"), updateClientItemHandler)
router.delete("/project-client-items/:id", requireAuth, requireSales(), requireSalesPermission("project.edit"), removeClientItemHandler)
router.get("/projects/:id", requireAuth, requireSales(), getProjectHandler)
router.patch("/projects/:id", requireAuth, requireSales(), requireSalesPermission("project.edit"), updateProjectHandler)
router.put("/projects/:id/team", requireAuth, requireSales(), requireSalesPermission("project.edit"), setProjectTeamHandler)
router.patch("/projects/:id/status", requireAuth, requireSales(), changeProjectStatusHandler)
router.post("/projects/:id/milestones", requireAuth, requireSales(), requireSalesPermission("project.edit"), addMilestoneHandler)
router.get("/projects/:id/activity", requireAuth, requireSales(), listProjectActivityHandler)
router.get("/projects/:id/daily-log", requireAuth, requireSales(), getProjectDailyLogHandler)
// Kept at their old paths (owner, 2026-11-02): the Daily Log tab calls these.
router.put("/weekly/project-log", requireAuth, requireSales(), saveProjectLogHandler)
router.delete("/weekly/project-log/:id", requireAuth, requireSales(), removeProjectLogHandler)
router.get("/projects/:id/tasks", requireAuth, requireSales(), listProjectTasksHandler)
router.post("/projects/:id/tasks", requireAuth, requireSales(), addProjectTaskHandler)
router.put("/projects/:id/lines/:lineId/done", requireAuth, requireSales(), tickLineHandler)
router.delete("/projects/:id/lines/:lineId/done", requireAuth, requireSales(), untickLineHandler)

router.get("/won-sales", requireAuth, requireSales(), async (req, res) => {
  res.json(await listWonSales(wonSalesSchema.parse(req.query), req.user!))
})

export default router
