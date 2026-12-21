import prisma from "../../../config/prisma"
import type { OpportunityStage, Prisma, SalesStage } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly } from "../../../utils/dates"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { accountScopeFor, employeeIdFor, isSalesLead, OPPORTUNITY_NOT_VISIBLE } from "../sales.access"
import { canDo } from "../sales.permissions"
import {
  firstStageFor, lastSalesStageFor, quoteAskFor, salesStageFitsTrack, STAGE_LABEL, stageFitsTrack, WRONG_TRACK_SALES_STAGE, WRONG_TRACK_STAGE,
} from "../sales.stages"
import type { StageDateRow, StageDates } from "../sales.types"
import { loadForWrite, QUOTE_REQUIRED, SKIP_OFF } from "./opportunity.service"
import type { AddMissedStageBody, ChangeStageDateBody } from "./opportunity.validators"
import { createQuoteIn, lockOpportunity } from "./quote.write"
import { entriesOf, momentOf, stageDay, stageFields, type StageKind } from "./stage.entries"

/**
 * Reading and correcting the dated path of an Opportunity (owner, 2026-12-20).
 * Moving to a new stage is `changeOpportunityStage`; nothing here moves one.
 */

export const AFTER_CURRENT = "This date is after the stage it is in now. To move it forward, use Update stage."
export const OUT_OF_ORDER = "This date must stay between the stage before it and the stage after it."
export const CLOSED_DATES = "This Opportunity is closed. Ask a Sales Manager or a Sales Admin to change its stage dates."
export const STILL_FIRST_STAGE = "This Opportunity is still at its first stage. To add a later stage, use Update stage."
export const WON_DATE_ELSEWHERE = "This date is the Won date. To change it, use Change the date on the Status tab."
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

/** Adds a stage that happened and was never saved. The current stage stays where it is. */
export async function addMissedStage(opportunityId: string, body: AddMissedStageBody, actor: AccessTokenPayload): Promise<StageDates> {
  await prisma.$transaction(async (tx) => {
    const opp = await openForDates(tx, opportunityId, actor)
    const { kind } = body
    if (kind === "TECHNICAL" && !stageFitsTrack(body.stage as OpportunityStage, opp.track)) {
      throw new AppError(400, WRONG_TRACK_STAGE[opp.track])
    }
    if (kind === "SALES" && !salesStageFitsTrack(body.stage as SalesStage, opp.track)) {
      throw new AppError(400, WRONG_TRACK_SALES_STAGE[opp.track])
    }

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

    // A missed quote stage is the first quote, as it is when moving. A closed
    // Opportunity takes no new quote: that would change a settled amount.
    const asks = kind === "TECHNICAL" && opp.status === "ONGOING" && quoteAskFor(body.stage as OpportunityStage, opp) !== null
    if (!asks && (body.quote || body.skipQuoteReason)) throw new AppError(400, "Quotes are added from a quote stage.")
    if (asks && !body.quote && !body.skipQuoteReason) throw new AppError(400, QUOTE_REQUIRED)
    if (body.skipQuoteReason && !(await canDo(actor, "opportunity.skip_quote"))) throw new AppError(403, SKIP_OFF)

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
    if (body.quote) await createQuoteIn(tx, { ...opp, stage: body.stage as OpportunityStage }, body.quote, actor)
    if (body.skipQuoteReason) await tx.opportunity.update({ where: { id: opportunityId }, data: { offeredOn: chosen.day } })
  })
  return listStageDates(opportunityId, actor)
}

/** Corrects the day of one saved stage. It cannot jump over its neighbours. */
export async function changeStageDate(
  opportunityId: string,
  entryId: string,
  body: ChangeStageDateBody,
  actor: AccessTokenPayload
): Promise<StageDates> {
  await prisma.$transaction(async (tx) => {
    const opp = await openForDates(tx, opportunityId, actor)
    const now = new Date()
    const chosen = stageDay(body.reachedOn, now)
    const lists = [await entriesOf(tx, opportunityId, "TECHNICAL"), await entriesOf(tx, opportunityId, "SALES")]
    const list = lists.find((l) => l.some((e) => e.id === entryId))
    if (!list) throw new AppError(404, NO_SUCH_ENTRY)
    const at = list.findIndex((e) => e.id === entryId)
    const entry = list[at]
    // The last sales stage of a Won deal is dated by the Won date. Changing one
    // alone would let the two, and the quarter, disagree.
    if (opp.status === "WON" && entry.isCurrent && entry.salesStage === lastSalesStageFor(opp.track)) {
      throw new AppError(409, WON_DATE_ELSEWHERE)
    }
    if (entry.reachedOn.getTime() === chosen.day.getTime()) return
    const before = list[at - 1]
    const after = list[at + 1]
    if ((before && chosen.day < before.reachedOn) || (after && chosen.day > after.reachedOn)) throw new AppError(400, OUT_OF_ORDER)

    await tx.opportunityStageEntry.update({ where: { id: entryId }, data: { reachedOn: chosen.day } })
    await tx.opportunity.update({
      where: { id: opportunityId },
      data: {
        lastActivityAt: now,
        // "Days in this stage" counts from the day it really started.
        ...(entry.isCurrent && entry.kind === "TECHNICAL" ? { stageChangedAt: momentOf(chosen, now) } : {}),
      },
    })
    const { on } = keysFor(entry.kind)
    const name = entry.kind === "TECHNICAL" ? STAGE_LABEL[entry.technicalStage!] : "a sales stage"
    await writeAudit(tx, {
      entity: "OPPORTUNITY", entityId: opportunityId, action: "UPDATE", changedBy: actor.sub,
      before: { [on]: formatDateOnly(entry.reachedOn) }, after: { [on]: formatDateOnly(chosen.day) },
      note: `Date changed for ${name}`,
    })
  })
  return listStageDates(opportunityId, actor)
}
