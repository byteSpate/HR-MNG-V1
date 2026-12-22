/**
 * Results that people add by hand, with proof. Only the person can add one,
 * and only HR can accept or refuse it, never their own. Every change holds the
 * scorecard row, so two people cannot decide the same result.
 */

import prisma from "../../config/prisma"
import type { KpiEntry, Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { writeAudit } from "../../utils/audit"
import { formatDateOnly, longDate, parseDateOnly } from "../../utils/dates"
import { lockRow } from "../../utils/row-lock"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { emitEvent } from "../event/event.emit"
import { dec, toMoneyString } from "../payroll/payroll.money"
import { employeeIdFor } from "../sales/sales.access"
import { visibleScorecard } from "./kpi.access"
import type { CountableEntry } from "./kpi.measure"
import { full, NOT_FOUND, type FullLine, type FullScorecard } from "./kpi.present"
import type { DecideEntryBody, NewEntryBody } from "./kpi.validators"

type Tx = Prisma.TransactionClient

const LINE_NOT_FOUND = "We could not find this KPI. Refresh the page and try again."
const ENTRY_NOT_FOUND = "We could not find this result. Refresh the page and try again."

const present = (entry: KpiEntry) => ({
  id: entry.id,
  checkpointId: entry.checkpointId,
  doneOn: formatDateOnly(entry.doneOn),
  quantity: entry.quantity && toMoneyString(entry.quantity),
  part: entry.part,
  whole: entry.whole,
  proofUrl: entry.proofUrl,
  note: entry.note,
  status: entry.status,
  decidedAt: entry.decidedAt,
  decisionReason: entry.decisionReason,
  createdAt: entry.createdAt,
})

/** Waiting and accepted results, by line. One query, however many scorecards there are. */
export async function openEntriesByLine(scorecardIds: string[]): Promise<Map<string, CountableEntry[]>> {
  const rows = await prisma.kpiEntry.findMany({
    where: { line: { scorecardId: { in: scorecardIds } }, status: { not: "REFUSED" } },
    select: { lineId: true, checkpointId: true, status: true, doneOn: true, quantity: true, part: true, whole: true },
  })
  const byLine = new Map<string, CountableEntry[]>()
  for (const row of rows) byLine.set(row.lineId, [...(byLine.get(row.lineId) ?? []), row])
  return byLine
}

export async function listEntries(scorecardId: string, lineId: string, actor: AccessTokenPayload) {
  const card = await visibleScorecard(scorecardId, actor)
  if (!card.lines.some((line) => line.id === lineId)) throw new AppError(404, LINE_NOT_FOUND)
  const entries = await prisma.kpiEntry.findMany({ where: { lineId }, orderBy: [{ doneOn: "desc" }, { createdAt: "desc" }] })
  return { entries: entries.map(present) }
}

async function lockCard(tx: Tx, id: string): Promise<FullScorecard> {
  await lockRow(tx, "KpiScorecard", id)
  const card = await tx.kpiScorecard.findUnique({ where: { id }, include: full })
  if (!card) throw new AppError(404, NOT_FOUND)
  return card
}

/** The numbers this type of KPI needs, and nothing left over from another type. */
function amountsFor(line: FullLine, body: NewEntryBody) {
  if (line.kind === "COUNT") {
    if (!body.quantity) throw new AppError(400, `Write how many ${line.unit} you did.`)
    if (dec(body.quantity).lessThanOrEqualTo(0)) throw new AppError(400, "The number must be more than 0.")
    return { quantity: body.quantity }
  }
  if (line.kind === "RATE") {
    if (body.part == null || body.whole == null) throw new AppError(400, "Write both numbers, such as 18 of 20.")
    if (body.whole === 0) throw new AppError(400, "The second number must be more than 0.")
    if (body.part > body.whole) throw new AppError(400, "The first number cannot be more than the second one.")
    return { part: body.part, whole: body.whole }
  }
  if (!line.checkpoints.some((point) => point.id === body.checkpointId)) {
    throw new AppError(400, "Choose which due date you finished.")
  }
  return { checkpointId: body.checkpointId }
}

function checkDay(doneOn: Date, line: FullLine, period: FullScorecard["period"], today: Date): void {
  if (doneOn > today) throw new AppError(400, "The day you did it cannot be in the future.")
  // Late work can be finished after the period. Its marks go down for that.
  const tooLate = line.kind !== "DELIVERABLE" && doneOn > period.endsOn
  if (doneOn < period.startsOn || tooLate) {
    throw new AppError(
      400,
      `${longDate(doneOn)} is outside the KPI period. Choose a day from ${longDate(period.startsOn)} to ${longDate(period.endsOn)}.`
    )
  }
}

/** One due date has at most one result that is waiting or accepted. */
async function assertDateFree(tx: Tx, checkpointId: string | null | undefined, exceptId?: string): Promise<void> {
  if (!checkpointId) return
  const other = await tx.kpiEntry.findFirst({ where: { checkpointId, status: { not: "REFUSED" }, id: { not: exceptId } } })
  if (!other) return
  throw new AppError(
    409,
    other.status === "WAITING"
      ? "A result for this due date is already waiting for HR. Take it back first if you want to change it."
      : "HR already accepted a result for this due date."
  )
}

export async function addEntry(scorecardId: string, body: NewEntryBody, actor: AccessTokenPayload, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const card = await lockCard(tx, scorecardId)
    if (card.employeeId !== (await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "You can add results only to your own KPI.")
    }
    if (card.status !== "ACTIVE") throw new AppError(403, "Your KPI targets are not ready yet. You can add results when they are started.")
    const line = card.lines.find((l) => l.id === body.lineId)
    if (!line) throw new AppError(404, LINE_NOT_FOUND)
    if (line.metricKey) throw new AppError(400, "The app counts this KPI by itself. You do not need to add results.")

    const amounts = amountsFor(line, body)
    const doneOn = parseDateOnly(body.doneOn)
    checkDay(doneOn, line, card.period, officeDateOf(now))
    await assertDateFree(tx, amounts.checkpointId)

    const entry = await tx.kpiEntry.create({
      data: { lineId: line.id, ...amounts, doneOn, proofUrl: body.proofUrl, note: body.note || null, createdBy: actor.sub },
    })
    await writeAudit(tx, {
      entity: "KPI_ENTRY", entityId: entry.id, action: "CREATE", changedBy: actor.sub,
      after: { ...present(entry), lineId: line.id, scorecardId },
    })
    await emitEvent(tx, {
      type: "kpi.result.added", actorUserId: actor.sub, entity: "KPI_ENTRY", entityId: entry.id,
      targetRoles: ["HR_ADMIN", "SUPER_ADMIN"],
      title: `${card.employee.fullName} added a KPI result`, meta: line.title, href: `/kpi/${card.id}`,
    })
    return present(entry)
  })
}

