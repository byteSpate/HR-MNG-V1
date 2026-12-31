import prisma from "../../../config/prisma"
import type { OpportunityStage, Prisma, SalesStage } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { accountScopeFor, employeeIdFor, isSalesLead, OPPORTUNITY_NOT_VISIBLE } from "../sales.access"
import { canDo } from "../sales.permissions"
import {
  firstStageFor, lastSalesStageFor, QUOTED_STAGES, quoteAskFor, salesStageFitsTrack, STAGE_LABEL, stageFitsTrack, WRONG_TRACK_SALES_STAGE, WRONG_TRACK_STAGE,
} from "../sales.stages"
import type { StageDateRow, StageDates } from "../sales.types"
import { loadForWrite, QUOTE_REQUIRED, SKIP_OFF } from "./opportunity.service"
import type { AddMissedStageBody, EditStageBody } from "./opportunity.validators"
import { createQuoteIn, lockOpportunity } from "./quote.write"
import { clearCurrent, entriesOf, momentOf, stageDay, stageFields, type StageKind } from "./stage.entries"

/**
 * Reading and correcting the dated path of an Opportunity (owner, 2026-12-20).
 * Moving to a new stage is `changeOpportunityStage`; nothing here moves one.
 */

export const AFTER_CURRENT = "This date is after the stage it is in now. To move it forward, use Update stage."
export const OUT_OF_ORDER = "This date is before a stage that is already saved. Pick a later date, or correct that stage first."
export const CLOSED_DATES = "This Opportunity is closed. Ask a Sales Manager or a Sales Admin to change its stage dates."
export const STILL_FIRST_STAGE = "This Opportunity is still at its first stage. To add a later stage, use Update stage."
export const WON_DATE_ELSEWHERE = "This stage comes from the Won date. To change it, use Change the date on the Status tab."
export const ONLY_STAGE = "This is the only Technical Stage saved, so it cannot be deleted. Change it to the right stage instead."
const NO_SUCH_ENTRY = "That stage date is not on this Opportunity. Reload the page and try again."

type Entry = Awaited<ReturnType<typeof entriesOf>>[number]

const stageOf = (e: Entry): string => (e.kind === "TECHNICAL" ? e.technicalStage! : e.salesStage!)

function rowsOf(entries: Entry[], stageNow: string | null): StageDateRow[] {
  const rows = entries.map((e) => ({
    id: e.id as string | null, stage: stageOf(e), reachedOn: formatDateOnly(e.reachedOn) as string | null, isCurrent: e.isCurrent,
  }))
  // An old Opportunity's stage whose day History does not know. Said, not guessed.
  if (stageNow !== null && !rows.some((r) => r.isCurrent)) rows.push({ id: null, stage: stageNow, reachedOn: null, isCurrent: true })
  return rows
}

export async function listStageDates(opportunityId: string, actor: AccessTokenPayload): Promise<StageDates> {
  const opp = await prisma.opportunity.findFirst({
    where: { AND: [{ id: opportunityId }, { salesAccount: accountScopeFor(actor, await employeeIdFor(actor)) }] },
    select: { id: true, status: true, stage: true, salesStage: true },
  })
  if (!opp) throw new AppError(404, OPPORTUNITY_NOT_VISIBLE)
  const [technical, sales, mayChange] = await Promise.all([
    entriesOf(prisma, opportunityId, "TECHNICAL"),
    entriesOf(prisma, opportunityId, "SALES"),
    canDo(actor, "opportunity.change_stage"),
  ])
  return {
    technical: rowsOf(technical, opp.stage),
    sales: rowsOf(sales, opp.salesStage ?? null),
    // Whoever can see an Opportunity here works its account, so the scope above
    // has already answered for the Owner and the collaborators.
    canEdit: mayChange && (opp.status === "ONGOING" || isSalesLead(actor)),
  }
}

async function openForDates(tx: Prisma.TransactionClient, opportunityId: string, actor: AccessTokenPayload) {
  await lockOpportunity(tx, opportunityId)
  const current = await loadForWrite(tx, opportunityId, actor)
  if (current.status !== "ONGOING" && !isSalesLead(actor)) throw new AppError(409, CLOSED_DATES)
  return current
}

const keysFor = (kind: StageKind) =>
  kind === "TECHNICAL" ? ({ stage: "stage", on: "stageOn" } as const) : ({ stage: "salesStage", on: "salesStageOn" } as const)

type Loaded = Awaited<ReturnType<typeof openForDates>>
type QuoteAnswer = Pick<AddMissedStageBody, "quote" | "skipQuoteReason">

function requireFits(kind: StageKind, stage: string, track: Loaded["track"]): void {
  if (kind === "TECHNICAL" && !stageFitsTrack(stage as OpportunityStage, track)) throw new AppError(400, WRONG_TRACK_STAGE[track])
  if (kind === "SALES" && !salesStageFitsTrack(stage as SalesStage, track)) throw new AppError(400, WRONG_TRACK_SALES_STAGE[track])
}

