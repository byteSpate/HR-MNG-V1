import { z } from "zod"

import { quarterFilterSchema } from "../funnel/funnel.summary"
import { FORECAST_KEYS } from "../sales.forecast"
import { dateOnly, money, searchText } from "../sales.primitives"
import { briefSchema } from "./brief"
import { nextTask } from "../tasks/task.validators"
import { quoteSchema, skipReasonSchema } from "./quote.validators"

// The profit on a deal, as a percentage of its value. Negative is a deal sold
// at a loss; beyond 100 either way is a typing mistake, not a margin.
const marginPercent = z
  .string()
  .regex(/^-?\d{1,3}(\.\d{1,2})?$/, "Enter the margin as a percentage with up to two decimal places, like 12.5")
  .refine((value) => Math.abs(Number(value)) <= 100, "A margin is between -100% and 100%")
const opportunityStage = z.enum([
  "ON_DECK", "DISCOVERY_QUALIFICATION", "REQUIREMENT_GATHERING", "SOLUTIONING", "BRD_SRS", "DEMO_POC",
  "BID_SUBMISSION", "PROPOSAL_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
])
const salesStage = z.enum([
  "PENDING_INITIAL_MEETING",
  "AWARENESS", "RESEARCH_AND_INTERNAL_EDUCATION", "BUDGET_AND_TIMING_DETERMINATION",
  "PROJECT_FUNDED_AND_KICKED_OFF", "SOLUTION_SHARED_COMPETITIVE_POSITION", "SOLUTION_FRONT_RUNNER",
  "RECOMMENDATION_TO_FUND", "DECISION_TO_FUND", "PURCHASE_ORDER_RECEIVED",
  "NEED_UNDERSTOOD", "CUSTOMER_IS_COMPARING_OPTIONS", "BUDGET_AND_TIMING_KNOWN",
  "PROJECT_FUNDED_AND_SCOPE_AGREED", "WE_ARE_ONE_OF_THE_OPTIONS", "WE_ARE_THE_FAVOURITE",
  "RECOMMENDATION_TO_BUY", "DECISION_TO_BUY", "WORK_ORDER_RECEIVED",
])
const salesTrack = z.enum(["NETWORKING", "SOFTWARE_DEVELOPMENT"])
const opportunityStatus = z.enum(["ONGOING", "WON", "LOST", "CANCELLED"])

/** The next step is a task, so its words have a task title's limit. */
const stepWords = z.string().trim().max(180, "Keep the next step under 180 letters. Put more in the task's details.")
const needText = z.string().trim().min(3, "Write what the customer needs.").max(500, "Keep this under 500 letters.")
/** Choose one of the account's challenges, or write the need. */
export const needSchema = z.union([
  z.object({ challengeId: z.string().uuid() }),
  z.object({ text: needText, asNew: z.boolean().optional() }),
], "Write what the customer needs, or choose one of their challenges.")
export const changeNeedSchema = z.union([needSchema, z.object({ clear: z.literal(true) })], "Write what the customer needs, or choose one of their challenges.")
  .and(z.object({ funnelMeetingId: z.string().uuid().optional() }))
export type ChangeNeedBody = z.infer<typeof changeNeedSchema>
const contactIds = z.array(z.string().uuid()).max(50)

export const createOpportunitySchema = z.object({
  salesAccountId: z.string().uuid(),
  name: z.string().trim().min(2, "An Opportunity needs a name").max(180),
  track: salesTrack,
  amount: money.optional(),
  expectedCloseDate: dateOnly.optional(),
  oemAccountManager: z.string().trim().max(160).optional(),
  ownerEmployeeId: z.string().uuid().optional(),
  addAssignment: z.boolean().optional(),
  need: needSchema,
  nextStep: stepWords.min(2, "Write what the next step is."),
  nextStepDueOn: dateOnly,
  brief: briefSchema.optional(),
  contactIds: contactIds.optional(),
  expectedQuoteOn: dateOnly.optional(),
  /** Products with a quantity, or the names of modules. */
  items: z.array(z.object({
    name: z.string().trim().min(1, "Write the name, or take the empty line away.").max(180, "Keep a name under 180 letters."),
    quantity: z.number().int("Write a whole number.").positive("Write 1 or more.").optional(),
    description: z.string().trim().max(1000, "Keep the description under 1000 characters.").optional(),
  })).max(100, "Add up to 100 at one time.").optional(),
  /** The meeting it came out of, when made from that meeting's minutes (revision §25.6). */
  meetingId: z.string().uuid().optional(),
})
export type CreateOpportunityBody = z.infer<typeof createOpportunitySchema>