/** Finds the result's scorecard, holds it, then reads the result again. */
async function lockEntry(tx: Tx, id: string) {
  const found = await tx.kpiEntry.findUnique({ where: { id }, select: { line: { select: { scorecardId: true } } } })
  if (!found) throw new AppError(404, ENTRY_NOT_FOUND)
  const card = await lockCard(tx, found.line.scorecardId)
  const entry = await tx.kpiEntry.findUnique({ where: { id } })
  const line = card.lines.find((l) => l.id === entry?.lineId)
  if (!entry || !line) throw new AppError(404, ENTRY_NOT_FOUND)
  return { card, line, entry }
}

export async function decideEntry(id: string, body: DecideEntryBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const { card, line, entry } = await lockEntry(tx, id)
    if (card.employeeId === (await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "You cannot check your own KPI results. Ask another HR Admin or the Super Admin.")
    }
    if (entry.status !== body.from) {
      throw new AppError(409, "Somebody already changed this result. Refresh the page to see it.")
    }
    if (body.to === body.from) throw new AppError(400, "This result already has that decision.")
    if (!body.reason && (body.to === "REFUSED" || body.from !== "WAITING")) {
      throw new AppError(400, "Write a reason. The person can read it.")
    }
    if (body.to === "ACCEPTED") await assertDateFree(tx, entry.checkpointId, entry.id)

    const saved = await tx.kpiEntry.update({
      where: { id },
      data: { status: body.to, decidedBy: actor.sub, decidedAt: new Date(), decisionReason: body.reason || null },
    })
    const accepted = body.to === "ACCEPTED"
    await writeAudit(tx, {
      entity: "KPI_ENTRY", entityId: id, action: accepted ? "APPROVE" : "REJECT", changedBy: actor.sub,
      before: { status: entry.status }, after: { status: saved.status }, note: body.reason,
    })
    await emitEvent(tx, {
      type: accepted ? "kpi.result.accepted" : "kpi.result.refused",
      severity: accepted ? "INFO" : "WARNING",
      actorUserId: actor.sub, entity: "KPI_ENTRY", entityId: id,
      subjectEmployeeId: card.employeeId,
      // `/kpi` is the reader's own page, so a manager would open the wrong one.
      managerEmployeeId: null,
      title: accepted ? "HR accepted your KPI result" : "HR refused your KPI result",
      meta: accepted ? line.title : `${line.title}: ${body.reason}`,
      href: "/kpi",
    })
    return present(saved)
  })
}

export async function removeEntry(id: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const { card, line, entry } = await lockEntry(tx, id)
    if (card.employeeId !== (await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "You can take back only your own results.")
    }
    if (entry.status !== "WAITING") {
      throw new AppError(409, "HR already checked this result, so you cannot take it back. Ask HR to change it.")
    }
    await tx.kpiEntry.delete({ where: { id } })
    // Its notice to HR would point at nothing.
    await tx.notification.deleteMany({ where: { entity: "KPI_ENTRY", entityId: id } })
    await writeAudit(tx, {
      entity: "KPI_ENTRY", entityId: id, action: "DELETE", changedBy: actor.sub,
      before: { ...present(entry), lineId: line.id, scorecardId: card.id },
    })
  })
}
