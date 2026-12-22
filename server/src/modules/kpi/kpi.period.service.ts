import prisma from "../../config/prisma"
import type { KpiPeriod, Prisma } from "../../generated/prisma/client"
import { AppError } from "../../middleware/errorHandler"
import { writeAudit } from "../../utils/audit"
import { formatDateOnly, parseDateOnly } from "../../utils/dates"
import { lockRow } from "../../utils/row-lock"
import type { AccessTokenPayload } from "../auth/auth.types"
import { kpiPeriod, type KpiPeriodRange } from "./kpi.period"
import type { PeriodBody } from "./kpi.validators"

export const presentPeriod = (period: KpiPeriod) => ({
  id: period.id,
  name: period.name,
  from: formatDateOnly(period.startsOn),
  to: formatDateOnly(period.endsOn),
})

/** The exact moments a saved period starts and ends, in Dhaka time. */
export const rangeOf = (period: Pick<KpiPeriod, "startsOn" | "endsOn">): KpiPeriodRange =>
  kpiPeriod(formatDateOnly(period.startsOn), formatDateOnly(period.endsOn))

const withCount = { _count: { select: { scorecards: true } } } as const

const present = ({ _count, ...period }: KpiPeriod & { _count: { scorecards: number } }) => ({
  ...presentPeriod(period),
  scorecardCount: _count.scorecards,
})

async function assertNameFree(tx: Prisma.TransactionClient, name: string, exceptId?: string): Promise<void> {
  const used = await tx.kpiPeriod.findFirst({ where: { name, id: { not: exceptId } }, select: { id: true } })
  if (used) throw new AppError(409, `There is already a KPI period named "${name}". Use another name.`)
}

/** Holds the period until the transaction ends, so its dates cannot move under a new scorecard. */
export async function lockPeriod(tx: Prisma.TransactionClient, id: string) {
  await lockRow(tx, "KpiPeriod", id)
  const period = await tx.kpiPeriod.findUnique({ where: { id }, include: withCount })
  if (!period) throw new AppError(404, "We could not find this KPI period.")
  return period
}

export async function listPeriods() {
  const rows = await prisma.kpiPeriod.findMany({ include: withCount, orderBy: [{ startsOn: "desc" }, { name: "asc" }] })
  return rows.map(present)
}

export async function createPeriod(body: PeriodBody, actor: AccessTokenPayload) {
  kpiPeriod(body.from, body.to)
  return prisma.$transaction(async (tx) => {
    await assertNameFree(tx, body.name)
    const period = await tx.kpiPeriod.create({
      data: { name: body.name, startsOn: parseDateOnly(body.from), endsOn: parseDateOnly(body.to), createdBy: actor.sub },
      include: withCount,
    })
    await writeAudit(tx, { entity: "KPI_PERIOD", entityId: period.id, action: "CREATE", changedBy: actor.sub, after: { ...body } })
    return present(period)
  })
}

export async function updatePeriod(id: string, body: PeriodBody, actor: AccessTokenPayload) {
  kpiPeriod(body.from, body.to)
  return prisma.$transaction(async (tx) => {
    const current = await lockPeriod(tx, id)
    const before = present(current)
    if ((before.from !== body.from || before.to !== body.to) && before.scorecardCount > 0) {
      throw new AppError(409, "The dates cannot change, because people already have scorecards in this period. You can change the name.")
    }
    await assertNameFree(tx, body.name, id)
    const period = await tx.kpiPeriod.update({
      where: { id },
      data: { name: body.name, startsOn: parseDateOnly(body.from), endsOn: parseDateOnly(body.to) },
      include: withCount,
    })
    await writeAudit(tx, {
      entity: "KPI_PERIOD",
      entityId: id,
      action: "UPDATE",
      changedBy: actor.sub,
      before: { name: before.name, from: before.from, to: before.to },
      after: { ...body },
    })
    return present(period)
  })
}

export async function deletePeriod(id: string, actor: AccessTokenPayload): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const period = present(await lockPeriod(tx, id))
    if (period.scorecardCount > 0) {
      throw new AppError(409, "This period has scorecards, so it cannot be deleted.")
    }
    await tx.kpiPeriod.delete({ where: { id } })
    await writeAudit(tx, {
      entity: "KPI_PERIOD",
      entityId: id,
      action: "DELETE",
      changedBy: actor.sub,
      before: { name: period.name, from: period.from, to: period.to },
    })
  })
}
