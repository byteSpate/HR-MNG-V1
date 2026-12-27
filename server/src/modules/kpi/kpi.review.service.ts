/**
 * The monthly check and the final score. Both save a copy that never changes.
 * HR and Super Admin make them, never for themselves. While a score is final
 * the scorecard is locked, and only a Super Admin can open it again.
 */

import prisma from "../../config/prisma"
import { Role, type KpiReview, type Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { writeAudit } from "../../utils/audit"
import { addDays, formatDateOnly, longDate, parseDateOnly } from "../../utils/dates"
import { officeDateOf } from "../attendance/attendance.time"
import type { AccessTokenPayload } from "../auth/auth.types"
import { emitEvent } from "../event/event.emit"
import { dec } from "../payroll/payroll.money"
import { employeeIdFor } from "../sales/sales.access"
import { assertNotFinal, isKpiAdmin, lockCard, ownHref, visibleScorecard } from "./kpi.access"
import { ratingOf } from "./kpi.calc"
import { confirmNone, isUnmeasured, presentScore, type Measured } from "./kpi.measure"
import { kpiMonths, type KpiMonth } from "./kpi.period"
import type { FullScorecard } from "./kpi.present"
import {
  atMonthEnd,
  loadSources,
  measureCard,
  presentReview,
  snapshotFrom,
  snapshotOf,
  waitingIn,
  type CardSources,
} from "./kpi.snapshot"
import type { CheckMonthBody, FinalBody, ReplyBody } from "./kpi.validators"

type Tx = Prisma.TransactionClient

const REVIEW_NOT_FOUND = "We could not find this KPI check. Refresh the page and try again."
/** A month is checked by this day of the next month. */
const CHECK_BY_DAY = 5

const firstDay = (month: string) => parseDateOnly(`${month}-01`)
const monthLabel = (month: string) => longDate(firstDay(month)).replace(/^1 /, "")
const monthsOf = (card: FullScorecard) => kpiMonths(formatDateOnly(card.period.startsOn), formatDateOnly(card.period.endsOn))
const isOver = (lastDay: string, now: Date) => parseDateOnly(lastDay) < officeDateOf(now)
const keyOf = (review: Pick<KpiReview, "month">) => formatDateOnly(review.month).slice(0, 7)

const waitingText = (count: number) =>
  `${count} ${count === 1 ? "result is" : "results are"} still waiting for HR. Accept or refuse ${count === 1 ? "it" : "them"} first.`

/** The highest version is the one that counts. */
function latestByMonth(reviews: readonly KpiReview[]): Map<string, KpiReview> {
  const latest = new Map<string, KpiReview>()
  for (const review of reviews) {
    if (review.kind === "MONTHLY" && review.version > (latest.get(keyOf(review))?.version ?? 0)) latest.set(keyOf(review), review)
  }
  return latest
}

function assertSameScore(measured: readonly Measured[], seen: string): void {
  const { earned } = presentScore(measured)
  if (!dec(earned).equals(dec(seen))) {
    throw new AppError(409, `The score changed while you were reading. It is ${dec(earned)} now. Look at it again, then save.`)
  }
}

export async function listReviews(scorecardId: string, actor: AccessTokenPayload, now = new Date()) {
  const card = await visibleScorecard(scorecardId, actor)
  const [sources, reviews, own] = await Promise.all([
    loadSources(card, now),
    prisma.kpiReview.findMany({ where: { scorecardId }, orderBy: [{ createdAt: "desc" }, { version: "desc" }] }),
    employeeIdFor(actor),
  ])
  const isOwn = own === card.employeeId
  const latest = latestByMonth(reviews)
  const live = measureCard(card, sources)

  return {
    months: monthsOf(card).map((month) => {
      const isFinished = isOver(month.to, now)
      const measured = isFinished ? measureCard(card, atMonthEnd(sources, month)) : null
      const score = measured && presentScore(measured)
      const saved = latest.get(month.month)
      return {
        ...month,
        isFinished,
        checkBy: formatDateOnly(addDays(firstDayAfter(month.month), CHECK_BY_DAY - 1)),
        waitingCount: measured ? waitingIn(measured) : 0,
        /** What a check would save now. Null until the month is over. */
        score,
        latest: saved ? presentReview(saved) : null,
        /** The numbers moved after the last check. */
        changed: !!saved && !!score && !(saved.score.equals(score.earned) && saved.measuredMarks.equals(score.measuredMarks)),
      }
    }),
    final: {
      isPeriodOver: isOver(formatDateOnly(card.period.endsOn), now),
      score: presentScore(live),
      waitingCount: waitingIn(live),
      noResultLines: noResultLines(card, live),
      saved: presentCurrentFinal(reviews),
    },
    history: reviews.map(presentReview),
    canReview: isKpiAdmin(actor) && !isOwn && card.status === "ACTIVE" && !card.finalizedAt,
    canReopen: actor.role === Role.SUPER_ADMIN && !isOwn && !!card.finalizedAt,
    canReply: isOwn,
  }
}

function presentCurrentFinal(reviews: readonly KpiReview[]) {
  const current = reviews.find((review) => review.kind === "FINAL" && !review.reopenedAt)
  return current ? presentReview(current) : null
}

const firstDayAfter = (month: string) => {
  const first = firstDay(month)
  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1))
}