export const OPPORTUNITY_SORTS = ["name", "owner", "stage", "nextStep", "value", "close"] as const
export type OpportunitySort = (typeof OPPORTUNITY_SORTS)[number]

export const listOpportunitySchema = z.object({
  /** CLOSED_OTHER is Lost and Cancelled together, one tab on the list (owner, 2026-12-31). */
  status: z.enum([...opportunityStatus.options, "CLOSED_OTHER"]).optional(),
  stage: opportunityStage.optional(),
  track: salesTrack.optional(),
  salesAccountId: z.string().uuid().optional(),
  ownerEmployeeId: z.string().uuid().optional(),
  mine: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  closing: z.coerce.number().int().min(1).max(365).optional(),
  quiet: z.coerce.number().int().min(1).max(365).optional(),
  stuck: z.coerce.number().int().min(1).max(365).optional(),
  /** The next step's day has passed. */
  late: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  /** The expected close date has passed and the Opportunity is still open. */
  closePassed: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  /** BEFORE_QUOTATION: ongoing Opportunities before the first quote stage (owner, 2026-11-02). */
  view: z.enum(["BEFORE_QUOTATION"]).optional(),
  /** Closing in this quarter, like 2027-Q2, or NONE for no closing date (owner, 2026-12-20). */
  quarter: quarterFilterSchema.optional(),
  /** One forecast group. Ongoing Opportunities only. */
  forecast: z.enum(FORECAST_KEYS).optional(),
  /** Number, name, account or owner. */
  q: searchText,
  cursor: z.string().uuid().optional(),
  sort: z.enum(OPPORTUNITY_SORTS).optional(),
  dir: z.enum(["asc", "desc"]).optional(),
  /** How many rows to pass over. Used with `sort`, where a cursor on an empty value is not safe. */
  offset: z.coerce.number().int().min(0).max(100_000).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
})
export type ListOpportunityQuery = z.infer<typeof listOpportunitySchema>

/** The counters above the Before Quotation grid. */
export const beforeQuotationSummarySchema = z.object({
  ownerEmployeeId: z.string().uuid().optional(),
  mine: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
})
export type BeforeQuotationSummaryQuery = z.infer<typeof beforeQuotationSummarySchema>

export const updateOpportunitySchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  track: salesTrack.optional(),
  amount: money.nullable().optional(),
  expectedCloseDate: dateOnly.nullable().optional(),
  /** The day the quote is planned to go out. A reminder only (owner, 2026-11-02). */
  expectedQuoteOn: dateOnly.nullable().optional(),
  oemAccountManager: z.string().trim().max(160).nullable().optional(),
  ownerEmployeeId: z.string().uuid().optional(),
  addAssignment: z.boolean().optional(),
  need: needSchema.optional(),
  nextStep: stepWords.optional(),
  nextStepDueOn: dateOnly.optional(),
  brief: briefSchema.optional(),
  contactIds: contactIds.optional(),
  /** The meeting it came from. */
  meetingId: z.string().uuid().nullable().optional(),
}).refine((body) => Object.keys(body).some((key) => key !== "addAssignment"), { message: "Nothing was changed" })
export type UpdateOpportunityBody = z.infer<typeof updateOpportunitySchema>

/**
 * A stage change. Moving into a quote stage for the first time also carries
 * Quote 1, or a reason to move without one (owner, 2026-10-13). A revision
 * stage may carry a new quote.
 */
export const changeOpportunityStageSchema = z
  .object({
    stage: opportunityStage.optional(),
    /** Where the customer is in buying (spec 2026-11-05). Moves with or without `stage`. */
    /** `null` clears it back to Not set. Missing leaves it as it is. */
    salesStage: salesStage.nullable().optional(),
    /** The day each one really happened (owner, 2026-12-20). Missing means today. */
    stageOn: dateOnly.optional(),
    salesStageOn: dateOnly.optional(),
    quote: quoteSchema.optional(),
    skipQuoteReason: skipReasonSchema.optional(),
  })
  .refine((b) => b.stage !== undefined || b.salesStage !== undefined, "Pick a Technical Stage or a sales stage to move to.")
  .refine((b) => !(b.quote && b.skipQuoteReason), "Add a quote or move without one, not both.")

/** A stage that happened and was never saved (owner, 2026-12-20). */
const missed = { reachedOn: dateOnly, quote: quoteSchema.optional(), skipQuoteReason: skipReasonSchema.optional() }
export const addMissedStageSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("TECHNICAL"), stage: opportunityStage, ...missed }),
    z.object({ kind: z.literal("SALES"), stage: salesStage, ...missed }),
  ])
  .refine((b) => !(b.quote && b.skipQuoteReason), "Add a quote or move without one, not both.")
