import { projectForWin } from "../projects/project.make"
import { saleTypeFor } from "./sale-type"
import { env } from "../../../config/env"
import prisma from "../../../config/prisma"
import { containsText } from "../sales.primitives"
import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { emitEvent } from "../../event/event.emit"
import { officeDateOf } from "../../attendance/attendance.time"
import { dec, toMoneyString, ZERO } from "../../payroll/payroll.money"
import {
  accountScopeFor,
  canManageAccount,
  commentKindScopeFor,
  employeeIdFor,
  OPPORTUNITY_NOT_VISIBLE,
  requireAccountAccess,
} from "../sales.access"
import { employmentAllowsSales } from "../sales.eligibility"
import { nextOpportunitySerial } from "../sales.serial"
import { deliveryNames, presentOpportunity } from "./opportunity.present"
import { MEETING_MODE_LABEL, MEETING_STATUS_LABEL } from "../meetings/meeting.present"
import { presentChanges, resolveNames } from "../accounts/history.present"
import {
  BEFORE_QUOTE_STAGES, firstStageFor, lastSalesStageFor, quoteAskFor, salesStageFitsTrack,
  STAGE_LABEL, stageFitsTrack, WRONG_TRACK_SALES_STAGE, WRONG_TRACK_STAGE,
} from "../sales.stages"
import { QUIET_DAYS, QUOTE_DUE_DAYS, STUCK_DAYS } from "../sales.thresholds"
import { closingWhere } from "../funnel/funnel.summary"
import { forecastTotals, withForecast, type ForecastTotals } from "../sales.forecast"
import { canDo } from "../sales.permissions"
import { closedAtFor, recordWonStage } from "./closed-date"
import { funnelMeetingNote } from "../funnel/funnel.note"
import { finishNextStepIn, moveNextStepIn, setNextStepIn } from "./next-step"
import { presentBrief, saveBriefIn } from "./brief"
import { setNeedIn } from "./need"
import { CONTACTS_INCLUDE, setContactsIn } from "./opportunity.contacts"
import { saveOpening } from "./opportunity.opening"
import { createQuoteIn, lockOpportunity } from "./quote.write"
import { clearCurrent, momentOf, recordStage, stageDay } from "./stage.entries"
import { ensureCustomerForAccount } from "../../customer/customer.link"
import type {
  BeforeQuotationSummaryQuery, ChangeNeedBody, ChangeOpportunityNextStepBody, ChangeOpportunityStageBody, ChangeOpportunityStatusBody,
  CreateOpportunityBody, ListOpportunityQuery, OpportunitySort, UpdateOpportunityBody,
} from "./opportunity.validators"
import type { BeforeQuotationSummary, OpportunityHistory, OpportunityHistoryEntry, OpportunityListSummary, TimelineItem } from "../sales.types"

const MS_PER_DAY = 86_400_000
const HISTORY_LIMIT = 100

/** How a status reads in a sentence. Shared with the correction route. */
export const STATUS_WORD: Record<string, string> = {
  ONGOING: "Ongoing", WON: "Won", LOST: "Lost", CANCELLED: "Cancelled",
}

/** The track chooses the stage list and the line fields, so it needs a bare Opportunity. */
export const TRACK_CLOSED = "This Opportunity is closed, so its track cannot change."
export const TRACK_HANDED_OVER = "This Opportunity is linked by a Hand-over, so its track cannot change."
export const TRACK_IN_FUNNEL = "This Opportunity is already in the funnel, so its track cannot change."
export const QUOTE_REQUIRED = "Add the quote amount and date to move to this stage. Or click Move without a quote."
export const SKIP_OFF = "A Sales Admin has turned off moving without a quote. Add the quote to move to this stage."
export const AMOUNT_FROM_QUOTES = "This Opportunity has quotes. To change the amount, add a new quote."
export const ITEMS_OFF = "A Sales Admin has turned off adding products. Save without them, or ask a Sales Admin."
export const TRACK_LOCKED = "Remove the products first. The track can only change while the Opportunity has no products or modules."

/** The supplier-before-Won rule is for bought goods; a Software Opportunity buys nothing. */
export const supplierRuleApplies = (track: string) => track === "NETWORKING"

export const INCLUDE = {
  owner: { select: { id: true, fullName: true } },
  // Assignments come along so the payload can answer "may this viewer change
  // it". The directory is shared, so seeing a deal and being able to work it
  // are different questions, and only the server can answer the second.
  salesAccount: {
    select: {
      id: true,
      name: true,
      ownerEmployeeId: true,
      assignments: { select: { employeeId: true } },
    },
  },
  lines: { orderBy: { order: "asc" as const }, include: { supplier: { select: { id: true, name: true } } } },
  // Every quote, newest first (owner, 2026-10-13). The first is the latest.
  quotes: { orderBy: [{ quotedOn: "desc" }, { createdAt: "desc" }] as Prisma.OpportunityQuoteOrderByWithRelationInput[] },
  // The delivery work started from this Won Opportunity (ADR 0005), at most one.
  project: { select: { id: true, serial: true, name: true, status: true } },
  // The Hand-over link, so a page can show "handed over from" and "handed to"
  // without a second read (spec §2.5).
  handedOverFrom: { select: { id: true, serial: true, name: true } },
  handedOverTo: { select: { id: true, serial: true, name: true } },
  nextStepTask: { select: { id: true, status: true, deletedAt: true, assignedTo: { select: { fullName: true } } } },
} as const

