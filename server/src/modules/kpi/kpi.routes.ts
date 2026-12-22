import { Router } from "express"

import { requireAuth } from "../../middleware/requireAuth"
import { requireRole } from "../../middleware/requireRole"
import { KPI_SETUP_ROLES } from "./kpi.access"
import {
  createPeriodHandler,
  createScorecardHandler,
  deletePeriodHandler,
  deleteScorecardHandler,
  getScorecardHandler,
  listMetricsHandler,
  listPeriodsHandler,
  listScorecardsHandler,
  saveLinesHandler,
  startScorecardHandler,
  updatePeriodHandler,
} from "./kpi.controller"

const router = Router()
const setup = [requireAuth, requireRole(...KPI_SETUP_ROLES)]

router.get("/metrics", ...setup, listMetricsHandler)

router.get("/periods", ...setup, listPeriodsHandler)
router.post("/periods", ...setup, createPeriodHandler)
router.patch("/periods/:id", ...setup, updatePeriodHandler)
router.delete("/periods/:id", ...setup, deletePeriodHandler)

router.get("/scorecards", ...setup, listScorecardsHandler)
router.post("/scorecards", ...setup, createScorecardHandler)
router.get("/scorecards/:id", ...setup, getScorecardHandler)
router.delete("/scorecards/:id", ...setup, deleteScorecardHandler)
router.put("/scorecards/:id/lines", ...setup, saveLinesHandler)
router.post("/scorecards/:id/start", ...setup, startScorecardHandler)

export default router
