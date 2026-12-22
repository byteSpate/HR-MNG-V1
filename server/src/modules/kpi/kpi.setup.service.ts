/** HR writes one person's targets, then starts them. See kpi.access.ts for who may. */

import prisma from "../../config/prisma"
import { Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { writeAudit } from "../../utils/audit"
import { formatDateOnly, longDate, parseDateOnly } from "../../utils/dates"
import { requireRevision } from "../../utils/revision"
import { lockRow } from "../../utils/row-lock"
import type { AccessTokenPayload } from "../auth/auth.types"
import { sum, toMoneyString } from "../payroll/payroll.money"
import { employeeIdFor } from "../sales/sales.access"
import { assertNotOwn } from "./kpi.access"
import { checkLines, checkReadyToStart } from "./kpi.lines"
import { findMetric } from "./kpi.metrics"
import { lockPeriod, presentPeriod } from "./kpi.period.service"
import type { CreateScorecardBody, LineInput, SaveLinesBody } from "./kpi.validators"

type Tx = Prisma.TransactionClient

const employeeSelect = { select: { id: true, fullName: true, employeeCode: true, designation: true } } as const

const full = {
  period: true,
  employee: employeeSelect,
  lines: { orderBy: { position: "asc" }, include: { checkpoints: { orderBy: [{ dueOn: "asc" }, { id: "asc" }] } } },
} satisfies Prisma.KpiScorecardInclude

type FullScorecard = Prisma.KpiScorecardGetPayload<{ include: typeof full }>
type FullLine = FullScorecard["lines"][number]

const twoPlaces = (value: Prisma.Decimal | null) => (value === null ? null : toMoneyString(value))

const presentLine = (line: FullLine) => ({
  id: line.id,
  title: line.title,
  description: line.description,
  kind: line.kind,
  unit: line.unit,
  target: twoPlaces(line.target),
  marks: toMoneyString(line.marks),
  metricKey: line.metricKey,
  metricVersion: line.metricVersion,
  checkpoints: line.checkpoints.map((point) => ({
    id: point.id,
    label: point.label,
    dueOn: formatDateOnly(point.dueOn),
    planned: twoPlaces(point.planned),
    marks: twoPlaces(point.marks),
  })),
})

const totalMarks = (lines: ReadonlyArray<{ marks: Prisma.Decimal }>) => toMoneyString(sum(lines.map((line) => line.marks)))

const presentScorecard = (card: FullScorecard) => ({
  id: card.id,
  status: card.status,
  revision: card.revision,
  startedAt: card.startedAt,
  period: presentPeriod(card.period),
  employee: card.employee,
  totalMarks: totalMarks(card.lines),
  lines: card.lines.map(presentLine),
})

const NOT_FOUND = "We could not find this scorecard."

/** Locks the scorecard, reads it again, and refuses the person it belongs to. */
async function lockForWrite(tx: Tx, id: string, actor: AccessTokenPayload): Promise<FullScorecard> {
  await lockRow(tx, "KpiScorecard", id)
  const card = await tx.kpiScorecard.findUnique({ where: { id }, include: full })
  if (!card) throw new AppError(404, NOT_FOUND)
  assertNotOwn(await employeeIdFor(actor, tx as typeof prisma), card.employeeId)
  return card
}

export async function listScorecards(periodId: string, actor: AccessTokenPayload) {
  const own = await employeeIdFor(actor)
  const rows = await prisma.kpiScorecard.findMany({
    // Nobody sees their own targets before they are started, HR included.
    where: { periodId, ...(own ? { NOT: { employeeId: own, status: "DRAFT" } } : {}) },
    include: { employee: employeeSelect, lines: { select: { marks: true } } },
    orderBy: [{ employee: { fullName: "asc" } }, { id: "asc" }],
  })
  return rows.map((row) => ({
    id: row.id,
    status: row.status,
    employee: row.employee,
    lineCount: row.lines.length,
    totalMarks: totalMarks(row.lines),
  }))
}

export async function getScorecard(id: string, actor: AccessTokenPayload) {
  const card = await prisma.kpiScorecard.findUnique({ where: { id }, include: full })
  if (!card) throw new AppError(404, NOT_FOUND)
  if (card.status === "DRAFT" && card.employeeId === (await employeeIdFor(actor))) {
    throw new AppError(403, "Your KPI targets are not ready yet. You can see them when they are started.")
  }
  return presentScorecard(card)
}

export async function createScorecard(body: CreateScorecardBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const period = await lockPeriod(tx, body.periodId)
    await lockRow(tx, "Employee", body.employeeId)
    const employee = await tx.employee.findUnique({ where: { id: body.employeeId } })
    if (!employee) throw new AppError(404, "We could not find this employee.")
    assertNotOwn(await employeeIdFor(actor, tx as typeof prisma), employee.id)

    const hasLeft = employee.employmentStatus === "RESIGNED" || employee.employmentStatus === "TERMINATED"
    if (employee.lastWorkingDay ? employee.lastWorkingDay < period.startsOn : hasLeft) {
      throw new AppError(400, `${employee.fullName} left before this KPI period. Choose another person.`)
    }
    if (employee.joiningDate > period.endsOn) {
      throw new AppError(400, `${employee.fullName} joins after this KPI period ends. Choose a later period.`)
    }

    const other = await tx.kpiScorecard.findFirst({
      where: { employeeId: employee.id, period: { startsOn: { lte: period.endsOn }, endsOn: { gte: period.startsOn } } },
      include: { period: true },
    })
    if (other) {
      const { name, startsOn, endsOn } = other.period
      throw new AppError(
        409,
        `${employee.fullName} already has a scorecard for "${name}", from ${longDate(startsOn)} to ${longDate(endsOn)}. One person cannot have two at the same time.`
      )
    }

    const card = await tx.kpiScorecard.create({
      data: { periodId: period.id, employeeId: employee.id, createdBy: actor.sub },
      include: full,
    })
    await writeAudit(tx, {
      entity: "KPI_SCORECARD",
      entityId: card.id,
      action: "CREATE",
      changedBy: actor.sub,
      after: { periodId: period.id, employeeId: employee.id },
    })
    return presentScorecard(card)
  })
}

