import { deliverySchema, updateDelivery } from "./line.delivery"
import { Router } from "express"

import { salesDocumentUpload } from "../../media/media.upload"

import { SalesRole } from "../../../generated/prisma/client"
import { requireAuth } from "../../../middleware/requireAuth"
import { requireSales } from "../../../middleware/requireSales"
import { requireSalesPermission } from "../../../middleware/requireSalesPermission"
import {
  addDocumentFileHandler,
  addDocumentLinkHandler,
  addModulesHandler,
  deleteModuleTemplateHandler,
  listModuleTemplatesHandler,
  openDocumentHandler,
  saveModuleTemplateHandler,
  updateDocumentHandler,
  updateModuleTemplateHandler,
  addOpportunityLineHandler,
  beforeQuotationSummaryHandler,
  changeNeedHandler,
  changeOpportunityNextStepHandler,
  changeOpportunityStageHandler,
  changeOpportunityStatusHandler,
  changeSaleTypeHandler,
  correctOpportunityStatusHandler,
  createOpportunityHandler,
  deleteOpportunityHandler,
  deleteOpportunityLineHandler,
  getOpportunityHandler,
  getOpportunityHistoryHandler,
  getOpportunityTimelineHandler,
  handOverHandler,
  listHandOverOwnersHandler,
  listDocumentLinksHandler,
  listOpportunitiesHandler,
  listOpportunityOwnersHandler,
  opportunityForecastHandler,
  opportunityOverviewHandler,
  opportunitySummaryHandler,
  addMissedStageHandler,
  changeClosedDateHandler,
  deleteStageHandler,
  editStageHandler,
  listStageDatesHandler,
  removeDocumentLinkHandler,
  reorderOpportunityLinesHandler,
  setSoftwareNeededHandler,
  suggestOpportunityLinesHandler,
  updateOpportunityHandler,
  updateOpportunityLineHandler,
} from "./opportunity.controller"

const router = Router()

