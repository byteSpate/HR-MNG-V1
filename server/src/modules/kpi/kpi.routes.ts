import { Router } from "express"

import { Role } from "../../generated/prisma/client"
import { requireAuth } from "../../middleware/requireAuth"
import { requireRole } from "../../middleware/requireRole"
import { KPI_SETUP_ROLES } from "./kpi.access"
import {
  addEntryHandler,
  checkMonthHandler,
  createPeriodHandler,
  createScorecardHandler,
  decideEntryHandler,
  deletePeriodHandler,
  deleteScorecardHandler,
  exportScorecardHandler,
  exportScorecardsHandler,
  exportTeamHandler,
  getScorecardHandler,
  keepTargetHandler,
  lineEvidenceHandler,
  getReviewHandler,
  listEntriesHandler,
  listMetricsHandler,
  listReviewsHandler,
  makeFinalHandler,
  listPeriodsHandler,
  listScorecardsHandler,
  myScorecardsHandler,
  removeEntryHandler,
  reopenFinalHandler,
  replyToReviewHandler,
  salesTargetHandler,
  saveLinesHandler,
  scorecardResultHandler,
  startScorecardHandler,
  teamPeriodsHandler,
  teamScorecardsHandler,
  teamTrendHandler,
  trendHandler,
  updatePeriodHandler,
} from "./kpi.controller"

const router = Router()
const setup = [requireAuth, requireRole(...KPI_SETUP_ROLES)]

// Reading. Any signed-in person may ask; the service decides what they see.
router.get("/me", requireAuth, myScorecardsHandler)
router.get("/scorecards/:id/export", requireAuth, exportScorecardHandler)
router.get("/scorecards/:id/result", requireAuth, scorecardResultHandler)
router.get("/scorecards/:id/lines/:lineId/evidence", requireAuth, lineEvidenceHandler)
router.get("/team/periods", requireAuth, requireRole(Role.REPORTING_MANAGER), teamPeriodsHandler)
router.get("/team/trend", requireAuth, requireRole(Role.REPORTING_MANAGER), teamTrendHandler)
router.get("/team/export", requireAuth, requireRole(Role.REPORTING_MANAGER), exportTeamHandler)
router.get("/team", requireAuth, requireRole(Role.REPORTING_MANAGER), teamScorecardsHandler)

// Results added by hand. The person adds and takes back; HR decides.
router.get("/scorecards/:id/lines/:lineId/entries", requireAuth, listEntriesHandler)
router.post("/scorecards/:id/entries", requireAuth, addEntryHandler)
router.delete("/entries/:id", requireAuth, removeEntryHandler)
router.post("/entries/:id/decision", ...setup, decideEntryHandler)

// Monthly checks and the final score. HR makes them; only a Super Admin opens a final score again.
router.get("/scorecards/:id/reviews", requireAuth, listReviewsHandler)
router.post("/scorecards/:id/reviews", ...setup, checkMonthHandler)
router.post("/scorecards/:id/final", ...setup, makeFinalHandler)
router.post("/scorecards/:id/reopen", requireAuth, requireRole(Role.SUPER_ADMIN), reopenFinalHandler)
router.get("/reviews/:id", requireAuth, getReviewHandler)
router.post("/reviews/:id/reply", requireAuth, replyToReviewHandler)

// Setting up. HR only.
router.get("/metrics", ...setup, listMetricsHandler)

router.get("/periods", ...setup, listPeriodsHandler)
router.post("/periods", ...setup, createPeriodHandler)
router.patch("/periods/:id", ...setup, updatePeriodHandler)
router.delete("/periods/:id", ...setup, deletePeriodHandler)

router.get("/trend", ...setup, trendHandler)
router.get("/scorecards", ...setup, listScorecardsHandler)
router.post("/scorecards", ...setup, createScorecardHandler)
// Before `/scorecards/:id`, or "export" would be read as an id.
router.get("/scorecards/export", ...setup, exportScorecardsHandler)
router.get("/scorecards/:id", ...setup, getScorecardHandler)
router.delete("/scorecards/:id", ...setup, deleteScorecardHandler)
router.put("/scorecards/:id/lines", ...setup, saveLinesHandler)
// The target on the Sales overview, for the KPI "Value of deals won". It never changes the KPI by itself.
router.get("/scorecards/:id/sales-target", ...setup, salesTargetHandler)
router.post("/scorecards/:id/sales-target/keep", ...setup, keepTargetHandler)
router.post("/scorecards/:id/start", ...setup, startScorecardHandler)

export default router
