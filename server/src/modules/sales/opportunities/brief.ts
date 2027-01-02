import { z } from "zod"

import type { OpportunityBrief, Prisma, SalesTrack } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import { writeAudit } from "../../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { dateOnly } from "../sales.primitives"

/**
 * The questions about the job (owner, 2027-01-02). Networking and Software ask
 * different ones. Null always means "Not known yet", and every answer may be
 * that, so nobody has to guess.
 */
export const briefSchema = z.object({
  replaceKind: z.enum(["NEW", "REPLACING", "ADDING"]).nullable().optional(),
  mustInstall: z.boolean().nullable().optional(),
  brandWanted: z.string().trim().max(120, "Keep the brand under 120 letters.").nullable().optional(),
  workKind: z.enum(["NEW_APP", "CHANGE_APP", "REPLACE_APP"]).nullable().optional(),
  currentTool: z.enum(["PAPER_OR_EXCEL", "OTHER_SOFTWARE", "NOTHING"]).nullable().optional(),
  userCount: z.number().int("Write a whole number of people.").min(1, "Write 1 or more people.").max(1_000_000, "That is too many people. Check the number.").nullable().optional(),
  platform: z.enum(["WEB", "MOBILE", "BOTH"]).nullable().optional(),
  mustConnect: z.boolean().nullable().optional(),
  connectTo: z.string().trim().max(200, "Keep the system's name under 200 letters.").nullable().optional(),
  goLiveOn: dateOnly.nullable().optional(),
})
export type BriefBody = z.infer<typeof briefSchema>
type Field = keyof BriefBody

const FIELDS: Record<SalesTrack, readonly Field[]> = {
  NETWORKING: ["replaceKind", "mustInstall", "brandWanted"],
  SOFTWARE_DEVELOPMENT: ["workKind", "currentTool", "userCount", "platform", "mustConnect", "connectTo", "goLiveOn"],
}
const WRONG: Record<SalesTrack, string> = {
  NETWORKING: "These answers are for a Software Opportunity. Load the page again.",
  SOFTWARE_DEVELOPMENT: "These answers are for a Networking Opportunity. Load the page again.",
}

export type BriefView = { [K in Field]-?: Exclude<BriefBody[K], undefined> }

const EMPTY: BriefView = {
  replaceKind: null, mustInstall: null, brandWanted: null, workKind: null, currentTool: null,
  userCount: null, platform: null, mustConnect: null, connectTo: null, goLiveOn: null,
}

export function presentBrief(row: OpportunityBrief | null): BriefView {
  if (!row) return EMPTY
  const { opportunityId: _id, updatedAt: _at, goLiveOn, ...answers } = row
  return { ...answers, goLiveOn: goLiveOn && formatDateOnly(goLiveOn) }
}

/** The answers after this save, or null when nothing changed. Pure, so the rules can be tested alone. */
export function nextBrief(track: SalesTrack, current: BriefView, body: BriefBody): BriefView | null {
  const sent = (Object.keys(body) as Field[]).filter((f) => body[f] !== undefined)
  if (sent.some((f) => !FIELDS[track].includes(f) && body[f] !== null)) throw new AppError(400, WRONG[track])
  const next: BriefView = { ...current }
  for (const field of sent) Object.assign(next, { [field]: body[field] === "" ? null : body[field] })
  if (next.connectTo && next.mustConnect !== true) {
    if (body.connectTo) throw new AppError(400, "Say Yes to \"Must it connect to another system?\" first.")
    next.connectTo = null
  }
  return (Object.keys(next) as Field[]).some((f) => next[f] !== current[f]) ? next : null
}

/** Saves the answers and one History row with only what changed. */
export async function saveBriefIn(
  tx: Prisma.TransactionClient, deal: { id: string; track: SalesTrack }, body: BriefBody, changedBy: string
): Promise<boolean> {
  const current = presentBrief(await tx.opportunityBrief.findUnique({ where: { opportunityId: deal.id } }))
  const next = nextBrief(deal.track, current, body)
  if (!next) return false
  const changed = (Object.keys(next) as Field[]).filter((f) => next[f] !== current[f])
  const pick = (from: BriefView) => Object.fromEntries(changed.map((f) => [f, from[f]])) as Prisma.InputJsonObject
  const data = { ...next, goLiveOn: next.goLiveOn ? parseDateOnly(next.goLiveOn) : null }
  await tx.opportunityBrief.upsert({ where: { opportunityId: deal.id }, create: { opportunityId: deal.id, ...data }, update: data })
  await writeAudit(tx, { entity: "OPPORTUNITY", entityId: deal.id, action: "UPDATE", changedBy, before: pick(current), after: pick(next) })
  return true
}