const noResultLines = (card: FullScorecard, measured: readonly Measured[]) =>
  card.lines.flatMap((line, i) => (isUnmeasured(measured[i]) ? [{ id: line.id, title: line.title, marks: line.marks.toFixed(2) }] : []))

/** Holds the scorecard and refuses anybody who may not check it. */
async function lockForReview(tx: Tx, id: string, actor: AccessTokenPayload): Promise<FullScorecard> {
  const card = await lockCard(tx, id)
  if (card.employeeId === (await employeeIdFor(actor, tx as typeof prisma))) {
    throw new AppError(403, "You cannot check your own KPI. Ask another HR Admin or the Super Admin.")
  }
  if (card.status !== "ACTIVE") throw new AppError(409, "This scorecard is not started yet.")
  assertNotFinal(card)
  return card
}

const nameOf = async (tx: Tx, actor: AccessTokenPayload) =>
  (await tx.employee.findUnique({ where: { userId: actor.sub }, select: { fullName: true } }))?.fullName ??
  (actor.role === Role.SUPER_ADMIN ? "Super Admin" : "HR Admin")

interface NewReview {
  kind: "MONTHLY" | "FINAL"
  month: string
  version: number
  measured: Measured[]
  sources: CardSources
  comment?: string | null
  reason?: string | null
}

async function saveReview(tx: Tx, card: FullScorecard, input: NewReview, actor: AccessTokenPayload) {
  const { reportingManager } = await tx.employee.findUniqueOrThrow({
    where: { id: card.employeeId },
    select: { reportingManager: { select: { fullName: true } } },
  })
  const snapshot = snapshotOf(card, input.measured, input.sources, reportingManager?.fullName ?? null)
  const review = await tx.kpiReview.create({
    data: {
      scorecardId: card.id,
      kind: input.kind,
      month: firstDay(input.month),
      version: input.version,
      score: snapshot.score.earned,
      measuredMarks: snapshot.score.measuredMarks,
      rating: input.kind === "FINAL" ? ratingOf(snapshot.score.earned) : null,
      snapshot: snapshot as unknown as Prisma.InputJsonValue,
      comment: input.comment || null,
      reason: input.reason || null,
      reviewedBy: actor.sub,
      reviewerName: await nameOf(tx, actor),
    },
  })
  const { id, score, rating } = presentReview(review)
  await writeAudit(tx, {
    entity: "KPI_REVIEW", entityId: id, action: "CREATE", changedBy: actor.sub,
    after: { scorecardId: card.id, kind: input.kind, month: input.month, version: input.version, score, rating },
    note: input.reason,
  })
  return presentReview(review)
}

