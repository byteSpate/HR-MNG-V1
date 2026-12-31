import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { toMoneyString } from "../../payroll/payroll.money"
import { employeeIdFor, isSalesLead, ownedScopeFor } from "../sales.access"
import { quarterRange, currentQuarter } from "../targets/sales.quarters"
import { liveContact } from "../contacts/contact.live"

/**
 * The extra numbers on the account lists (owner, 2026-12-31): open deals,
 * won this year, last activity, next meeting, and the contact gaps that feed
 * the "Needs you" filters.
 *
 * They come on their own route, beside the list, so the list itself keeps its
 * shape and draws first. Every number is counted for all the listed accounts
 * at once: the number of queries does not grow with the number of accounts.
 *
 * Money is shown only to the people who may see it: on My Accounts, the
 * caller's own accounts; on All Accounts, Sales Managers and Sales Admins.
 */
export interface AccountListFacts {
  openDealCount: number
  /** Null when no open deal has a price, so a missing price never reads as zero. */
  openDealAmount: string | null
  wonThisYearAmount: string | null
  /** The newest of: an opportunity's last activity, or a meeting that took place. */
  lastActivityAt: string | null
  nextMeetingAt: string | null
  hasChampion: boolean
  unverifiedContactCount: number
}

const later = (a: Date | null | undefined, b: Date | null | undefined): Date | null =>
  !a ? b ?? null : !b ? a : a > b ? a : b

export async function accountListFacts(
  actor: AccessTokenPayload,
  scope: "mine" | "all",
  now: Date = new Date()
): Promise<Record<string, AccountListFacts>> {
  if (scope === "all" && !isSalesLead(actor)) {
    throw new AppError(403, "Only Sales Managers and Sales Admins see these numbers for every account. Open My Accounts to see yours.")
  }
  const where = scope === "all" ? {} : ownedScopeFor(await employeeIdFor(actor))
  const accounts = await prisma.salesAccount.findMany({ where, select: { id: true } })
  const ids = accounts.map((a) => a.id)
  if (ids.length === 0) return {}

  const inIds = { salesAccountId: { in: ids } }
  const yearStart = quarterRange(currentQuarter(now).calendarYear, 1).start
  const [open, won, active, held, next, champs, unverified] = await Promise.all([
    prisma.opportunity.groupBy({ by: ["salesAccountId"], where: { ...inIds, status: "ONGOING" }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.opportunity.groupBy({ by: ["salesAccountId"], where: { ...inIds, status: "WON", closedAt: { gte: yearStart } }, _sum: { amount: true } }),
    prisma.opportunity.groupBy({ by: ["salesAccountId"], where: inIds, _max: { lastActivityAt: true } }),
    prisma.salesMeeting.groupBy({ by: ["salesAccountId"], where: { ...inIds, status: "COMPLETED" }, _max: { completedAt: true } }),
    prisma.salesMeeting.groupBy({ by: ["salesAccountId"], where: { ...inIds, status: "SCHEDULED", scheduledAt: { gte: now } }, _min: { scheduledAt: true } }),
    prisma.salesContact.groupBy({ by: ["salesAccountId"], where: { ...inIds, ...liveContact, isChampion: true }, _count: { _all: true } }),
    prisma.salesContact.groupBy({ by: ["salesAccountId"], where: { ...inIds, ...liveContact, status: { not: "VERIFIED" } }, _count: { _all: true } }),
  ])
  const byId = <T extends { salesAccountId: string }>(rows: T[]) => new Map(rows.map((r) => [r.salesAccountId, r]))
  const [openM, wonM, activeM, heldM, nextM, champM, unverM] = [byId(open), byId(won), byId(active), byId(held), byId(next), byId(champs), byId(unverified)]

  const out: Record<string, AccountListFacts> = {}
  for (const id of ids) {
    const o = openM.get(id)
    const w = wonM.get(id)
    const last = later(activeM.get(id)?._max.lastActivityAt, heldM.get(id)?._max.completedAt)
    const meet = nextM.get(id)?._min.scheduledAt ?? null
    out[id] = {
      openDealCount: o?._count._all ?? 0,
      openDealAmount: o?._sum.amount ? toMoneyString(o._sum.amount) : null,
      wonThisYearAmount: w?._sum.amount ? toMoneyString(w._sum.amount) : null,
      lastActivityAt: last ? last.toISOString() : null,
      nextMeetingAt: meet ? meet.toISOString() : null,
      hasChampion: (champM.get(id)?._count._all ?? 0) > 0,
      unverifiedContactCount: unverM.get(id)?._count._all ?? 0,
    }
  }
  return out
}
