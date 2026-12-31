/**
 * The funnel's routes (revision §27.18).
 *
 * A router of its own, mounted by one line in `sales.routes.ts` under
 * `/funnel`. Every feature folder now owns its routes the same way (§28); the
 * funnel was the first.
 */

import { Router } from "express"

import { SalesRole } from "../../../generated/prisma/client"
import { requireAuth } from "../../../middleware/requireAuth"
import { requireSales } from "../../../middleware/requireSales"
import { requireSalesPermission } from "../../../middleware/requireSalesPermission"
import {
  addManagementNoteHandler,
  completeMeetingHandler,
  createFunnelActionHandler,
  createTakeOutHandler,
  editFunnelCellHandler,
  getPersonWeekHandler,
  getWeeklyFunnelReportHandler,
  getFunnelHandler,
  getFunnelMeetingHandler,
  listFunnelTeamHandler,
  listMeetingActionsHandler,
  listTakeOutsHandler,
  openFunnelMeetingHandler,
  reopenMeetingHandler,
  setMeetingAttendeesHandler,
  setMeetingNoteHandler,
  setPersonReviewedHandler,
} from "./funnel.controller"

const router = Router()

// ── the grid ──

// Before "/", so "team" is never read as a query against the caller's own
// funnel and quietly answered with the wrong thing.
// A Sales Admin can switch this on for Sales Users (`team.funnel`). The Funnel
// Meeting routes below stay Sales Admin only.
router.get("/team", requireAuth, requireSales(), requireSalesPermission("team.funnel"), listFunnelTeamHandler)

/**
 * One person's funnel. No employeeId means the caller's own; naming somebody
 * else needs a Sales Admin, which the service checks rather than the route —
 * a Sales User asking for their own funnel by id must still be allowed.
 */
router.get("/", requireAuth, requireSales(), getFunnelHandler)

/** A cell, edited in place. Deal access decides this, not a sales role. */
router.patch("/cell", requireAuth, requireSales(), requireSalesPermission("funnel.edit_cell"), editFunnelCellHandler)

/** What everybody did this week. The same figures as the Thursday email. */
router.get(
  "/weekly-report",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  getWeeklyFunnelReportHandler
)

// ── the meeting ──

// The literal "/meeting" paths before "/meeting/:id/...", so a fixed path is
// never read as an id.
router.get("/meeting", requireAuth, requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER), getFunnelMeetingHandler)
router.post("/meeting", requireAuth, requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER), openFunnelMeetingHandler)

router.put(
  "/meeting/:id/attendees",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  setMeetingAttendeesHandler
)
router.put(
  "/meeting/:id/reviewed",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  setPersonReviewedHandler
)
router.put(
  "/meeting/:id/note",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  setMeetingNoteHandler
)
router.post(
  "/meeting/:id/complete",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  completeMeetingHandler
)
router.post(
  "/meeting/:id/reopen",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  reopenMeetingHandler
)

/** A management note on a deal, written during the review (§27.8). */
router.post(
  "/meeting/:id/notes",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN),
  addManagementNoteHandler
)

// ── action items (§27.13) ──

router.get(
  "/meeting/:id/actions",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  listMeetingActionsHandler
)
router.post(
  "/meeting/:id/actions",
  requireAuth,
  requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER),
  createFunnelActionHandler
)

// ── take-outs (owner, 2026-11-02) ──
// A literal path, so it is never read as an id. Giving one is for a Sales Admin
// (or a Super Admin). Reading follows the Funnel's own rule in the service: your
// own, or anybody's when the team switch is on.
// One person's week for the Saturday page. Same read rule as the grid and the team list.
router.get("/week", requireAuth, requireSales(), getPersonWeekHandler)
router.post("/take-outs", requireAuth, requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER), createTakeOutHandler)
router.get("/take-outs", requireAuth, requireSales(), listTakeOutsHandler)

export default router