export type AddMissedStageBody = z.infer<typeof addMissedStageSchema>
/** Another stage, another day, or both. The service checks the stage fits the list it is in. */
export const editStageSchema = z
  .object({
    stage: z.union([opportunityStage, salesStage]).optional(),
    reachedOn: dateOnly.optional(),
    quote: quoteSchema.optional(),
    skipQuoteReason: skipReasonSchema.optional(),
  })
  .refine((b) => b.stage !== undefined || b.reachedOn !== undefined, "Change the stage or the date.")
  .refine((b) => !(b.quote && b.skipQuoteReason), "Add a quote or move without one, not both.")
export type EditStageBody = z.infer<typeof editStageSchema>

/** Handing the software part to the Software team (spec §2.5). */
export const handOverSchema = z.object({
  name: z.string().trim().min(2, "An Opportunity needs a name").max(180).optional(),
  ownerEmployeeId: z.string().uuid(),
})
export type HandOverBody = z.infer<typeof handOverSchema>
const saleType = z.enum(["PRODUCT", "PROJECT"])
export const changeSaleTypeSchema = z.object({ saleType })

export const changeOpportunityStatusSchema = z.object({
  saleType: saleType.optional(),
  // Ongoing is not here: Won, Lost and Cancelled are final (spec 2026-09-28
  // §1.4). A mistake is corrected by a Sales Admin on /correct-status.
  status: z.enum(["WON", "LOST", "CANCELLED"]),
  statusReason: z.string().trim().max(500).optional(),
  /** The day it really happened (owner, 2026-12-20). Missing means today. */
  closedOn: dateOnly.optional(),
})
export const correctOpportunityStatusSchema = z.object({
  saleType: saleType.optional(),
  status: opportunityStatus,
  reason: z.string().trim().min(2, "Say why the status is being corrected").max(500),
  /** The day it really closed. Missing keeps the day it has, or today if it has none. */
  closedOn: dateOnly.optional(),
})
export const changeClosedDateSchema = z.object({
  closedOn: dateOnly,
  reason: z.string().trim().min(2, "Say why the date is being changed").max(500),
})
export type ChangeClosedDateBody = z.infer<typeof changeClosedDateSchema>
export type CorrectOpportunityStatusBody = z.infer<typeof correctOpportunityStatusSchema>
export const changeOpportunityNextStepSchema = z.object({
  nextStep: stepWords.nullable().optional(),
  nextStepDueOn: dateOnly.nullable().optional(),
  mode: z.enum(["EDIT", "REPLACE"]).optional(),
  /** Finish it. `next` plans the one after it. */
  done: z.literal(true).optional(),
  doneOn: dateOnly.optional(),
  outcome: z.string().trim().max(2000).optional(),
  next: nextTask.optional(),
  /** Set when it is changed during a Saturday meeting, so History says so. */
  funnelMeetingId: z.string().uuid().optional(),
}).refine((body) => body.done || body.nextStep !== undefined || body.nextStepDueOn !== undefined, { message: "Nothing was changed" })

