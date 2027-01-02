import { apiFetch } from "../client"
import type {
  ChangeNextStepBody,
  NeedBody,
  BeforeQuotationSummary,
  CreateOpportunityBody,
  DocumentLinkSummary,
  DocumentSharing,
  SalesDocumentType,
  ModuleTemplateSummary,
  SaleType,
  ForecastKey,
  OpportunityLineBody,
  OpportunityLineSummary,
  OpportunityHistory,
  OpportunityListSummary,
  OpportunityOverview,
  OpportunityPage,
  OpportunityStage,
  OpportunityStatus,
  OpportunityDetail,
  OpportunitySummary,
  StageDates,
  SalesStage,
  QuoteBody,
  UpdateOpportunityBody,
  UpdateOpportunityLineBody,
  TimelineItem,
} from "../types"

export type OpportunitySort = "name" | "owner" | "stage" | "nextStep" | "value" | "close"

export interface ListOpportunitiesQuery {
  /** The search box (owner, 2026-11-10). Searched on the server. */
  q?: string
  /** CLOSED_OTHER is Lost and Cancelled together. */
  status?: OpportunityStatus | "CLOSED_OTHER"
  stage?: OpportunityStage
  salesAccountId?: string
  ownerEmployeeId?: string
  mine?: boolean
  closing?: number
  quiet?: number
  stuck?: number
  late?: boolean
  closePassed?: boolean
  sort?: OpportunitySort
  dir?: "asc" | "desc"
  offset?: number
  /** BEFORE_QUOTATION: ongoing Opportunities before the first quote stage (owner, 2026-11-02). */
  view?: "BEFORE_QUOTATION"
  /** Closing in "2027-Q2", or "NONE" for no closing date (owner, 2026-12-20). */
  quarter?: string
  forecast?: ForecastKey
  cursor?: string
  limit?: number
}

/** The numbers around the list, for the same filters. */
export function getOpportunitySummary(accessToken: string, query: ListOpportunitiesQuery = {}): Promise<OpportunityListSummary> {
  return apiFetch<OpportunityListSummary>(`/api/sales/opportunities/summary${listQuery(query)}`, { accessToken })
}

export function getOpportunityOverview(accessToken: string, id: string): Promise<OpportunityOverview> {
  return apiFetch<OpportunityOverview>(`/api/sales/opportunities/${id}/overview`, { accessToken })
}

function listQuery(query: ListOpportunitiesQuery): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ""
}

export function listOpportunities(
  accessToken: string,
  query: ListOpportunitiesQuery = {}
): Promise<OpportunityPage> {
  return apiFetch<OpportunityPage>(`/api/sales/opportunities${listQuery(query)}`, { accessToken })
}

export function listOpportunityOwners(
  accessToken: string
): Promise<{ id: string; fullName: string }[]> {
  return apiFetch<{ id: string; fullName: string }[]>("/api/sales/opportunities/owners", { accessToken })
}

/** The counters above the Before Quotation grid. */
export function getBeforeQuotationSummary(
  accessToken: string,
  query: { ownerEmployeeId?: string; mine?: boolean } = {}
): Promise<BeforeQuotationSummary> {
  const search = new URLSearchParams()
  if (query.ownerEmployeeId) search.set("ownerEmployeeId", query.ownerEmployeeId)
  if (query.mine) search.set("mine", "true")
  const qs = search.toString()
  return apiFetch<BeforeQuotationSummary>(`/api/sales/opportunities/before-quotation/summary${qs ? `?${qs}` : ""}`, { accessToken })
}

export function getOpportunity(accessToken: string, id: string): Promise<OpportunityDetail> {
  return apiFetch<OpportunityDetail>(`/api/sales/opportunities/${id}`, { accessToken })
}

