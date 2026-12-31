import { Router } from "express"

import { requireAuth } from "../../../middleware/requireAuth"
import { requireSales } from "../../../middleware/requireSales"
import { createChallengeHandler, deleteChallengeHandler, listChallengesHandler, updateChallengeHandler } from "./challenge.controller"

const router = Router()

// Reads follow the account's read gate. Writes are narrowed inside the service
// to the owner, the collaborators, Sales Managers and Sales Admins.
router.get("/accounts/:id/challenges", requireAuth, requireSales(), listChallengesHandler)
router.post("/accounts/:id/challenges", requireAuth, requireSales(), createChallengeHandler)
router.patch("/challenges/:id", requireAuth, requireSales(), updateChallengeHandler)
router.delete("/challenges/:id", requireAuth, requireSales(), deleteChallengeHandler)

export default router