/** Whether `actor` may write to this deal, decided from its parent account. */
export function canManageDeal(
  row: { salesAccount: { ownerEmployeeId: string; assignments: { employeeId: string }[] } },
  actor: AccessTokenPayload,
  employeeId: string | null
): boolean {
  return canManageAccount(
    actor,
    employeeId,
    row.salesAccount.ownerEmployeeId,
    row.salesAccount.assignments.map((a) => a.employeeId)
  )
}

const asClient = (tx: Prisma.TransactionClient) => tx as unknown as typeof prisma
const day = (value: string | null | undefined) => value ? new Date(`${value}T00:00:00.000Z`) : null

async function ownerFor(
  tx: Prisma.TransactionClient,
  account: { id: string; ownerEmployeeId: string },
  ownerEmployeeId: string | undefined,
  addAssignment: boolean | undefined,
  actor: AccessTokenPayload
) {
  const ownerId = ownerEmployeeId ?? account.ownerEmployeeId
  const owner = await tx.employee.findUnique({
    where: { id: ownerId },
    select: {
      id: true,
      fullName: true,
      employmentStatus: true,
      lastWorkingDay: true,
      user: { select: { salesRole: true, isActive: true } },
    },
  })
  if (!owner) throw new AppError(400, "That Opportunity owner is not an employee")
  // Relationship access and actual Hub eligibility are separate facts. An
  // owner or existing collaborator remains named on the account after access
  // is revoked, so validate eligibility before accepting either shortcut.
  if (!owner.user?.salesRole) {
    throw new AppError(
      400,
      `${owner.fullName} does not have Techno Sales Hub access yet. Grant it from their employee record first.`
    )
  }
  if (!employmentAllowsSales(owner.employmentStatus, owner.lastWorkingDay)) {
    throw new AppError(
      400,
      `${owner.fullName} has left the company and cannot be added as a collaborator.`
    )
  }
  if (!owner.user.isActive) {
    throw new AppError(
      400,
      `${owner.fullName}'s login has been deactivated, so they cannot open the hub.`
    )
  }

  if (owner.id === account.ownerEmployeeId) return owner

  const assignment = await tx.salesAccountAssignment.findUnique({
    where: { salesAccountId_employeeId: { salesAccountId: account.id, employeeId: owner.id } },
    select: { id: true },
  })
  if (assignment) return owner
  if (!addAssignment) {
    throw new AppError(
      409,
      `${owner.fullName} does not have access to this Sales Account. Send addAssignment: true to add them as a collaborator in the same action.`
    )
  }

  await tx.salesAccountAssignment.create({
    data: { salesAccountId: account.id, employeeId: owner.id, assignedBy: actor.sub },
  })
  await writeAudit(tx, {
    entity: "SALES_ACCOUNT_ASSIGNMENT", entityId: account.id, action: "ASSIGN",
    changedBy: actor.sub, after: { employeeId: owner.id },
  })
  return owner
}

export async function createOpportunity(body: CreateOpportunityBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const access = await requireAccountAccess(body.salesAccountId, actor, asClient(tx))
    const account = { id: access.accountId, ownerEmployeeId: access.ownerEmployeeId }
    // A deal made from a meeting's minutes (revision §25.6) names that meeting
    // as its origin. Checked before the serial is issued, so a refusal wastes none.
    if (body.meetingId) {
      const origin = await tx.salesMeeting.findFirst({
        where: { id: body.meetingId, salesAccountId: account.id },
        select: { id: true },
      })
      if (!origin) throw new AppError(400, "That meeting is not on this account")
    }
    if (body.items?.length && !(await canDo(actor, "opportunity.edit_products"))) throw new AppError(403, ITEMS_OFF)
    const owner = await ownerFor(tx, account, body.ownerEmployeeId, body.addAssignment, actor)
    const serial = await nextOpportunitySerial(tx)
    const now = new Date()
    const created = await tx.opportunity.create({
      data: {
        serial, salesAccountId: account.id, name: body.name, track: body.track,
        amount: body.amount === undefined ? null : dec(body.amount),
        expectedCloseDate: day(body.expectedCloseDate), expectedQuoteOn: day(body.expectedQuoteOn),
        oemAccountManager: body.oemAccountManager ?? null,
        ownerEmployeeId: owner.id, firstOwnerEmployeeId: owner.id, stage: firstStageFor(body.track), status: "ONGOING",
        stageChangedAt: now, lastActivityAt: now, createdBy: actor.sub,
        ...(body.meetingId ? { meetingId: body.meetingId } : {}),
      },
      include: INCLUDE,
    })
    await recordStage(tx, {
      opportunityId: created.id, kind: "TECHNICAL", stage: created.stage, day: officeDateOf(now), createdBy: actor.sub,
    })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: created.id, action: "CREATE", changedBy: actor.sub,
      after: {
        serial, salesAccountId: account.id, name: body.name, ownerEmployeeId: owner.id,
        ...(body.meetingId ? { meetingId: body.meetingId } : {}),
      },
    })
    await emitEvent(tx, {
      type: "sales.opportunity.created", entity: "OPPORTUNITY", entityId: created.id,
      actorUserId: actor.sub, subjectEmployeeId: owner.id, managerEmployeeId: null,
      title: `${serial} · ${body.name} created`, meta: `Owner: ${owner.fullName}`,
      href: `/opportunities/${created.id}`,
    })
    await saveOpening(tx, created, body, actor)
    return presentOpportunity(await tx.opportunity.findFirst({ where: { id: created.id }, include: INCLUDE }))
  })
}

