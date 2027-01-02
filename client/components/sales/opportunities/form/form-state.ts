import type {
  CreateOpportunityBody, NeedBody, OpportunityBrief, OpportunityDetail, SalesTrack, UpdateOpportunityBody,
} from "@/lib/api/types"

/** The server's own rule, checked here too so the answer comes before a round trip. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/
const NAME_MAX = 180
/** "Something new" in the list of the account's challenges. */
export const NEW_NEED = "new"

export type BuyWhen = "UNKNOWN" | "MONTH" | "QUARTER" | "NEXT_QUARTER" | "DAY"

/** The answers as the form holds them: a number is still text, and empty text is "not known yet". */
export type BriefFields = Omit<OpportunityBrief, "userCount" | "brandWanted" | "connectTo" | "goLiveOn"> & {
  userCount: string
  brandWanted: string
  connectTo: string
  goLiveOn: string
}

/** One product with its quantity, or one module. */
export interface ItemRow {
  key: string
  name: string
  quantity: string
  /** From a saved template. It is not shown in this form. */
  description?: string
}

export interface OpportunityFields {
  track: SalesTrack
  /** One of the account's challenges, NEW_NEED, or empty. */
  needId: string
  needText: string
  rows: ItemRow[]
  /** What was typed for the other type, kept in case it was pressed by mistake. Never sent. */
  otherRows: ItemRow[]
  brief: BriefFields
  /** Null follows the products or modules. */
  name: string | null
  contactIds: string[]
  buyWhen: BuyWhen
  buyOn: string
  quoteOn: string
  nextStep: string
  nextStepDay: string
  hasPrice: boolean
  amount: string
  ownerId: string
  meetingId: string
  oemContact: string
}

export const EMPTY_FORM: OpportunityFields = {
  track: "NETWORKING", needId: "", needText: "", rows: [], otherRows: [],
  brief: {
    replaceKind: null, mustInstall: null, brandWanted: "", workKind: null, currentTool: null,
    userCount: "", platform: null, mustConnect: null, connectTo: "", goLiveOn: "",
  },
  name: null, contactIds: [], buyWhen: "UNKNOWN", buyOn: "", quoteOn: "", nextStep: "", nextStepDay: "",
  hasPrice: false, amount: "", ownerId: "", meetingId: "", oemContact: "",
}

const day = (value: string | null) => value?.slice(0, 10) ?? ""

export function fieldsOf(deal: OpportunityDetail): OpportunityFields {
  const { brief } = deal
  return {
    track: deal.track,
    needId: deal.need ? (deal.need.challengeId ?? NEW_NEED) : "",
    needText: deal.need && !deal.need.challengeId ? deal.need.text : "",
    rows: [],
    otherRows: [],
    brief: { ...brief, userCount: brief.userCount === null ? "" : String(brief.userCount), brandWanted: brief.brandWanted ?? "", connectTo: brief.connectTo ?? "", goLiveOn: brief.goLiveOn ?? "" },
    name: deal.name,
    contactIds: deal.contacts.map((c) => c.id),
    buyWhen: deal.expectedCloseDate ? "DAY" : "UNKNOWN",
    buyOn: day(deal.expectedCloseDate),
    quoteOn: day(deal.expectedQuoteOn),
    nextStep: deal.nextStep ?? "",
    nextStepDay: day(deal.nextStepDueOn),
    hasPrice: deal.amount !== null,
    amount: deal.amount ?? "",
    ownerId: deal.ownerEmployeeId,
    meetingId: deal.fromMeeting?.id ?? "",
    oemContact: deal.oemAccountManager ?? "",
  }
}

const filled = (rows: ItemRow[]) => rows.filter((r) => r.name.trim())

export const nameOf = (f: OpportunityFields) => f.name ?? filled(f.rows).map((r) => r.name.trim()).join(", ").slice(0, NAME_MAX)

