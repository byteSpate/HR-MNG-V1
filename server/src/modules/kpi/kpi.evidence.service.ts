/**
 * The deals behind a counted KPI. It reads them with the same function that
 * makes the number, so the list and the number follow one rule.
 */

import prisma from "../../config/prisma"
import { Role } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { formatDateOnly } from "../../utils/dates"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { accountScopeFor, employeeIdFor } from "../sales/sales.access"
import { visibleScorecard } from "./kpi.access"
import { rangeOf } from "./kpi.period.service"
import { OPPORTUNITIES_WON } from "./kpi.metrics"
import type { FullScorecard } from "./kpi.present"
import { finalReviews, snapshotFrom } from "./kpi.snapshot"
import { winsByEmployee } from "./kpi.source.won"

/**
 * Deal and customer names, only for deals this reader can already open in the
 * Sales Hub. Seeing a KPI does not open the customer list to HR or a manager.
 */
async function namesFor(opportunityIds: string[], actor: AccessTokenPayload) {
  const inSales = actor.role === Role.SUPER_ADMIN || !!actor.salesRole
  if (!inSales || opportunityIds.length === 0) return new Map<string, { deal: string; customer: string }>()
  const rows = await prisma.opportunity.findMany({
    where: { id: { in: opportunityIds }, salesAccount: accountScopeFor(actor, await employeeIdFor(actor)) },
    select: { id: true, name: true, salesAccount: { select: { name: true } } },
  })
  return new Map(rows.map((row) => [row.id, { deal: row.name, customer: row.salesAccount.name }]))
}

/** The saved deals when the score is final, so the list still matches the number. */
async function winsOf(card: FullScorecard, now: Date) {
  const final = card.finalizedAt ? (await finalReviews([card.id])).get(card.id) : undefined
  if (final) return snapshotFrom(final).wins
  const period = rangeOf(card.period)
  if (period.start > now) return []
  const wins = (await winsByEmployee({ employeeIds: [card.employeeId], period })).get(card.employeeId)
  return (wins?.evidence ?? []).map((win) => ({ ...win, wonOn: formatDateOnly(officeDateOf(win.wonAt)) }))
}

export async function lineEvidence(scorecardId: string, lineId: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(scorecardId, actor)
  const line = card.lines.find((l) => l.id === lineId)
  if (!line) throw new AppError(404, "We could not find this KPI. Open the scorecard again.")
  if (line.metricKey !== OPPORTUNITIES_WON) {
    throw new AppError(400, "The app does not count this KPI, so there is no list of deals for it.")
  }

  const evidence = await winsOf(card, now)
  const names = await namesFor(evidence.map((win) => win.opportunityId), actor)
  return {
    total: evidence.length,
    deals: evidence.map((win) => ({
      opportunityId: win.opportunityId,
      serial: win.serial,
      wonOn: win.wonOn,
      /** Null when this reader cannot open the deal in the Sales Hub. */
      names: names.get(win.opportunityId) ?? null,
    })),
    readAt: now,
  }
}