/**
 * The list's filters but the forecast, as a `where`. The list and the forecast
 * totals both start from it, so the two cannot disagree.
 */
function opportunityView(query: ListOpportunityQuery, actor: AccessTokenPayload, employeeId: string | null): Prisma.OpportunityWhereInput {
  const now = new Date()
  const today = officeDateOf(now)
  // In AND, so neither can replace the Before Quotation OR or the closing range.
  const and: Prisma.OpportunityWhereInput[] = [
    ...(query.quarter ? [closingWhere(query.quarter)] : []),
    ...(query.late ? [{ nextStepDueOn: { lt: today } }] : []),
    ...(query.closePassed ? [{ expectedCloseDate: { lt: today } }] : []),
    ...(query.q
      ? [{
          OR: [
            { serial: containsText(query.q) },
            { name: containsText(query.q) },
            { salesAccount: { name: containsText(query.q) } },
            { owner: { fullName: containsText(query.q) } },
          ],
        }]
      : []),
  ]
  return {
    salesAccount: accountScopeFor(actor, employeeId),
    ...(query.status ? { status: query.status === "CLOSED_OTHER" ? { in: ["LOST", "CANCELLED"] } : query.status } : {}),
    ...(query.stage ? { stage: query.stage } : {}),
    ...(query.track ? { track: query.track } : {}),
    ...(query.salesAccountId ? { salesAccountId: query.salesAccountId } : {}),
    ...(query.ownerEmployeeId ? { ownerEmployeeId: query.ownerEmployeeId } : {}),
    ...(query.mine ? { ownerEmployeeId: employeeId ?? "__none__" } : {}),
    ...(query.closing ? { expectedCloseDate: { gte: today, lte: new Date(today.getTime() + query.closing * MS_PER_DAY) } } : {}),
    ...(query.quiet ? { lastActivityAt: { lt: new Date(now.getTime() - query.quiet * MS_PER_DAY) } } : {}),
    ...(query.stuck ? { stageChangedAt: { lt: new Date(now.getTime() - query.stuck * MS_PER_DAY) } } : {}),
    ...(query.closing || query.quiet || query.stuck || query.late || query.closePassed
      ? query.status ? {} : { status: "ONGOING" }
      : {}),
    // Last, so it wins: Before Quotation is only ever ongoing Opportunities.
    ...(query.view === "BEFORE_QUOTATION" ? { status: "ONGOING" as const, OR: beforeQuoteStages() } : {}),
    ...(and.length > 0 ? { AND: and } : {}),
  }
}

/** Every forecast group's totals over the whole list, not only the loaded page (owner, 2026-12-20). */
export async function opportunityForecast(query: ListOpportunityQuery, actor: AccessTokenPayload): Promise<ForecastTotals> {
  return forecastTotals(opportunityView(query, actor, await employeeIdFor(actor)))
}