/** The last day of the month that is `ahead` months after this one. */
function monthEnd(today: string, ahead: number): string {
  const [year, month] = today.split("-").map(Number)
  return new Date(Date.UTC(year, month + ahead, 0)).toISOString().slice(0, 10)
}

/** YYYY-MM-DD, or empty when nobody knows yet. */
export function buyingDay(f: OpportunityFields, today: string): string {
  const leftInQuarter = 2 - ((Number(today.slice(5, 7)) - 1) % 3)
  switch (f.buyWhen) {
    case "UNKNOWN": return ""
    case "MONTH": return monthEnd(today, 0)
    case "QUARTER": return monthEnd(today, leftInQuarter)
    case "NEXT_QUARTER": return monthEnd(today, leftInQuarter + 3)
    case "DAY": return f.buyOn
  }
}

const cleanAmount = (f: OpportunityFields) => (f.hasPrice ? f.amount.replace(/[,\s]/g, "") : "")
const isWhole = (text: string, max: number) => /^\d+$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max

export interface Problem {
  /** The end of the field's id, so Save can move to it. */
  field: string
  text: string
}

/**
 * The first thing that stops a save. An old Opportunity may have no need or next
 * step, so an edit does not ask for them. `was` is what an edit started from: a
 * next step nobody touched is never a reason to refuse.
 */
export function problemOf(f: OpportunityFields, mode: "new" | "edit", was?: OpportunityFields): Problem | null {
  const isNew = mode === "new"
  if (isNew && !f.needId) return { field: "need", text: "Choose what the customer needs, or press Something new and write it." }
  if (f.needId === NEW_NEED && f.needText.trim().length < 3) return { field: "need-text", text: "Write what the customer needs, in a few words." }
  if (isNew && f.track === "NETWORKING" && filled(f.rows).some((r) => !isWhole(r.quantity, 1_000_000))) return { field: "rows", text: "Write a quantity of 1 or more for each product." }
  if (f.track === "SOFTWARE_DEVELOPMENT" && f.brief.userCount.trim() && !isWhole(f.brief.userCount, 1_000_000)) return { field: "user-count", text: "Write how many people as a whole number, like 25, or leave it empty." }
  if (nameOf(f).trim().length < 2) return { field: "name", text: "Give it a name, like Firewall upgrade." }
  if (f.buyWhen === "DAY" && !f.buyOn) return { field: "buy-on", text: "Pick the day they want to buy, or choose Not known yet." }
  const step = f.nextStep.trim()
  const isStepSame = !isNew && !!was && step === was.nextStep.trim() && f.nextStepDay === was.nextStepDay
  const asksStep = isNew || (step.length > 0 && !isStepSame)
  if (!isNew && !step && was?.nextStep) return { field: "next-step", text: "To take the next step off, press Done on the Opportunity page, or cancel it in Tasks." }
  if (asksStep && step.length < 2) return { field: "next-step", text: "Write what you will do next." }
  if (asksStep && !f.nextStepDay) return { field: "next-step-day", text: "Pick the day for the next step." }
  if (f.hasPrice && !MONEY.test(cleanAmount(f))) return { field: "amount", text: "Write the value in taka, like 450000, or choose Not yet." }
  return null
}

type BriefAnswers = Partial<OpportunityBrief>

/** The answers for this type only. Null is "not known yet". */
function briefOf(f: OpportunityFields): BriefAnswers {
  const b = f.brief
  const text = (value: string) => value.trim() || null
  if (f.track === "NETWORKING") return { replaceKind: b.replaceKind, mustInstall: b.mustInstall, brandWanted: text(b.brandWanted) }
  return {
    workKind: b.workKind, currentTool: b.currentTool, userCount: b.userCount.trim() ? Number(b.userCount) : null, platform: b.platform,
    mustConnect: b.mustConnect, connectTo: b.mustConnect ? text(b.connectTo) : null, goLiveOn: b.goLiveOn || null,
  }
}

