import type { NextFunction, Request, Response } from "express"

import { AppError } from "../../../middleware/errorHandler"
import {
  beforeQuotationSummary,
  changeNeed,
  changeOpportunityNextStep,
  setSoftwareNeeded,
  changeOpportunityStage,
  changeOpportunityStatus,
  createOpportunity,
  getOpportunity,
  getOpportunityHistory,
  getOpportunityTimeline,
  listOpportunities,
  listOpportunityOwners,
  opportunityForecast,
  opportunitySummary,
  updateOpportunity,
} from "./opportunity.service"
import { deleteOpportunity } from "./opportunity.delete"
import { opportunityOverview } from "./opportunity.overview"
import {
  addOpportunityLine,
  deleteOpportunityLine,
  reorderOpportunityLines,
  suggestOpportunityLineValues,
  updateOpportunityLine,
} from "./opportunity.line.service"
import { changeClosedDate } from "./closed-date"
import { changeSaleType, correctOpportunityStatus } from "./opportunity.status"
import { addMissedStage, deleteStage, editStage, listStageDates } from "./stage.entries.service"
import { addDocumentFile, addDocumentLink, listDocumentLinks, openDocument, removeDocumentLink, updateDocument } from "./document.service"
import { addModules, deleteModuleTemplate, listModuleTemplates, saveModuleTemplate, updateModuleTemplate } from "./module.service"
import {
  addMissedStageSchema,
  beforeQuotationSummarySchema,
  changeClosedDateSchema,
  editStageSchema,
  changeNeedSchema,
  changeOpportunityNextStepSchema,
  setSoftwareNeededSchema,
  changeOpportunityStageSchema,
  changeOpportunityStatusSchema,
  changeSaleTypeSchema,
  handOverSchema,
  correctOpportunityStatusSchema,
  addDocumentFileSchema,
  addDocumentLinkSchema,
  addModulesSchema,
  moduleTemplateSchema,
  updateDocumentSchema,
  createOpportunityLineSchema,
  createOpportunitySchema,
  listOpportunitySchema,
  opportunitySuggestionSchema,
  reorderOpportunityLinesSchema,
  updateOpportunityLineSchema,
  updateOpportunitySchema,
} from "./opportunity.validators"
import { handOverToSoftware, listHandOverOwners } from "./opportunity.handover"