export async function listOpportunities(query: ListOpportunityQuery, actor: AccessTokenPayload) {
  const employeeId = await employeeIdFor(actor)
  const limit = query.limit ?? 50
  const view = opportunityView(query, actor, employeeId)
  const where = query.forecast ? withForecast(view, query.forecast) : view
  const rows = await prisma.opportunity.findMany({
    where, include: INCLUDE, orderBy: opportunityOrder(query.sort, query.dir),
    take: limit + 1,
    ...(query.offset ? { skip: query.offset } : query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
  })
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const names = await deliveryNames(page.flatMap((row) => row.lines ?? []))
  return {
    items: page.map((row) => presentOpportunity(row, canManageDeal(row, actor, employeeId), names)),
    nextCursor: hasMore ? page.at(-1)!.id : null,
  }
}

/** An empty value sorts last both ways: a missing price or date is not the smallest one. */
function opportunityOrder(sort: OpportunitySort | undefined, dir: "asc" | "desc" = "asc"): Prisma.OpportunityOrderByWithRelationInput[] {
  const empty = { sort: dir, nulls: "last" } as const
  const by: Record<OpportunitySort, Prisma.OpportunityOrderByWithRelationInput> = {
    name: { name: dir }, owner: { owner: { fullName: dir } }, stage: { stage: dir },
    nextStep: { nextStepDueOn: empty }, value: { amount: empty }, close: { expectedCloseDate: empty },
  }
  return [...(sort ? [by[sort]] : []), { createdAt: "desc" }, { id: "desc" }]
}

/**
 * The numbers around the list: the status tabs, the "Needs attention" counts,
 * the forecast bar and the total line. Each part leaves out its own filter, so
 * a tab keeps its number while another one is open.
 */
export async function opportunitySummary(query: ListOpportunityQuery, actor: AccessTokenPayload): Promise<OpportunityListSummary> {
  const employeeId = await employeeIdFor(actor)
  const base: ListOpportunityQuery = { ...query, status: undefined, forecast: undefined, late: undefined, closePassed: undefined, stuck: undefined, quiet: undefined, closing: undefined }
  const view = (extra: Partial<ListOpportunityQuery>) => opportunityView({ ...base, ...extra }, actor, employeeId)
  const narrowed = (where: Prisma.OpportunityWhereInput) => (query.forecast ? withForecast(where, query.forecast) : where)
  const [statuses, late, stuck, closePassed, shown, forecast] = await Promise.all([
    prisma.opportunity.groupBy({ by: ["status"], where: view({}), _count: { _all: true, amount: true }, _sum: { amount: true } }),
    prisma.opportunity.count({ where: narrowed(view({ late: true })) }),
    prisma.opportunity.count({ where: narrowed(view({ stuck: STUCK_DAYS })) }),
    prisma.opportunity.count({ where: narrowed(view({ closePassed: true })) }),
    prisma.opportunity.aggregate({ where: narrowed(opportunityView(query, actor, employeeId)), _count: { _all: true, amount: true }, _sum: { amount: true } }),
    forecastTotals(view({ late: query.late, stuck: query.stuck, closePassed: query.closePassed, quiet: query.quiet, closing: query.closing })),
  ])
  const group = (rows: { _count: { _all: number; amount: number }; _sum: { amount: Prisma.Decimal | null } }[]) => {
    const count = rows.reduce((n, r) => n + r._count._all, 0)
    const priced = rows.reduce((n, r) => n + r._count.amount, 0)
    return { count, unpricedCount: count - priced, value: priced > 0 ? toMoneyString(rows.reduce((v, r) => (r._sum.amount ? v.plus(dec(r._sum.amount)) : v), ZERO)) : null }
  }
  const of = (...wanted: string[]) => group(statuses.filter((r) => wanted.includes(r.status)))
  return {
    ongoing: of("ONGOING"), won: of("WON"), closedOther: of("LOST", "CANCELLED"),
    attention: { late, stuck, closePassed, stuckDays: STUCK_DAYS },
    shown: group([shown]), forecast,
  }
}

/**
 * One clause per track: this track's stages before the first quote. An
 * Opportunity is in Before Quotation when it matches its own track's list.
 */
function beforeQuoteStages(): Prisma.OpportunityWhereInput[] {
  return (["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const).map((track) => ({
    track,
    stage: { in: [...BEFORE_QUOTE_STAGES[track]] },
  }))
}

/**
 * The counters above the Before Quotation grid (owner, 2026-11-02): how many
 * are there, how many have a quote due soon, have no next step, are quiet, or
 * are stuck. Same day counts as the dashboard (`sales.thresholds.ts`).
 */
export async function beforeQuotationSummary(
  query: BeforeQuotationSummaryQuery,
  actor: AccessTokenPayload
): Promise<BeforeQuotationSummary> {
  const employeeId = await employeeIdFor(actor)
  const now = new Date()
  const today = officeDateOf(now)
  const base: Prisma.OpportunityWhereInput = {
    salesAccount: accountScopeFor(actor, employeeId),
    status: "ONGOING",
    OR: beforeQuoteStages(),
    ...(query.ownerEmployeeId ? { ownerEmployeeId: query.ownerEmployeeId } : {}),
    ...(query.mine ? { ownerEmployeeId: employeeId ?? "__none__" } : {}),
  }
  const count = (extra: Prisma.OpportunityWhereInput) => prisma.opportunity.count({ where: { ...base, ...extra } })
  const [total, quoteDueSoon, noNextStep, quiet, stuck] = await Promise.all([
    count({}),
    count({ expectedQuoteOn: { gte: today, lte: new Date(today.getTime() + QUOTE_DUE_DAYS * MS_PER_DAY) } }),
    // An empty next step is saved as null, so null is "no next step".
    count({ nextStep: null }),
    count({ lastActivityAt: { lt: new Date(now.getTime() - QUIET_DAYS * MS_PER_DAY) } }),
    count({ stageChangedAt: { lt: new Date(now.getTime() - STUCK_DAYS * MS_PER_DAY) } }),
  ])
  return { total, quoteDueSoon, noNextStep, quiet, stuck }
}

export async function listOpportunityOwners(actor: AccessTokenPayload) {
  const employeeId = await employeeIdFor(actor)
  const rows = await prisma.opportunity.findMany({
    where: { salesAccount: accountScopeFor(actor, employeeId) },
    distinct: ["ownerEmployeeId"],
    select: { ownerEmployeeId: true, owner: { select: { id: true, fullName: true } } },
    orderBy: { owner: { fullName: "asc" } },
  })
  return rows.map((row) => ({ id: row.owner.id, fullName: row.owner.fullName }))
}