const keep = (answers: BriefAnswers, test: (key: keyof OpportunityBrief, value: unknown) => boolean): BriefAnswers =>
  Object.fromEntries(Object.entries(answers).filter(([key, value]) => test(key as keyof OpportunityBrief, value)))

const needOf = (f: OpportunityFields): NeedBody => (f.needId === NEW_NEED ? { text: f.needText.trim(), asNew: true } : { challengeId: f.needId })

export function newBody(f: OpportunityFields, accountId: string, today: string): CreateOpportunityBody {
  const brief = keep(briefOf(f), (_key, value) => value !== null)
  const items = filled(f.rows).map((r) => ({ name: r.name.trim(), ...(f.track === "NETWORKING" ? { quantity: Number(r.quantity) } : {}), ...(r.description ? { description: r.description } : {}) }))
  const closeOn = buyingDay(f, today)
  const amount = cleanAmount(f)
  return {
    salesAccountId: accountId,
    name: nameOf(f).trim(),
    track: f.track,
    need: needOf(f),
    nextStep: f.nextStep.trim(),
    nextStepDueOn: f.nextStepDay,
    ...(Object.keys(brief).length > 0 ? { brief } : {}),
    ...(items.length > 0 ? { items } : {}),
    ...(f.contactIds.length > 0 ? { contactIds: f.contactIds } : {}),
    ...(closeOn ? { expectedCloseDate: closeOn } : {}),
    ...(f.quoteOn ? { expectedQuoteOn: f.quoteOn } : {}),
    ...(amount ? { amount } : {}),
    ...(f.ownerId ? { ownerEmployeeId: f.ownerId } : {}),
    ...(f.meetingId ? { meetingId: f.meetingId } : {}),
  }
}

/** Only what changed: sending the whole form would clear what nobody touched. Null when nothing did. */
export function changedBody(deal: OpportunityDetail, f: OpportunityFields, today: string): UpdateOpportunityBody | null {
  const was = fieldsOf(deal)
  const body: UpdateOpportunityBody = {}
  const name = nameOf(f).trim()
  if (name !== deal.name) body.name = name
  if (f.track !== was.track) body.track = f.track
  if (f.needId && (f.needId !== was.needId || (f.needId === NEW_NEED && f.needText.trim() !== was.needText))) body.need = needOf(f)
  const before = f.track === was.track ? briefOf(was) : {}
  const brief = keep(briefOf(f), (key, value) => value !== (before[key] ?? null))
  if (Object.keys(brief).length > 0) body.brief = brief
  if ([...f.contactIds].sort().join() !== [...was.contactIds].sort().join()) body.contactIds = f.contactIds
  const closeOn = buyingDay(f, today)
  if (closeOn !== was.buyOn) body.expectedCloseDate = closeOn || null
  if (f.quoteOn !== was.quoteOn) body.expectedQuoteOn = f.quoteOn || null
  // Both parts together: the words and the day are one job.
  if (f.nextStep.trim() && (f.nextStep.trim() !== was.nextStep || f.nextStepDay !== was.nextStepDay)) {
    body.nextStep = f.nextStep.trim()
    body.nextStepDueOn = f.nextStepDay
  }
  // Once there is a quote, the value is the latest quote (owner, 2026-10-13).
  const amount = cleanAmount(f) || null
  const isSame = amount === null ? deal.amount === null : deal.amount !== null && Number(amount) === Number(deal.amount)
  if (!isSame && deal.quotes.length === 0) body.amount = amount
  if (f.oemContact.trim() !== was.oemContact) body.oemAccountManager = f.oemContact.trim() || null
  if (f.ownerId && f.ownerId !== was.ownerId) body.ownerEmployeeId = f.ownerId
  if (f.meetingId !== was.meetingId) body.meetingId = f.meetingId || null
  return Object.keys(body).length > 0 ? body : null
}
