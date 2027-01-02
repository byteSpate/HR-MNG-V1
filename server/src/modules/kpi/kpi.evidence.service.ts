/**
 * The records behind a counted KPI. It reads them with the same source that
 * makes the number, so the list and the number follow one rule.
 */

import prisma from "../../config/prisma"
import { Role } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import type { AccessTokenPayload } from "../auth/auth.types"
import { accountScopeFor, employeeIdFor } from "../sales/sales.access"
import { taskScopeFor } from "../sales/tasks/task.service"
import { visibleScorecard } from "./kpi.access"
import { toMoneyString } from "../payroll/payroll.money"
import { ACCOUNTS_VISITED, addsMoney, CUSTOMER_MEETINGS, CUSTOMER_VISITS, FOLLOW_UPS_ON_TIME } from "./kpi.metrics"
import { finalReviews, loadSources, snapshotFrom } from "./kpi.snapshot"
import { evidenceKey, moneyOf, type EvidenceItem } from "./kpi.sources"
import { liveTask } from "../sales/tasks/task.live"

interface Names {
  title: string
  customer: string
}

/**
 * Titles and customer names, only for records this reader can already open in
 * the Sales Hub. Seeing a KPI does not open the customer list to HR or a manager.
 */
async function namesFor(metricKey: string, ids: string[], actor: AccessTokenPayload): Promise<Map<string, Names>> {
  const inSales = actor.role === Role.SUPER_ADMIN || !!actor.salesRole
  if (!inSales || ids.length === 0) return new Map()
  const employeeId = await employeeIdFor(actor)
  const where = { id: { in: ids }, salesAccount: accountScopeFor(actor, employeeId) }
  const salesAccount = { select: { name: true } }

  const meetingNames = async (): Promise<Array<[string, Names]>> => {
    const rows = await prisma.salesMeeting.findMany({ where, select: { id: true, title: true, salesAccount } })
    return rows.map((row) => [row.id, { title: row.title, customer: row.salesAccount.name }])
  }
  const taskNames = async (): Promise<Array<[string, Names]>> => {
    const rows = await prisma.salesTask.findMany({
      where: { ...liveTask, AND: [{ id: { in: ids } }, ...taskScopeFor(actor, employeeId)] },
      select: { id: true, title: true, salesAccount },
    })
    return rows.map((row) => [row.id, { title: row.title, customer: row.salesAccount?.name ?? "" }])
  }

  if (metricKey === CUSTOMER_VISITS || metricKey === CUSTOMER_MEETINGS) return new Map(await meetingNames())
  if (metricKey === FOLLOW_UPS_ON_TIME) return new Map(await taskNames())
  // A visit is a meeting, or work saved with "I did this".
  if (metricKey === ACCOUNTS_VISITED) return new Map([...(await meetingNames()), ...(await taskNames())])
  const rows = await prisma.opportunity.findMany({ where, select: { id: true, name: true, salesAccount } })
  return new Map(rows.map((row) => [row.id, { title: row.name, customer: row.salesAccount.name }]))
}

export async function lineEvidence(scorecardId: string, lineId: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(scorecardId, actor)
  const line = card.lines.find((l) => l.id === lineId)
  if (!line) throw new AppError(404, "We could not find this KPI. Open the scorecard again.")
  if (!line.metricKey) throw new AppError(400, "The app does not count this KPI, so there is no list for it.")

  // The saved records when the score is final, so the list still matches the number.
  const final = card.finalizedAt ? (await finalReviews([card.id])).get(card.id) : undefined
  const key = evidenceKey(line)!
  let items: EvidenceItem[]
  if (final) items = snapshotFrom(final).evidence[key] ?? []
  else {
    const sources = await loadSources(card, now)
    items = sources.started ? (sources.evidence.get(key) ?? []) : []
  }
  const names = await namesFor(line.metricKey, items.map((item) => item.id), actor)
  return {
    total: items.length,
    counted: items.filter((item) => item.counted).length,
    /** The total is on the scorecard already, so every reader may see it. */
    ...(addsMoney(line.metricKey) ? { amount: toMoneyString(moneyOf(items)) } : {}),
    /** `names` is null when this reader cannot open the record in the Sales Hub. The price of the deal is left out then too. */
    items: items.map(({ amount, ...item }) => {
      const own = names.get(item.id) ?? null
      return { ...item, names: own, ...(own && amount !== undefined ? { amount } : {}) }
    }),
    readAt: now,
  }
}