/** A line or a due date may only be edited where it already lives, and only once in a save. */
function assertKnownIds(lines: readonly LineInput[], current: readonly FullLine[]): void {
  const known = new Map(current.map((line) => [line.id, new Set(line.checkpoints.map((point) => point.id))]))
  const seen = new Set<string>()
  const use = (id: string, isKnown: boolean) => {
    if (!isKnown || seen.has(id)) {
      throw new AppError(400, "One of these KPIs does not belong to this scorecard. Refresh the page and try again.")
    }
    seen.add(id)
  }
  for (const line of lines) {
    if (line.id) use(line.id, known.has(line.id))
    for (const point of line.checkpoints) {
      if (point.id) use(point.id, !!line.id && !!known.get(line.id)?.has(point.id))
    }
  }
}

const checkpointData = (point: LineInput["checkpoints"][number]) => ({
  label: point.label,
  dueOn: parseDateOnly(point.dueOn),
  planned: point.planned ?? null,
  marks: point.marks ?? null,
})

function lineData(line: LineInput, position: number, previous?: FullLine) {
  const metricKey = line.metricKey ?? null
  return {
    position,
    title: line.title,
    description: line.description || null,
    kind: line.kind,
    unit: line.kind === "RATE" ? "%" : line.kind === "DELIVERABLE" ? null : line.unit!,
    target: line.target ?? null,
    marks: line.marks,
    metricKey,
    // A line keeps the rule it was set with until HR picks another metric.
    metricVersion:
      metricKey === null ? null : previous?.metricKey === metricKey ? previous.metricVersion : findMetric(metricKey)!.version,
  }
}

/**
 * Saves the whole list of lines. Lines and due dates that stay keep their id,
 * because results are attached to them.
 */
export async function saveLines(id: string, body: SaveLinesBody, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const card = await lockForWrite(tx, id, actor)
    requireRevision(String(card.revision), String(body.revision), "scorecard")
    if (card.status === "ACTIVE" && !body.reason) {
      throw new AppError(400, "This scorecard is already started. Write a reason for the change.")
    }
    assertKnownIds(body.lines, card.lines)
    checkLines(body.lines, card.period)
    if (card.status === "ACTIVE") checkReadyToStart(body.lines)

    const keptLines = body.lines.flatMap((line) => (line.id ? [line.id] : []))
    await tx.kpiLine.deleteMany({ where: { scorecardId: id, id: { notIn: keptLines } } })

    for (const [position, line] of body.lines.entries()) {
      const added = line.checkpoints.filter((point) => !point.id).map(checkpointData)
      if (!line.id) {
        await tx.kpiLine.create({ data: { scorecardId: id, ...lineData(line, position), checkpoints: { create: added } } })
        continue
      }
      const kept = line.checkpoints.filter((point) => point.id)
      await tx.kpiLine.update({
        where: { id: line.id },
        data: {
          ...lineData(line, position, card.lines.find((old) => old.id === line.id)),
          checkpoints: {
            deleteMany: { id: { notIn: kept.map((point) => point.id!) } },
            update: kept.map((point) => ({ where: { id: point.id! }, data: checkpointData(point) })),
            create: added,
          },
        },
      })
    }

    const saved = await tx.kpiScorecard.update({ where: { id }, data: { revision: { increment: 1 } }, include: full })
    await writeAudit(tx, {
      entity: "KPI_SCORECARD",
      entityId: id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: { lines: card.lines.map(presentLine) },
      after: { lines: saved.lines.map(presentLine) },
      note: body.reason,
    })
    return presentScorecard(saved)
  })
}

export async function startScorecard(id: string, revision: number, actor: AccessTokenPayload) {
  return prisma.$transaction(async (tx) => {
    const card = await lockForWrite(tx, id, actor)
    if (card.status !== "DRAFT") throw new AppError(409, "This scorecard is already started.")
    requireRevision(String(card.revision), String(revision), "scorecard")
    checkReadyToStart(card.lines)
    const started = await tx.kpiScorecard.update({
      where: { id },
      data: { status: "ACTIVE", startedAt: new Date(), startedBy: actor.sub, revision: { increment: 1 } },
      include: full,
    })
    await writeAudit(tx, {
      entity: "KPI_SCORECARD",
      entityId: id,
      action: "START",
      changedBy: actor.sub,
      before: { status: "DRAFT" },
      after: { status: "ACTIVE" },
    })
    return presentScorecard(started)
  })
}

export async function deleteScorecard(id: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const card = await lockForWrite(tx, id, actor)
    if (card.status !== "DRAFT") {
      throw new AppError(409, "This scorecard is already started, so it cannot be deleted. You can change its KPIs.")
    }
    await tx.kpiScorecard.delete({ where: { id } })
    await writeAudit(tx, {
      entity: "KPI_SCORECARD",
      entityId: id,
      action: "DELETE",
      changedBy: actor.sub,
      before: { periodId: card.periodId, employeeId: card.employeeId, lines: card.lines.map(presentLine) },
    })
  })
}