const tellPerson = async (
  tx: Tx,
  card: FullScorecard,
  actor: AccessTokenPayload,
  event: { type: "kpi.month.checked" | "kpi.final.saved" | "kpi.final.reopened"; title: string; meta: string }
) =>
  emitEvent(tx, {
    ...event, actorUserId: actor.sub, entity: "KPI_SCORECARD", entityId: card.id,
    subjectEmployeeId: card.employeeId,
    // The link is for the person, so a manager would open the wrong page.
    managerEmployeeId: null,
    href: await ownHref(tx, card),
  })

function findMonth(card: FullScorecard, wanted: string): KpiMonth {
  const month = monthsOf(card).find((m) => m.month === wanted)
  if (!month) throw new AppError(400, `${monthLabel(wanted)} is not in this KPI period.`)
  return month
}

export async function checkMonth(scorecardId: string, body: CheckMonthBody, actor: AccessTokenPayload, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const card = await lockForReview(tx, scorecardId, actor)
    const month = findMonth(card, body.month)
    const label = monthLabel(month.month)
    if (!isOver(month.to, now)) {
      throw new AppError(409, `${label} is not finished yet. You can check it after ${longDate(parseDateOnly(month.to))}.`)
    }
    const latest = await tx.kpiReview.findFirst({
      where: { scorecardId, kind: "MONTHLY", month: firstDay(month.month) },
      orderBy: { version: "desc" },
    })
    if (latest && !body.reason) {
      throw new AppError(409, `${label} is already checked. To check it again, write a reason.`)
    }
    const sources = atMonthEnd(await loadSources(card, now, tx), month)
    const measured = measureCard(card, sources)
    const waiting = waitingIn(measured)
    if (waiting > 0) throw new AppError(409, waitingText(waiting))
    assertSameScore(measured, body.seenScore)

    const saved = await saveReview(
      tx, card,
      { kind: "MONTHLY", month: month.month, version: (latest?.version ?? 0) + 1, measured, sources, comment: body.comment, reason: latest ? body.reason : null },
      actor
    )
    await tellPerson(tx, card, actor, {
      type: "kpi.month.checked", title: `HR checked your KPI for ${label}`, meta: "Open it to see your marks.",
    })
    return saved
  })
}

export async function makeFinal(scorecardId: string, body: FinalBody, actor: AccessTokenPayload, now = new Date()) {
  return prisma.$transaction(async (tx) => {
    const card = await lockForReview(tx, scorecardId, actor)
    if (!isOver(formatDateOnly(card.period.endsOn), now)) {
      throw new AppError(409, `This period is not finished yet. You can save the final score after ${longDate(card.period.endsOn)}.`)
    }
    const months = monthsOf(card)
    const reviews = await tx.kpiReview.findMany({ where: { scorecardId } })
    const checked = latestByMonth(reviews)
    const unchecked = months.filter((month) => !checked.has(month.month)).map((month) => monthLabel(month.month))
    if (unchecked.length > 0) throw new AppError(409, `Check every month first. Not checked yet: ${unchecked.join(", ")}.`)

    const sources = await loadSources(card, now, tx)
    const live = measureCard(card, sources)
    const waiting = waitingIn(live)
    if (waiting > 0) throw new AppError(409, waitingText(waiting))

    // HR says that a KPI without a result is really zero. The app never decides that.
    const missing = noResultLines(card, live)
    const confirmed = new Set(body.noResultLineIds)
    if (missing.length !== confirmed.size || missing.some((line) => !confirmed.has(line.id))) {
      throw new AppError(
        409,
        missing.length === 0
          ? "Every KPI has a result now. Refresh the page and look at the score again."
          : `These KPIs have no result: ${missing.map((line) => line.title).join(", ")}. Confirm that they get 0 marks.`
      )
    }
    const measured = live.map((line) => (isUnmeasured(line) ? confirmNone(line) : line))
    assertSameScore(measured, body.seenScore)

    const version = reviews.filter((review) => review.kind === "FINAL").length + 1
    const month = months[months.length - 1].month
    const saved = await saveReview(tx, card, { kind: "FINAL", month, version, measured, sources, comment: body.comment }, actor)
    await tx.kpiScorecard.update({ where: { id: card.id }, data: { finalizedAt: now, revision: { increment: 1 } } })
    await tellPerson(tx, card, actor, {
      type: "kpi.final.saved", title: `Your final KPI score for ${card.period.name} is ready`, meta: "Read it and say if you agree.",
    })
    return saved
  })
}