export const createOpportunityLineSchema = z.object({
  product: z.string().trim().min(1, "A line needs a product").max(180),
  oemBrand: z.string().trim().max(120).optional(),
  model: z.string().trim().max(120).optional(),
  // The maker's part number. Networking only; see assertModuleShape.
  partNo: z.string().trim().max(80).optional(),
  quantity: z.number().int().positive().optional(),
  unitValue: money.optional(),
  lineValue: money.optional(),
  marginPercent: marginPercent.optional(),
  description: z.string().trim().max(1000, "Keep the description under 1000 characters.").optional(),
  // Who we will buy this product from (spec: Sales Hub changes). Optional
  // while the deal is open; required on every line before the deal is Won.
  supplierId: z.string().uuid().nullable().optional(),
})
export const updateOpportunityLineSchema = createOpportunityLineSchema.partial()
  // Every optional field is nullable on edit though not on create, and the
  // two states are different answers: absent leaves the value alone, null
  // clears it. Without that difference a value typed by mistake can never be
  // taken back off, and storing "" or 0 instead would claim a real, empty
  // value rather than no value at all. The client already sends null for
  // every one of these when a field is cleared (see UpdateOpportunityLineBody
  // in client/lib/api/types.ts); leaving one out here just makes clearing
  // that one field fail with a raw "expected string, received null".
  .extend({
    oemBrand: z.string().trim().max(120).nullable().optional(),
    model: z.string().trim().max(120).nullable().optional(),
    partNo: z.string().trim().max(80).nullable().optional(),
    quantity: z.number().int().positive().nullable().optional(),
    unitValue: money.nullable().optional(),
    lineValue: money.nullable().optional(),
    marginPercent: marginPercent.nullable().optional(),
    description: z.string().trim().max(1000, "Keep the description under 1000 characters.").nullable().optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { message: "Nothing was changed" })
export const reorderOpportunityLinesSchema = z.object({
  lineIds: z.array(z.string().uuid()).min(1).refine((ids) => new Set(ids).size === ids.length, { message: "Line ids must be unique" }),
})
export const opportunitySuggestionSchema = z.object({
  field: z.enum(["product", "brand", "model"]), q: z.string().trim().max(120).default(""),
})

export type ChangeOpportunityStageBody = z.infer<typeof changeOpportunityStageSchema>
export type ChangeOpportunityStatusBody = z.infer<typeof changeOpportunityStatusSchema>
export type ChangeOpportunityNextStepBody = z.infer<typeof changeOpportunityNextStepSchema>
export type CreateOpportunityLineBody = z.infer<typeof createOpportunityLineSchema>
export type UpdateOpportunityLineBody = z.infer<typeof updateOpportunityLineSchema>
export type ReorderOpportunityLinesBody = z.infer<typeof reorderOpportunityLinesSchema>
export type OpportunitySuggestionQuery = z.infer<typeof opportunitySuggestionSchema>

/**
 * The weekly report's Application column, answered on the deal (§26.9).
 * Null clears it: "nobody has asked yet" is not "no software needed".
 */
export const setSoftwareNeededSchema = z.object({
  softwareNeeded: z.boolean().nullable(),
})
export type SetSoftwareNeededBody = z.infer<typeof setSoftwareNeededSchema>

const docType = z.enum(["PROPOSAL", "SRS", "DESIGN", "CONTRACT", "MEETING_NOTES", "TEST_REPORT", "USER_GUIDE", "OTHER"], "Choose a document type.")
const sharing = z.enum(["INTERNAL", "CLIENT"], "Choose who the document is for.")

/** The fields sent beside a file. */
export const addDocumentFileSchema = z.object({
  name: z.string().trim().min(1, "Give the document a name, like SRS").max(120, "Keep the name under 120 letters."),
  docType: docType.optional(),
  sharing: sharing.optional(),
  newVersionOf: z.string().uuid().optional(),
})
export type AddDocumentFileBody = z.infer<typeof addDocumentFileSchema>

export const updateDocumentSchema = z.object({ docType: docType.optional(), sharing: sharing.optional() })
  .refine((b) => Object.keys(b).length > 0, { message: "Nothing was changed" })
export type UpdateDocumentBody = z.infer<typeof updateDocumentSchema>

const moduleItem = z.object({
  name: z.string().trim().min(1, "Every module needs a name.").max(180, "Keep a module name under 180 letters."),
  description: z.string().trim().max(1000, "Keep the description under 1000 characters.").nullable().optional(),
})
export const MAX_MODULES_AT_ONCE = 100
const moduleItems = z.array(moduleItem).min(1, "Add at least one module.").max(MAX_MODULES_AT_ONCE, `Use up to ${MAX_MODULES_AT_ONCE} modules at one time.`)
export const addModulesSchema = z.object({ modules: moduleItems })
export type AddModulesBody = z.infer<typeof addModulesSchema>
export const moduleTemplateSchema = z.object({
  name: z.string().trim().min(2, "Give the template a name.").max(120, "Keep the name under 120 letters."),
  modules: moduleItems,
})
export type ModuleTemplateBody = z.infer<typeof moduleTemplateSchema>

/** A web address for a file kept outside the app (spec 2026-09-28 §1.5). */
export const addDocumentLinkSchema = z.object({
  name: z.string().trim().min(1, "Give the link a name, like SRS v1").max(120),
  url: z.string().trim().max(2000).url("Paste the full web address")
    .refine((v) => v.startsWith("https://"), "The web address must start with https://"),
  stage: opportunityStage.optional(),
  /** COSTING_BOQ links sit in the "Costing and BOQ link" box (owner, 2026-10-18). */
  kind: z.enum(["GENERAL", "COSTING_BOQ"]).default("GENERAL"),
  /** The quote a costing or BOQ belongs to. */
  quoteId: z.string().uuid().nullable().optional(),
  docType: docType.optional(),
  sharing: sharing.optional(),
  /** Any version of the document this one follows. The old one is kept. */
  newVersionOf: z.string().uuid().optional(),
})
// The input type: `kind` may be left out, and the service reads it as GENERAL.
export type AddDocumentLinkBody = z.input<typeof addDocumentLinkSchema>