/**
 * A first quote stage needs its quote, as it does when moving. A closed
 * Opportunity takes no new quote: that would change a settled amount.
 */
async function requireQuote(kind: StageKind, stage: string, opp: Loaded, body: QuoteAnswer, actor: AccessTokenPayload): Promise<void> {
  const asks = kind === "TECHNICAL" && opp.status === "ONGOING" && quoteAskFor(stage as OpportunityStage, opp) !== null
  if (!asks && (body.quote || body.skipQuoteReason)) throw new AppError(400, "Quotes are added from a quote stage.")
  if (asks && !body.quote && !body.skipQuoteReason) throw new AppError(400, QUOTE_REQUIRED)
  if (body.skipQuoteReason && !(await canDo(actor, "opportunity.skip_quote"))) throw new AppError(403, SKIP_OFF)
}

async function saveQuote(tx: Prisma.TransactionClient, opp: Loaded, stage: string, day: Date, body: QuoteAnswer, actor: AccessTokenPayload) {
  if (body.quote) await createQuoteIn(tx, { ...opp, stage: stage as OpportunityStage }, body.quote, actor)
  if (body.skipQuoteReason) await tx.opportunity.update({ where: { id: opp.id }, data: { offeredOn: day } })
}

/** Adds a stage that happened and was never saved. The current stage stays where it is. */
export async function addMissedStage(opportunityId: string, body: AddMissedStageBody, actor: AccessTokenPayload): Promise<StageDates> {
  await prisma.$transaction(async (tx) => {
    const opp = await openForDates(tx, opportunityId, actor)
    const { kind } = body
    requireFits(kind, body.stage, opp.track)

    const now = new Date()
    const chosen = stageDay(body.reachedOn, now)
    const entries = await entriesOf(tx, opportunityId, kind)
    const current = entries.find((e) => e.isCurrent)
    // A stage after the first one means the Opportunity has moved on: that is a
    // move, with its own date, not a missed stage before where it stands.
    if (kind === "TECHNICAL" && current?.technicalStage === firstStageFor(opp.track) && body.stage !== current.technicalStage) {
      throw new AppError(400, STILL_FIRST_STAGE)
    }
    if (current && chosen.day > current.reachedOn) throw new AppError(400, AFTER_CURRENT)
    // The stage it is in now, whose day nobody knew: this gives it one.
    const isCurrent = !current && body.stage === (kind === "TECHNICAL" ? opp.stage : opp.salesStage)
    const last = entries[entries.length - 1]
    if (isCurrent && last && chosen.day < last.reachedOn) throw new AppError(400, OUT_OF_ORDER)

    await requireQuote(kind, body.stage, opp, body, actor)

    await tx.opportunityStageEntry.create({
      data: { opportunityId, kind, ...stageFields(kind, body.stage), reachedOn: chosen.day, isCurrent, createdBy: actor.sub },
    })
    await tx.opportunity.update({
      where: { id: opportunityId },
      data: { lastActivityAt: now, ...(isCurrent && kind === "TECHNICAL" ? { stageChangedAt: momentOf(chosen, now) } : {}) },
    })
    const key = keysFor(kind)
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: opportunityId, action: "UPDATE", changedBy: actor.sub,
      after: { [key.stage]: body.stage, [key.on]: formatDateOnly(chosen.day) },
      note: body.skipQuoteReason ? `Added a missed stage, without a quote: ${body.skipQuoteReason}` : "Added a missed stage",
    })
    await saveQuote(tx, opp, body.stage, chosen.day, body, actor)
  })
  return listStageDates(opportunityId, actor)
}

async function findEntry(tx: Prisma.TransactionClient, opp: Loaded, entryId: string) {
  const lists = [await entriesOf(tx, opp.id, "TECHNICAL"), await entriesOf(tx, opp.id, "SALES")]
  const list = lists.find((l) => l.some((e) => e.id === entryId))
  if (!list) throw new AppError(404, NO_SUCH_ENTRY)
  const entry = list.find((e) => e.id === entryId)!
  // The last sales stage of a Won deal is dated by the Won date. Changing one
  // alone would let the two, and the quarter, disagree.
  if (opp.status === "WON" && entry.isCurrent && entry.salesStage === lastSalesStageFor(opp.track)) {
    throw new AppError(409, WON_DATE_ELSEWHERE)
  }
  return { entry, hadCurrent: list.some((e) => e.isCurrent) }
}

/**
 * After a correction, the newest date says where the Opportunity stands (owner,
 * 2026-12-31). So a stage saved in the wrong order is put right by its date, by
 * another stage, or by deleting it. A path with no current stage keeps none.
 */