export async function getOpportunityHistory(
  id: string,
  actor: AccessTokenPayload
): Promise<OpportunityHistory> {
  const visible = await getOpportunity(id, actor)
  // Deleted lines are no longer in `visible.lines`, but their create/delete
  // audit carries the parent id. Discover those anchors first so edits made
  // before deletion remain part of the deal's history too.
  const lineAnchors = await prisma.auditLog.findMany({
    where: {
      entity: "OPPORTUNITY_LINE",
      OR: [
        { before: { path: ["opportunityId"], equals: id } },
        { after: { path: ["opportunityId"], equals: id } },
      ],
    },
    select: { entityId: true },
  })
  const lineIds = [...new Set([...visible.lines.map((line) => line.id), ...lineAnchors.map((row) => row.entityId)])]
  const rows = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entity: "OPPORTUNITY", entityId: id },
        ...(lineIds.length > 0
          ? [{ entity: "OPPORTUNITY_LINE" as const, entityId: { in: lineIds } }]
          : []),
      ],
    },
    orderBy: { changedAt: "desc" },
    take: HISTORY_LIMIT + 1,
  })
  const truncated = rows.length > HISTORY_LIMIT
  const page = truncated ? rows.slice(0, HISTORY_LIMIT) : rows
  const names = await resolveNames(page)
  const items: OpportunityHistoryEntry[] = page.map((row) => ({
    id: row.id,
    entity: row.entity as OpportunityHistoryEntry["entity"],
    entityId: row.entityId,
    action: row.action,
    changedAt: row.changedAt.toISOString(),
    changedByName: row.changedBy ? (names.get(row.changedBy) ?? null) : null,
    changes: presentChanges(row.before, row.after, names),
    note: row.note,
  }))
  return { items, truncated, limit: HISTORY_LIMIT }
}

export async function getOpportunity(id: string, actor: AccessTokenPayload) {
  const employeeId = await employeeIdFor(actor)
  const row = await prisma.opportunity.findFirst({
    where: { AND: [{ id }, { salesAccount: accountScopeFor(actor, employeeId) }] },
    include: {
      ...INCLUDE, brief: true, contacts: CONTACTS_INCLUDE, meeting: { select: { id: true, title: true } },
      challenges: { where: { deletedAt: null }, select: { id: true, text: true }, orderBy: { createdAt: "asc" } },
    },
  })
  if (!row) throw new AppError(404, OPPORTUNITY_NOT_VISIBLE)
  // The day money starts being recorded, so the Won box can warn about an
  // earlier Won date without a copy of it in the browser.
  return {
    ...presentOpportunity(row, canManageDeal(row, actor, employeeId), await deliveryNames(row.lines ?? [])),
    salesGoLive: env.SALES_GO_LIVE,
    brief: presentBrief(row.brief ?? null),
    contacts: (row.contacts ?? []).map(({ contact }) => contact),
    fromMeeting: row.meeting ?? null,
    /** Other challenges of the account that name this Opportunity. */
    alsoFor: (row.challenges ?? []).filter((c) => c.id !== row.needChallengeId),
  }
}

export async function loadForWrite(tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload) {
  const employeeId = await employeeIdFor(actor, asClient(tx))
  const row = await tx.opportunity.findFirst({
    where: { AND: [{ id }, { salesAccount: accountScopeFor(actor, employeeId) }] },
    include: INCLUDE,
  })
  if (!row) throw new AppError(404, OPPORTUNITY_NOT_VISIBLE)
  return row
}

async function auditFields(
  tx: Prisma.TransactionClient, id: string, actor: AccessTokenPayload,
  before: Record<string, unknown>, after: Record<string, unknown>
) {
  for (const field of Object.keys(before)) {
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { [field]: before[field] } as Prisma.InputJsonObject,
      after: { [field]: after[field] } as Prisma.InputJsonObject,
    })
  }
}

