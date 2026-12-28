import { Router } from "express"

import { requireAuth } from "../../middleware/requireAuth"
import { addMarksHandler, myGuidesHandler, setLanguageHandler } from "./guide.controller"

const router = Router()

// Every person reads and writes only their own marks.
router.get("/", requireAuth, myGuidesHandler)
router.put("/language", requireAuth, setLanguageHandler)
router.post("/:guide/marks", requireAuth, addMarksHandler)

export default router