async function settle(tx: Prisma.TransactionClient, opp: Loaded, was: Entry, hadCurrent: boolean, now: Date): Promise<void> {
  const { kind } = was
  const entries = await entriesOf(tx, opp.id, kind)
  const current = hadCurrent ? entries[entries.length - 1] : undefined
  if (current && !current.isCurrent) {
    await clearCurrent(tx, opp.id, kind)
    await tx.opportunityStageEntry.update({ where: { id: current.id }, data: { isCurrent: true } })
  }
  if (opp.status === "WON" && kind === "SALES" && current && current.salesStage !== lastSalesStageFor(opp.track)) {
    throw new AppError(409, WON_DATE_ELSEWHERE)
  }
  const data: Prisma.OpportunityUncheckedUpdateInput = { lastActivityAt: now }
  if (kind === "SALES" && hadCurrent) data.salesStage = current?.salesStage ?? null
  if (kind === "TECHNICAL" && current) {
    data.stage = current.technicalStage!
    // "Days in this stage" counts from the day it really started.
    const today = stageDay(undefined, now).day
    data.stageChangedAt = momentOf({ day: current.reachedOn, isPast: current.reachedOn < today }, now)
  }
  // The last quote stage was a mistake and there is no quote: no offer went out,
  // so it leaves the Funnel. An older one with no quote on file stays.
  const isQuoted = (e: Entry) => kind === "TECHNICAL" && QUOTED_STAGES.has(e.technicalStage!)
  if (opp.status === "ONGOING" && isQuoted(was) && !entries.some(isQuoted)) {
    if ((await tx.opportunityQuote.count({ where: { opportunityId: opp.id } })) === 0) data.offeredOn = null
  }
  await tx.opportunity.update({ where: { id: opp.id }, data })
}

const labelOf = (e: Entry) => (e.kind === "TECHNICAL" ? STAGE_LABEL[e.technicalStage!] : "a sales stage")

/** Corrects one saved stage: another stage, another day, or both. */
export async function editStage(opportunityId: string, entryId: string, body: EditStageBody, actor: AccessTokenPayload): Promise<StageDates> {
  await prisma.$transaction(async (tx) => {
    const opp = await openForDates(tx, opportunityId, actor)
    const now = new Date()
    const { entry, hadCurrent } = await findEntry(tx, opp, entryId)
    const { kind } = entry
    const stage = body.stage ?? stageOf(entry)
    const day = body.reachedOn === undefined ? entry.reachedOn : stageDay(body.reachedOn, now).day
    const newStage = stage !== stageOf(entry)
    const newDay = day.getTime() !== entry.reachedOn.getTime()
    if (!newStage && !newDay) return
    if (newStage) {
      requireFits(kind, stage, opp.track)
      await requireQuote(kind, stage, opp, body, actor)
    }

    await tx.opportunityStageEntry.update({
      where: { id: entryId },
      data: { ...(newStage ? stageFields(kind, stage as OpportunityStage) : {}), ...(newDay ? { reachedOn: day } : {}) },
    })
    const keys = keysFor(kind)
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: opportunityId, action: "UPDATE", changedBy: actor.sub,
      before: { ...(newStage ? { [keys.stage]: stageOf(entry) } : {}), ...(newDay ? { [keys.on]: formatDateOnly(entry.reachedOn) } : {}) },
      after: { ...(newStage ? { [keys.stage]: stage } : {}), ...(newDay ? { [keys.on]: formatDateOnly(day) } : {}) },
      note: newStage ? "Corrected a saved stage" : `Date changed for ${labelOf(entry)}`,
    })
    if (newStage) await saveQuote(tx, opp, stage, day, body, actor)
    await settle(tx, opp, entry, hadCurrent, now)
  })
  return listStageDates(opportunityId, actor)
}

/** Removes a stage saved by mistake. Its quote stays: that is deleted in the quotes box. */
export async function deleteStage(opportunityId: string, entryId: string, actor: AccessTokenPayload): Promise<StageDates> {
  await prisma.$transaction(async (tx) => {
    const opp = await openForDates(tx, opportunityId, actor)
    const { entry, hadCurrent } = await findEntry(tx, opp, entryId)
    const { kind } = entry
    if (kind === "TECHNICAL" && (await entriesOf(tx, opportunityId, kind)).length === 1) throw new AppError(409, ONLY_STAGE)
    await tx.opportunityStageEntry.delete({ where: { id: entryId } })
    const keys = keysFor(kind)
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: opportunityId, action: "UPDATE", changedBy: actor.sub,
      before: { [keys.stage]: stageOf(entry), [keys.on]: formatDateOnly(entry.reachedOn) },
      after: { [keys.stage]: null, [keys.on]: null },
      note: "Deleted a stage saved by mistake",
    })
    await settle(tx, opp, entry, hadCurrent, new Date())
  })
  return listStageDates(opportunityId, actor)
}