export async function updateOpportunity(id: string, body: UpdateOpportunityBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    const data: Record<string, unknown> = {}
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}
    const stage = (field: string, next: unknown, previous: unknown) => {
      if (next !== undefined && String(next) !== String(previous)) {
        data[field] = next; before[field] = previous; after[field] = next
      }
    }
    stage("name", body.name, current.name)
    // The track decides which stages and which line fields are allowed, so it
    // can only move while the Opportunity is bare: nothing to reinterpret.
    if (body.track !== undefined && body.track !== current.track) {
      if (current.status !== "ONGOING") throw new AppError(409, TRACK_CLOSED)
      if (current.handedOverFrom || current.handedOverTo) throw new AppError(409, TRACK_HANDED_OVER)
      // Once it is in the funnel its offer date stays, and the stage goes back.
      if (current.offeredOn) throw new AppError(409, TRACK_IN_FUNNEL)
      if (current.lines.length > 0) throw new AppError(409, TRACK_LOCKED)
      const first = firstStageFor(body.track)
      data.stage = first
      data.stageChangedAt = new Date()
      before.stage = current.stage
      after.stage = first
      // The two sales lists differ, so a sales stage means nothing on the new
      // track, except the first one, which both tracks share.
      const keep = current.salesStage && salesStageFitsTrack(current.salesStage, body.track) ? current.salesStage : null
      data.salesStage = keep
      if (current.salesStage && keep === null) {
        before.salesStage = current.salesStage
        after.salesStage = null
      }
    }
    stage("track", body.track, current.track)
    if (body.amount !== undefined && (await tx.opportunityQuote.count({ where: { opportunityId: id } })) > 0) {
      throw new AppError(409, AMOUNT_FROM_QUOTES)
    }
    if (body.amount !== undefined) stage("amount", body.amount === null ? null : dec(body.amount), current.amount)
    if (body.expectedCloseDate !== undefined) stage("expectedCloseDate", day(body.expectedCloseDate), current.expectedCloseDate)
    if (body.expectedQuoteOn !== undefined) stage("expectedQuoteOn", day(body.expectedQuoteOn), current.expectedQuoteOn)
    if (body.oemAccountManager !== undefined) stage("oemAccountManager", body.oemAccountManager, current.oemAccountManager)
    if (body.ownerEmployeeId && body.ownerEmployeeId !== current.ownerEmployeeId) {
      const owner = await ownerFor(tx, current.salesAccount, body.ownerEmployeeId, body.addAssignment, actor)
      stage("ownerEmployeeId", owner.id, current.ownerEmployeeId)
      await moveNextStepIn(tx, current, owner.id, actor)
    }
    if (body.meetingId !== undefined && body.meetingId !== current.meetingId) {
      if (body.meetingId && !(await tx.salesMeeting.findFirst({ where: { id: body.meetingId, salesAccountId: current.salesAccountId }, select: { id: true } }))) {
        throw new AppError(400, "That meeting is not on this account")
      }
      data.meetingId = body.meetingId
    }
    if (after.track !== undefined) await tx.opportunityBrief.deleteMany({ where: { opportunityId: id } })
    const track = body.track ?? current.track
    const isAnswered = [
      body.brief ? await saveBriefIn(tx, { id, track }, body.brief, actor.sub) : false,
      body.contactIds ? await setContactsIn(tx, current, body.contactIds, actor.sub) : false,
    ].some(Boolean)
    if (body.need) await setNeedIn(tx, current, body.need, actor)
    if (body.nextStep !== undefined || body.nextStepDueOn !== undefined) await setNextStepIn(tx, { ...current, ownerEmployeeId: body.ownerEmployeeId ?? current.ownerEmployeeId }, body, actor)
    if (Object.keys(data).length > 0 || isAnswered) data.lastActivityAt = new Date()
    const updated = Object.keys(data).length > 0
      ? await tx.opportunity.update({ where: { id }, data, include: INCLUDE })
      : await tx.opportunity.findFirst({ where: { id }, include: INCLUDE })
    if (after.track !== undefined) {
      // The old track's stages stay on the path. The new one starts again.
      await recordStage(tx, {
        opportunityId: id, kind: "TECHNICAL", stage: firstStageFor(body.track!), day: officeDateOf(new Date()), createdBy: actor.sub,
      })
      if ("salesStage" in after) await clearCurrent(tx, id, "SALES")
    }
    await auditFields(tx, id, actor, before, after)
    return presentOpportunity(updated)
  })
}

export async function changeOpportunityStage(id: string, body: ChangeOpportunityStageBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    if (current.status !== "ONGOING") {
      throw new AppError(409, "This Opportunity is closed, so you cannot move its stage.")
    }
    // A stage from the other track would be a value nothing downstream knows
    // how to read, so it is refused here rather than stored.
    if (body.stage !== undefined && !stageFitsTrack(body.stage, current.track)) {
      throw new AppError(400, WRONG_TRACK_STAGE[current.track])
    }
    if (body.salesStage && !salesStageFitsTrack(body.salesStage, current.track)) {
      throw new AppError(400, WRONG_TRACK_SALES_STAGE[current.track])
    }
    const nextStage = body.stage ?? current.stage
    // Missing keeps it, null clears it back to Not set.
    const nextSales = body.salesStage === undefined ? (current.salesStage ?? null) : body.salesStage
    const workChanged = nextStage !== current.stage
    const salesChanged = nextSales !== (current.salesStage ?? null)
    if (!workChanged && !salesChanged) return presentOpportunity(current)
    // Moving into a quote stage for the first time needs Quote 1, or a
    // reason to move without one (owner, 2026-10-13). The quote's date is the
    // Funnel date, so the Opportunity joins the Funnel here either way. Every
    // check comes before any write.
    const ask = workChanged ? quoteAskFor(nextStage, current) : null
    if (body.quote && ask === null) throw new AppError(400, "Quotes are added from a quote stage.")
    if (body.skipQuoteReason && ask !== "REQUIRED") {
      throw new AppError(400, "Only the first move to a quote stage can skip the quote.")
    }
    if (ask === "REQUIRED" && !body.quote && !body.skipQuoteReason) throw new AppError(400, QUOTE_REQUIRED)
    if (body.skipQuoteReason && !(await canDo(actor, "opportunity.skip_quote"))) throw new AppError(403, SKIP_OFF)

    const now = new Date()
    // Each stage has the day it really happened (owner, 2026-12-20). The two are
    // separate: one moves, and the other stays where it is.
    const workDay = stageDay(body.stageOn, now)
    const salesDay = stageDay(body.salesStageOn, now)
    if (workChanged) {
      await recordStage(tx, {
        opportunityId: id, kind: "TECHNICAL", stage: nextStage, day: workDay.day, createdBy: actor.sub,
        openingDay: officeDateOf(current.createdAt),
      })
    }
    if (salesChanged && nextSales !== null) {
      await recordStage(tx, { opportunityId: id, kind: "SALES", stage: nextSales, day: salesDay.day, createdBy: actor.sub })
    } else if (salesChanged) {
      await clearCurrent(tx, id, "SALES")
    }

    const data: Prisma.OpportunityUpdateInput = { lastActivityAt: now }
    const before: Record<string, unknown> = {}
    const after: Record<string, unknown> = {}
    // The Technical Stage clock only runs when that stage moves.
    if (workChanged) {
      data.stage = nextStage
      data.stageChangedAt = momentOf(workDay, now)
      before.stage = current.stage
      after.stage = nextStage
      if (workDay.isPast) after.stageOn = formatDateOnly(workDay.day)
    }
    if (salesChanged) {
      data.salesStage = nextSales
      before.salesStage = current.salesStage ?? null
      after.salesStage = nextSales
      if (salesDay.isPast && nextSales !== null) after.salesStageOn = formatDateOnly(salesDay.day)
    }
    await tx.opportunity.update({ where: { id }, data })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: before as Prisma.InputJsonObject, after: after as Prisma.InputJsonObject,
    })
    if (body.quote) await createQuoteIn(tx, { ...current, stage: nextStage }, body.quote, actor)
    if (body.skipQuoteReason) {
      const offeredOn = workDay.day
      await tx.opportunity.update({ where: { id }, data: { offeredOn } })
      await writeAudit(tx, {
        entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
        before: { offeredOn: null }, after: { offeredOn: offeredOn.toISOString() },
        note: `Moved without a quote: ${body.skipQuoteReason}`,
      })
    }
    await emitEvent(tx, {
      type: "sales.opportunity.stage_changed", entity: "OPPORTUNITY", entityId: id,
      actorUserId: actor.sub, subjectEmployeeId: current.ownerEmployeeId, managerEmployeeId: null,
      title: workChanged ? `${current.serial} moved to ${STAGE_LABEL[nextStage]}` : `${current.serial} sales stage set to ${nextSales}`,
      href: `/opportunities/${id}`,
    })
    return presentOpportunity(await tx.opportunity.findFirst({ where: { id }, include: INCLUDE }))
  })
}