export async function reopenFinal(scorecardId: string, reason: string, actor: AccessTokenPayload) {
  await prisma.$transaction(async (tx) => {
    const card = await lockCard(tx, scorecardId)
    if (card.employeeId === (await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "You cannot open your own final score again. Ask another Super Admin.")
    }
    const review = await tx.kpiReview.findFirst({ where: { scorecardId, kind: "FINAL", reopenedAt: null } })
    if (!card.finalizedAt || !review) throw new AppError(409, "This score is not final, so there is nothing to open again.")
    await tx.kpiReview.update({ where: { id: review.id }, data: { reopenedAt: new Date(), reopenedBy: actor.sub, reopenReason: reason } })
    await tx.kpiScorecard.update({ where: { id: card.id }, data: { finalizedAt: null, revision: { increment: 1 } } })
    await writeAudit(tx, { entity: "KPI_REVIEW", entityId: review.id, action: "REOPEN", changedBy: actor.sub, note: reason })
    await tellPerson(tx, card, actor, {
      type: "kpi.final.reopened", title: "Your final KPI score was opened again", meta: reason,
    })
  })
}

export async function getReview(id: string, actor: AccessTokenPayload) {
  const review = await prisma.kpiReview.findUnique({ where: { id } })
  if (!review) throw new AppError(404, REVIEW_NOT_FOUND)
  await visibleScorecard(review.scorecardId, actor)
  // The records stay on the server: they can hold the price of a deal, which a manager may not see.
  const { evidence: _private, ...snapshot } = snapshotFrom(review)
  return { ...presentReview(review), snapshot }
}

export async function replyToReview(id: string, body: ReplyBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const found = await tx.kpiReview.findUnique({ where: { id }, select: { scorecardId: true } })
    if (!found) throw new AppError(404, REVIEW_NOT_FOUND)
    const card = await lockCard(tx, found.scorecardId)
    if (card.employeeId !== (await employeeIdFor(actor, tx as typeof prisma))) {
      throw new AppError(403, "Only the person on the scorecard can answer.")
    }
    const review = await tx.kpiReview.findUniqueOrThrow({ where: { id } })
    const newer = await tx.kpiReview.count({
      where: { scorecardId: card.id, kind: review.kind, month: review.month, version: { gt: review.version } },
    })
    if (newer > 0 || review.reopenedAt) throw new AppError(409, "This is an old version. Refresh the page to see the new one.")
    if (review.repliedAt) throw new AppError(409, "You already answered this one.")
    if (!body.agreed && !body.reply) throw new AppError(400, "Write what you do not agree with, so HR can look at it.")

    const saved = await tx.kpiReview.update({
      where: { id },
      data: { agreed: body.agreed, reply: body.reply || null, repliedAt: new Date() },
    })
    await writeAudit(tx, {
      entity: "KPI_REVIEW", entityId: id, action: "ACKNOWLEDGE", changedBy: actor.sub,
      after: { agreed: body.agreed }, note: body.reply,
    })
    await emitEvent(tx, {
      type: "kpi.review.answered", severity: body.agreed ? "INFO" : "WARNING", actorUserId: actor.sub,
      entity: "KPI_SCORECARD", entityId: card.id, targetRoles: ["HR_ADMIN", "SUPER_ADMIN"],
      title: `${card.employee.fullName} ${body.agreed ? "agrees" : "does not agree"} with a KPI score`,
      meta: body.reply || monthLabel(keyOf(review)), href: `/kpi/${card.id}`,
    })
    return presentReview(saved)
  })
}