router.get("/opportunities", requireAuth, requireSales(), listOpportunitiesHandler)
router.post("/opportunities", requireAuth, requireSales(), requireSalesPermission("opportunity.create"), createOpportunityHandler)
router.get("/opportunities/owners", requireAuth, requireSales(), listOpportunityOwnersHandler)
// Literal paths, so they are never read as an id (owner, 2026-11-02).
// Literal paths before "/opportunities/:id".
router.get("/opportunities/forecast", requireAuth, requireSales(), opportunityForecastHandler)
router.get("/opportunities/summary", requireAuth, requireSales(), opportunitySummaryHandler)
router.get("/opportunities/before-quotation/summary", requireAuth, requireSales(), beforeQuotationSummaryHandler)
router.get("/opportunities/:id", requireAuth, requireSales(), getOpportunityHandler)
router.get("/opportunities/:id/overview", requireAuth, requireSales(), opportunityOverviewHandler)
router.patch("/opportunities/:id", requireAuth, requireSales(), updateOpportunityHandler)
router.delete("/opportunities/:id", requireAuth, requireSales(), requireSalesPermission("opportunity.delete"), deleteOpportunityHandler)
router.patch("/opportunities/:id/stage", requireAuth, requireSales(), requireSalesPermission("opportunity.change_stage"), changeOpportunityStageHandler)
router.get("/opportunities/:id/stage-dates", requireAuth, requireSales(), listStageDatesHandler)
router.post("/opportunities/:id/stage-dates", requireAuth, requireSales(), requireSalesPermission("opportunity.change_stage"), addMissedStageHandler)
router.patch("/opportunities/:id/stage-dates/:entryId", requireAuth, requireSales(), requireSalesPermission("opportunity.change_stage"), editStageHandler)
router.delete("/opportunities/:id/stage-dates/:entryId", requireAuth, requireSales(), requireSalesPermission("opportunity.change_stage"), deleteStageHandler)
router.patch("/opportunities/:id/closed-date", requireAuth, requireSales(SalesRole.SALES_ADMIN, SalesRole.SALES_MANAGER), changeClosedDateHandler)
router.patch("/opportunities/:id/status", requireAuth, requireSales(), requireSalesPermission("opportunity.change_status"), changeOpportunityStatusHandler)
// The Hand-over (spec §2.5). Both sit under `/opportunities/:id`, so they are
// declared with the rest of that family, above the `/opportunities/:id` read.
router.get("/opportunities/:id/handover-owners", requireAuth, requireSales(), listHandOverOwnersHandler)
router.post("/opportunities/:id/handover", requireAuth, requireSales(), requireSalesPermission("opportunity.hand_over"), handOverHandler)
// Document links (spec 2026-09-28 §1.5). `/documents/:linkId` rather than
// `/opportunities/:id/documents/:linkId`, so the path can never be read as
// `/opportunities/:id`; it matches how `/lines/:lineId` is routed today.
router.get("/opportunities/:id/documents", requireAuth, requireSales(), listDocumentLinksHandler)
router.post("/opportunities/:id/documents", requireAuth, requireSales(), addDocumentLinkHandler)
// A file is sent as a form with one `file` part. It opens through a signed
// address that is asked for each time, so nobody can pass a lasting one on.
router.post("/opportunities/:id/documents/file", requireAuth, requireSales(), salesDocumentUpload, addDocumentFileHandler)
router.get("/documents/:linkId/open", requireAuth, requireSales(), openDocumentHandler)
router.patch("/documents/:linkId", requireAuth, requireSales(), updateDocumentHandler)
router.delete("/documents/:linkId", requireAuth, requireSales(), requireSalesPermission("opportunity.remove_document"), removeDocumentLinkHandler)
// Won, Lost and Cancelled are final; a Sales Admin corrects a mistake here (spec 2026-09-28 §1.4).
router.patch("/opportunities/:id/sale-type", requireAuth, requireSales(), changeSaleTypeHandler)
router.post("/opportunities/:id/correct-status", requireAuth, requireSales(), correctOpportunityStatusHandler)
router.patch("/opportunities/:id/next-step", requireAuth, requireSales(), changeOpportunityNextStepHandler)
router.patch("/opportunities/:id/need", requireAuth, requireSales(), changeNeedHandler)
// The weekly report Application column, answered on the deal (§26.9).
router.patch("/opportunities/:id/software-needed", requireAuth, requireSales(), setSoftwareNeededHandler)
router.get("/opportunities/:id/timeline", requireAuth, requireSales(), getOpportunityTimelineHandler)
router.get("/opportunities/:id/history", requireAuth, requireSales(), getOpportunityHistoryHandler)

router.post("/opportunities/:id/lines", requireAuth, requireSales(), requireSalesPermission("opportunity.edit_products"), addOpportunityLineHandler)
// Many modules at once, and saved sets of them (owner, 2026-12-24).
router.post("/opportunities/:id/modules", requireAuth, requireSales(), requireSalesPermission("opportunity.edit_products"), addModulesHandler)
router.get("/module-templates", requireAuth, requireSales(), listModuleTemplatesHandler)
router.post("/module-templates", requireAuth, requireSales(), saveModuleTemplateHandler)
router.put("/module-templates/:templateId", requireAuth, requireSales(), updateModuleTemplateHandler)
router.delete("/module-templates/:templateId", requireAuth, requireSales(), deleteModuleTemplateHandler)
router.put("/opportunities/:id/lines/reorder", requireAuth, requireSales(), requireSalesPermission("opportunity.edit_products"), reorderOpportunityLinesHandler)
router.patch("/lines/:lineId", requireAuth, requireSales(), requireSalesPermission("opportunity.edit_products"), updateOpportunityLineHandler)
router.delete("/lines/:lineId", requireAuth, requireSales(), requireSalesPermission("opportunity.edit_products"), deleteOpportunityLineHandler)
router.get("/suggestions/oem", requireAuth, requireSales(), suggestOpportunityLinesHandler)

router.patch<{ lineId: string }>("/lines/:lineId/delivery", requireAuth, requireSales(), async (req, res) => {
  res.json(await updateDelivery(req.params.lineId, deliverySchema.parse(req.body), req.user!))
})

export default router