export async function changeOpportunityStatus(id: string, body: ChangeOpportunityStatusBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    const saleType = saleTypeFor(current.track, body)
    if (current.status === body.status) return presentOpportunity(current)
    // Won, Lost and Cancelled are final (spec 2026-09-28 §1.4). A Sales
    // Admin corrects a mistake through correctOpportunityStatus.
    if (current.status !== "ONGOING") {
      throw new AppError(409, `This Opportunity is already ${STATUS_WORD[current.status]}. If this is a mistake, a Sales Admin can correct it.`)
    }
    if ((body.status === "LOST" || body.status === "CANCELLED") && !body.statusReason?.trim()) {
      throw new AppError(400, `${STATUS_WORD[body.status]} Opportunities need a reason`)
    }
    // Task 16: a supplier bill is filled from the deal's product lines, so
    // every line needs one before the deal can be Won. A deal with no
    // lines at all is allowed, as today.
    if (body.status === "WON" && supplierRuleApplies(current.track)) {
      const missing = current.lines.filter((l) => !l.supplierId).map((l) => l.product)
      if (missing.length > 0) {
        throw new AppError(400, `Pick a supplier for every product before marking this Opportunity won. Missing: ${missing.join(", ")}.`)
      }
    }
    const now = new Date()
    const closed = closedAtFor(body.closedOn, actor, now)
    if (body.status === "WON") await recordWonStage(tx, current, closed.day, actor.sub)
    const data: Prisma.OpportunityUpdateInput = {
      saleType, status: body.status, lastActivityAt: now,
      statusReason: body.status === "LOST" || body.status === "CANCELLED" ? body.statusReason!.trim() : null,
      closedAt: closed.at,
      // Won means the customer has ordered, so it is the last sales stage (spec 2026-11-05).
      ...(body.status === "WON" ? { salesStage: lastSalesStageFor(current.track) } : {}),
      ...(body.status === "WON" && current.wonByEmployeeId === null
        ? { wonBy: { connect: { id: current.ownerEmployeeId } } } : {}),
    }
    const updated = await tx.opportunity.update({ where: { id }, data, include: INCLUDE })
    // Spec §2: a Customer exists from the day the account's first deal is
    // Won. Never blocks the Won: a name clash is resolved on Customers, and
    // Task 6's customerPo.service refuses a PO until it is.
    if (body.status === "WON") updated.project = await projectForWin(tx, current, saleType, actor)
    if (body.status === "WON") await ensureCustomerForAccount(tx, current.salesAccountId, "skip-on-conflict", actor.sub)
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      // History shows every field it is given, so the type goes in only when it changed.
      before: { status: current.status, ...(current.saleType === saleType ? {} : { saleType: current.saleType }), ...(body.status === "WON" ? { salesStage: current.salesStage ?? null } : {}) },
      after: {
        status: body.status, ...(current.saleType === saleType ? {} : { saleType }), ...(body.status === "WON" ? { salesStage: lastSalesStageFor(current.track) } : {}),
        // Said only when it is not the day of the change itself.
        ...(closed.at === now ? {} : { closedOn: formatDateOnly(closed.day) }),
      },
      note: body.statusReason,
    })
    await emitEvent(tx, {
      type: body.status === "WON" ? "sales.opportunity.won" : "sales.opportunity.closed",
      entity: "OPPORTUNITY", entityId: id, actorUserId: actor.sub,
      subjectEmployeeId: current.ownerEmployeeId, managerEmployeeId: null,
      title: `${current.serial} marked ${body.status.toLowerCase()}`,
      meta: body.statusReason ?? null, href: `/opportunities/${id}`,
    })
    return presentOpportunity(updated)
  })
}

