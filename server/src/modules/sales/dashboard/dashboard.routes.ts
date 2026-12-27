import { Router } from "express"

import { requireAuth } from "../../../middleware/requireAuth"
import { requireSales } from "../../../middleware/requireSales"
import { getHeatmapOverviewHandler, getSalesDashboardHandler, listSalesPeopleHandler } from "./dashboard.controller"

const router = Router()

router.get("/dashboard", requireAuth, requireSales(), getSalesDashboardHandler)
// The names for the person picker on the Overview pages.
router.get("/dashboard/people", requireAuth, requireSales(), listSalesPeopleHandler)
// The Heatmap band (owner, 2026-10-18). Same scope rules as the dashboard.
router.get("/dashboard/heatmap", requireAuth, requireSales(), getHeatmapOverviewHandler)

export default router