export async function createOpportunityHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(201).json(await createOpportunity(createOpportunitySchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function listOpportunitiesHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listOpportunities(listOpportunitySchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function opportunityForecastHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await opportunityForecast(listOpportunitySchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function opportunitySummaryHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await opportunitySummary(listOpportunitySchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function opportunityOverviewHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await opportunityOverview(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function listOpportunityOwnersHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listOpportunityOwners(req.user!)) }
  catch (err) { return next(err) }
}

export async function beforeQuotationSummaryHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await beforeQuotationSummary(beforeQuotationSummarySchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function getOpportunityHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await getOpportunity(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function deleteOpportunityHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try {
    await deleteOpportunity(req.params.id, req.user!)
    return res.status(204).end()
  } catch (err) { return next(err) }
}

export async function updateOpportunityHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await updateOpportunity(req.params.id, updateOpportunitySchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function changeOpportunityStageHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await changeOpportunityStage(req.params.id, changeOpportunityStageSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

/** Who may own the Software Opportunity this one is handed to. */
export async function listHandOverOwnersHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listHandOverOwners(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

/** Hand the software part to the Software team, once, as a linked Opportunity. */
export async function handOverHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await handOverToSoftware(req.params.id, handOverSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function changeOpportunityStatusHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await changeOpportunityStatus(req.params.id, changeOpportunityStatusSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

/** The one way back from a final status, for a Sales Admin (spec §1.4). */
export async function correctOpportunityStatusHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await correctOpportunityStatus(req.params.id, correctOpportunityStatusSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function listDocumentLinksHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listDocumentLinks(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function addDocumentLinkHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await addDocumentLink(req.params.id, addDocumentLinkSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function addDocumentFileHandler(req: Request<{ id: string }>, res: Response) {
  if (!req.file) throw new AppError(400, "Choose a file to upload.")
  res.status(201).json(await addDocumentFile(req.params.id, addDocumentFileSchema.parse(req.body), req.file, req.user!))
}

export async function openDocumentHandler(req: Request<{ linkId: string }>, res: Response) {
  res.json(await openDocument(req.params.linkId, req.user!))
}

export async function updateDocumentHandler(req: Request<{ linkId: string }>, res: Response) {
  res.json(await updateDocument(req.params.linkId, updateDocumentSchema.parse(req.body), req.user!))
}

export async function addModulesHandler(req: Request<{ id: string }>, res: Response) {
  res.status(201).json(await addModules(req.params.id, addModulesSchema.parse(req.body), req.user!))
}

export async function listModuleTemplatesHandler(req: Request, res: Response) {
  res.json(await listModuleTemplates(req.user!))
}

export async function saveModuleTemplateHandler(req: Request, res: Response) {
  res.status(201).json(await saveModuleTemplate(moduleTemplateSchema.parse(req.body), req.user!))
}

export async function updateModuleTemplateHandler(req: Request<{ templateId: string }>, res: Response) {
  res.json(await updateModuleTemplate(req.params.templateId, moduleTemplateSchema.parse(req.body), req.user!))
}

export async function deleteModuleTemplateHandler(req: Request<{ templateId: string }>, res: Response) {
  await deleteModuleTemplate(req.params.templateId, req.user!)
  res.status(204).send()
}

export async function removeDocumentLinkHandler(req: Request<{ linkId: string }>, res: Response, next: NextFunction) {
  try { return res.status(204).json(await removeDocumentLink(req.params.linkId, req.user!)) }
  catch (err) { return next(err) }
}

export async function changeOpportunityNextStepHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await changeOpportunityNextStep(req.params.id, changeOpportunityNextStepSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function changeNeedHandler(req: Request<{ id: string }>, res: Response) {
  res.json(await changeNeed(req.params.id, changeNeedSchema.parse(req.body), req.user!))
}

/** The weekly report's Application column, answered on the deal (§26.9). */
export async function setSoftwareNeededHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await setSoftwareNeeded(req.params.id, setSoftwareNeededSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function getOpportunityTimelineHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await getOpportunityTimeline(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function getOpportunityHistoryHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await getOpportunityHistory(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function addOpportunityLineHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await addOpportunityLine(req.params.id, createOpportunityLineSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function updateOpportunityLineHandler(req: Request<{ lineId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await updateOpportunityLine(req.params.lineId, updateOpportunityLineSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function deleteOpportunityLineHandler(req: Request<{ lineId: string }>, res: Response, next: NextFunction) {
  try { await deleteOpportunityLine(req.params.lineId, req.user!); return res.status(204).send() }
  catch (err) { return next(err) }
}

export async function reorderOpportunityLinesHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await reorderOpportunityLines(req.params.id, reorderOpportunityLinesSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function suggestOpportunityLinesHandler(req: Request, res: Response, next: NextFunction) {
  try { return res.status(200).json(await suggestOpportunityLineValues(opportunitySuggestionSchema.parse(req.query), req.user!)) }
  catch (err) { return next(err) }
}

export async function listStageDatesHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await listStageDates(req.params.id, req.user!)) }
  catch (err) { return next(err) }
}

export async function addMissedStageHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(201).json(await addMissedStage(req.params.id, addMissedStageSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function editStageHandler(req: Request<{ id: string; entryId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await editStage(req.params.id, req.params.entryId, editStageSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function deleteStageHandler(req: Request<{ id: string; entryId: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await deleteStage(req.params.id, req.params.entryId, req.user!)) }
  catch (err) { return next(err) }
}

export async function changeClosedDateHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try { return res.status(200).json(await changeClosedDate(req.params.id, changeClosedDateSchema.parse(req.body), req.user!)) }
  catch (err) { return next(err) }
}

export async function changeSaleTypeHandler(req: Request<{ id: string }>, res: Response, next: NextFunction) {
  try {
    const { saleType } = changeSaleTypeSchema.parse(req.body)
    return res.json(await changeSaleType(req.params.id, saleType, req.user!))
  } catch (error) { next(error) }
}