export async function changeOpportunityNextStep(id: string, body: ChangeOpportunityNextStepBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    const note = await funnelMeetingNote(tx, body.funnelMeetingId, actor)
    if (body.done) await finishNextStepIn(tx, current, body, actor)
    else await setNextStepIn(tx, current, body, actor, note)
    return presentOpportunity(await tx.opportunity.findFirst({ where: { id }, include: INCLUDE }))
  })
}

/** "Needed for", from the Opportunity page or the Funnel. */
export async function changeNeed(id: string, body: ChangeNeedBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    await lockOpportunity(tx, id)
    const current = await loadForWrite(tx, id, actor)
    await setNeedIn(tx, current, body, actor, await funnelMeetingNote(tx, body.funnelMeetingId, actor))
    return presentOpportunity(await tx.opportunity.findFirst({ where: { id }, include: INCLUDE }))
  })
}

/** How the event reads: "BS-OPP-00001 software requirement marked Yes". */
const SOFTWARE_LABEL: Record<string, string> = {
  true: "marked Yes",
  false: "marked No",
  null: "cleared",
}

/**
 * Whether this deal's requirement includes software — the weekly report's
 * Application column (§26.9). It is a fact about the deal, so it lives here
 * and the report reads it; changing it from the week writes through this
 * service, with the deal's own History and Timeline.
 *
 * Null is a real answer and is kept: "nobody has asked yet" is not "no
 * software needed".
 */
export async function setSoftwareNeeded(
  id: string,
  body: { softwareNeeded: boolean | null },
  actor: AccessTokenPayload
) {
  return prisma.$transaction(async (tx) => {
    const current = await loadForWrite(tx, id, actor)
    const updated = await tx.opportunity.update({
      where: { id },
      data: { softwareNeeded: body.softwareNeeded, lastActivityAt: new Date() },
      include: INCLUDE,
    })
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: id, action: "UPDATE", changedBy: actor.sub,
      before: { softwareNeeded: current.softwareNeeded },
      after: { softwareNeeded: body.softwareNeeded },
    })
    // The week reads deal changes from these events, so answering this counts
    // as work on the account that day (plan choice 3).
    await emitEvent(tx, {
      type: "sales.opportunity.software_needed_changed", entity: "OPPORTUNITY", entityId: id,
      actorUserId: actor.sub, subjectEmployeeId: current.ownerEmployeeId, managerEmployeeId: null,
      title: `${current.serial} software requirement ${SOFTWARE_LABEL[String(body.softwareNeeded)]}`,
      meta: null, href: `/opportunities/${id}`,
    })
    return presentOpportunity(updated)
  })
}

export async function getOpportunityTimeline(id: string, actor: AccessTokenPayload): Promise<{ items: TimelineItem[] }> {
  const visible = await getOpportunity(id, actor)
  const [comments, events, meetings] = await Promise.all([
    prisma.salesComment.findMany({
      where: { entity: "OPPORTUNITY", entityId: id, ...commentKindScopeFor(actor) }, orderBy: { createdAt: "desc" }, take: 100,
      include: {
        author: { select: { fullName: true } },
        authorUser: { select: { displayName: true, email: true } },
      },
    }),
    prisma.event.findMany({
      where: {
        OR: [
          { entity: "OPPORTUNITY", entityId: id },
          // A linked meeting's story. Its scheduled, moved, completed and
          // cancelled events are written against the account and name this
          // deal in their payload, so the deal shows them without a second
          // event for the same change.
          {
            entity: "SALES_ACCOUNT", entityId: visible.salesAccountId, type: { startsWith: "sales.meeting." },
            payload: { path: ["opportunityId"], equals: id },
          },
          // Its minutes being written and sent (revision §25.33), named the same way.
          {
            entity: "SALES_ACCOUNT", entityId: visible.salesAccountId, type: { startsWith: "sales.minutes." },
            payload: { path: ["opportunityId"], equals: id },
          },
        ],
      },
      orderBy: { createdAt: "desc" }, take: 100,
    }),
    // The meetings about this deal as they stand now, beside their story above.
    prisma.salesMeeting.findMany({
      where: { opportunityId: id }, orderBy: { scheduledAt: "desc" }, take: 100,
      select: { id: true, title: true, mode: true, status: true, scheduledAt: true },
    }),
  ])
  const items: TimelineItem[] = [
    ...meetings.map((row) => ({ id: `meeting:${row.id}`, kind: "meeting" as const,
      at: row.scheduledAt.toISOString(), title: row.title,
      meta: `${MEETING_MODE_LABEL[row.mode]} · ${MEETING_STATUS_LABEL[row.status]}`, by: null, detail: null })),
    ...comments.map((row) => ({ id: `comment:${row.id}`, kind: "comment" as const,
      at: row.createdAt.toISOString(), title: row.kind === "MANAGEMENT_NOTE" ? "Management note" : "Comment",
      meta: null, by: row.author?.fullName ?? row.authorUser.displayName ?? row.authorUser.email,
      detail: row.body })),
    ...events.map((row) => ({ id: `event:${row.id}`, kind: "event" as const,
      at: row.createdAt.toISOString(), title: row.title, meta: row.meta, by: null, detail: null })),
  ]
  items.sort((a, b) => b.at.localeCompare(a.at))
  return { items: items.slice(0, 100) }
}