export function createOpportunity(
  accessToken: string,
  body: CreateOpportunityBody
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>("/api/sales/opportunities", {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function updateOpportunity(
  accessToken: string,
  id: string,
  body: UpdateOpportunityBody
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

/**
 * Moving into a quote stage may carry the quote, or a reason to move without
 * one (owner, 2026-10-13). `quoteAskFor` in `stages.ts` says which.
 */
export function changeOpportunityStage(
  accessToken: string,
  id: string,
  body: {
    stage?: OpportunityStage
    /** Where the customer is in buying. Moves with or without `stage` (spec 2026-11-05). */
    /** `null` clears it back to Not set. */
    salesStage?: SalesStage | null
    /** The day each one really happened, YYYY-MM-DD. Missing means today (owner, 2026-12-20). */
    stageOn?: string
    salesStageOn?: string
    quote?: QuoteBody
    skipQuoteReason?: string
  }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/stage`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function changeOpportunityStatus(
  accessToken: string,
  id: string,
  // Ongoing is not here: Won, Lost and Cancelled are final (spec §1.4).
  body: { saleType?: SaleType; status: Exclude<OpportunityStatus, "ONGOING">; statusReason?: string; closedOn?: string }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/status`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

/** A Sales Admin corrects the day a closed Opportunity really closed. */
export function changeClosedDate(
  accessToken: string,
  id: string,
  body: { closedOn: string; reason: string }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/closed-date`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

// ── stage dates (owner, 2026-12-20) ──

export function getStageDates(accessToken: string, id: string): Promise<StageDates> {
  return apiFetch<StageDates>(`/api/sales/opportunities/${id}/stage-dates`, { accessToken })
}

export type AddMissedStageBody = { reachedOn: string; quote?: QuoteBody; skipQuoteReason?: string } & (
  | { kind: "TECHNICAL"; stage: OpportunityStage }
  | { kind: "SALES"; stage: SalesStage }
)

export function addMissedStage(accessToken: string, id: string, body: AddMissedStageBody): Promise<StageDates> {
  return apiFetch<StageDates>(`/api/sales/opportunities/${id}/stage-dates`, {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

/** Another stage, another day, or both. A first quote stage also needs its quote. */
export type EditStageBody = { stage?: OpportunityStage | SalesStage; reachedOn?: string; quote?: QuoteBody; skipQuoteReason?: string }

export function editStage(accessToken: string, id: string, entryId: string, body: EditStageBody): Promise<StageDates> {
  return apiFetch<StageDates>(`/api/sales/opportunities/${id}/stage-dates/${entryId}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function deleteStage(accessToken: string, id: string, entryId: string): Promise<StageDates> {
  return apiFetch<StageDates>(`/api/sales/opportunities/${id}/stage-dates/${entryId}`, { method: "DELETE", accessToken })
}

export function changeOpportunityNextStep(
  accessToken: string,
  id: string,
  body: ChangeNextStepBody
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/next-step`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

/** "Needed for", from the Opportunity page or the Funnel. */
export function changeNeed(
  accessToken: string,
  id: string,
  body: (NeedBody | { clear: true }) & { funnelMeetingId?: string }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/need`, { method: "PATCH", accessToken, body: JSON.stringify(body) })
}

export function getOpportunityTimeline(
  accessToken: string,
  id: string
): Promise<{ items: TimelineItem[] }> {
  return apiFetch<{ items: TimelineItem[] }>(`/api/sales/opportunities/${id}/timeline`, {
    accessToken,
  })
}

export function getOpportunityHistory(
  accessToken: string,
  id: string
): Promise<OpportunityHistory> {
  return apiFetch<OpportunityHistory>(`/api/sales/opportunities/${id}/history`, { accessToken })
}

export function addOpportunityLine(
  accessToken: string,
  opportunityId: string,
  body: OpportunityLineBody
): Promise<OpportunityLineSummary> {
  return apiFetch<OpportunityLineSummary>(`/api/sales/opportunities/${opportunityId}/lines`, {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function updateOpportunityLine(
  accessToken: string,
  lineId: string,
  body: UpdateOpportunityLineBody
): Promise<OpportunityLineSummary> {
  return apiFetch<OpportunityLineSummary>(`/api/sales/lines/${lineId}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

/** Refused, with the reason, when money, a delivery, real project work or a Hand-over hangs on it. */
export function deleteOpportunity(accessToken: string, id: string): Promise<void> {
  return apiFetch<void>(`/api/sales/opportunities/${id}`, { method: "DELETE", accessToken })
}

export function deleteOpportunityLine(accessToken: string, lineId: string): Promise<void> {
  return apiFetch<void>(`/api/sales/lines/${lineId}`, { method: "DELETE", accessToken })
}

export function reorderOpportunityLines(
  accessToken: string,
  opportunityId: string,
  lineIds: string[]
): Promise<OpportunityLineSummary[]> {
  return apiFetch<OpportunityLineSummary[]>(
    `/api/sales/opportunities/${opportunityId}/lines/reorder`,
    { method: "PUT", accessToken, body: JSON.stringify({ lineIds }) }
  )
}

export function suggestOpportunityLineValues(
  accessToken: string,
  field: "product" | "brand" | "model",
  q = ""
): Promise<string[]> {
  const search = new URLSearchParams({ field })
  if (q) search.set("q", q)
  return apiFetch<string[]>(`/api/sales/suggestions/oem?${search.toString()}`, { accessToken })
}

/** The weekly report's Application column, answered on the deal (§26.9). */
export function setSoftwareNeeded(
  accessToken: string,
  id: string,
  softwareNeeded: boolean | null
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/software-needed`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify({ softwareNeeded }),
  })
}

/** Fixes a status set by mistake. Sales Admin or Super Admin only (spec §1.4). */
export function correctOpportunityStatus(
  accessToken: string,
  id: string,
  body: { saleType?: SaleType; status: OpportunityStatus; reason: string }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/correct-status`, {
    method: "POST", accessToken, body: JSON.stringify(body),
  })
}

export function listDocumentLinks(accessToken: string, opportunityId: string): Promise<DocumentLinkSummary[]> {
  return apiFetch<DocumentLinkSummary[]>(`/api/sales/opportunities/${opportunityId}/documents`, { accessToken })
}

export interface DocumentDetails { docType?: SalesDocumentType; sharing?: DocumentSharing; newVersionOf?: string }

export function addDocumentFile(
  accessToken: string, opportunityId: string, file: File, details: { name: string } & DocumentDetails
): Promise<DocumentLinkSummary> {
  const body = new FormData()
  for (const [key, value] of Object.entries(details)) if (value) body.append(key, value)
  body.append("file", file)
  return apiFetch<DocumentLinkSummary>(`/api/sales/opportunities/${opportunityId}/documents/file`, { method: "POST", accessToken, body })
}

/** An address for one file. It stops working after five minutes. */
export function openDocument(accessToken: string, id: string): Promise<{ url: string; expiresAt: string }> {
  return apiFetch<{ url: string; expiresAt: string }>(`/api/sales/documents/${id}/open`, { accessToken })
}

export function updateDocument(accessToken: string, id: string, body: { docType?: SalesDocumentType; sharing?: DocumentSharing }): Promise<DocumentLinkSummary> {
  return apiFetch<DocumentLinkSummary>(`/api/sales/documents/${id}`, { method: "PATCH", accessToken, body: JSON.stringify(body) })
}

type ModuleList = Array<{ name: string; description: string | null }>

/** All of them are added, or none. */
export function addModules(accessToken: string, opportunityId: string, modules: ModuleList): Promise<{ added: number }> {
  return apiFetch<{ added: number }>(`/api/sales/opportunities/${opportunityId}/modules`, { method: "POST", accessToken, body: JSON.stringify({ modules }) })
}
export function listModuleTemplates(accessToken: string): Promise<ModuleTemplateSummary[]> {
  return apiFetch<ModuleTemplateSummary[]>("/api/sales/module-templates", { accessToken })
}
/** With an id, changes that template. */
export function saveModuleTemplate(accessToken: string, body: { name: string; modules: ModuleList }, id?: string): Promise<ModuleTemplateSummary> {
  return apiFetch<ModuleTemplateSummary>(`/api/sales/module-templates${id ? `/${id}` : ""}`, { method: id ? "PUT" : "POST", accessToken, body: JSON.stringify(body) })
}
export function deleteModuleTemplate(accessToken: string, id: string): Promise<void> {
  return apiFetch<void>(`/api/sales/module-templates/${id}`, { method: "DELETE", accessToken })
}

export function addDocumentLink(
  accessToken: string,
  opportunityId: string,
  body: { name: string; url: string; stage?: OpportunityStage; kind?: "GENERAL" | "COSTING_BOQ"; quoteId?: string | null } & DocumentDetails
): Promise<DocumentLinkSummary> {
  return apiFetch<DocumentLinkSummary>(`/api/sales/opportunities/${opportunityId}/documents`, {
    method: "POST", accessToken, body: JSON.stringify(body),
  })
}

export function removeDocumentLink(accessToken: string, linkId: string): Promise<void> {
  return apiFetch<void>(`/api/sales/documents/${linkId}`, { method: "DELETE", accessToken })
}

/** Who may own the Software Opportunity this one is handed to (spec §2.5). */
export function listHandOverOwners(accessToken: string, id: string): Promise<Array<{ id: string; fullName: string }>> {
  return apiFetch<Array<{ id: string; fullName: string }>>(`/api/sales/opportunities/${id}/handover-owners`, { accessToken })
}

/** Hands the software part over, once, and answers with the new Opportunity. */
export function handOverToSoftware(
  accessToken: string,
  id: string,
  body: { name?: string; ownerEmployeeId: string }
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/handover`, {
    method: "POST", accessToken, body: JSON.stringify(body),
  })
}

// ── Quotes (owner, 2026-10-13). Each returns the Opportunity, whose amount follows the latest quote.

export function addQuote(accessToken: string, opportunityId: string, body: QuoteBody): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${opportunityId}/quotes`, {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function editQuote(
  accessToken: string,
  opportunityId: string,
  quoteId: string,
  body: QuoteBody
): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${opportunityId}/quotes/${quoteId}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function deleteQuote(accessToken: string, opportunityId: string, quoteId: string): Promise<OpportunitySummary> {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${opportunityId}/quotes/${quoteId}`, {
    method: "DELETE",
    accessToken,
  })
}

export function changeSaleType(accessToken: string, id: string, saleType: SaleType) {
  return apiFetch<OpportunitySummary>(`/api/sales/opportunities/${id}/sale-type`, {
    method: "PATCH", accessToken, body: JSON.stringify({ saleType }),
  })
}

export function updateDelivery(accessToken: string, lineId: string, body: {
  delivered?: boolean
  deliveredOn?: string
  warrantyEndsOn?: string | null
}) {
  return apiFetch<OpportunityLineSummary>(`/api/sales/lines/${lineId}/delivery`, {
    method: "PATCH", accessToken, body: JSON.stringify(body),
  })
}
