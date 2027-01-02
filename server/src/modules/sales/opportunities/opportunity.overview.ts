import prisma from "../../../config/prisma"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { officeDateOf } from "../../attendance/attendance.time"
import { liveContact } from "../contacts/contact.live"
import { commentKindScopeFor, requireOpportunityVisible } from "../sales.access"
import { liveTask } from "../tasks/task.live"

/**
 * The numbers on one Opportunity's tabs, and who on the customer's side is
 * known, for the "Before you close" list (owner, 2026-12-31).
 */
export interface OpportunityOverview {
  counts: { documents: number; meetings: number; tasks: number; lateTasks: number; comments: number }
  people: { champion: boolean; economicBuyer: boolean }
}

export async function opportunityOverview(id: string, actor: AccessTokenPayload, now: Date = new Date()): Promise<OpportunityOverview> {
  const { salesAccountId } = await requireOpportunityVisible(id, actor)
  const on = { opportunityId: id }
  const pending = { ...on, status: "PENDING" as const }
  const role = (field: "isChampion" | "isEconomicBuyer") => prisma.salesContact.count({ where: { salesAccountId, ...liveContact, [field]: true } })
  const [documents, meetings, tasks, lateTasks, comments, champions, buyers] = await Promise.all([
    prisma.opportunityDocumentLink.count({ where: on }),
    prisma.salesMeeting.count({ where: on }),
    prisma.salesTask.count({ where: { ...pending, ...liveTask } }),
    prisma.salesTask.count({ where: { ...pending, ...liveTask, dueOn: { lt: officeDateOf(now) } } }),
    prisma.salesComment.count({ where: { entity: "OPPORTUNITY", entityId: id, ...commentKindScopeFor(actor) } }),
    role("isChampion"), role("isEconomicBuyer"),
  ])
  return { counts: { documents, meetings, tasks, lateTasks, comments }, people: { champion: champions > 0, economicBuyer: buyers > 0 } }
}
