import prisma from "../../config/prisma"
import type { OpportunityStatus, Prisma, SalesStage } from "../../generated/prisma/client"
import { dec, toMoneyString, ZERO } from "../payroll/payroll.money"
import { NETWORKING_SALES_STAGES, SOFTWARE_SALES_STAGES } from "./sales.stages"

/**
 * The forecast (owner, 2026-12-20): how sure an ongoing Opportunity is, read
 * from its sales stage and never stored. Stages 1 to 4 are Pipeline, 5 to 7
 * Best Case, 8 to 10 Commit. The Funnel and the Opportunities page both read it
 * from here, so they cannot disagree.
 */
export const FORECAST_KEYS = ["PIPELINE", "BEST_CASE", "COMMIT", "NOT_SET"] as const
export type ForecastKey = (typeof FORECAST_KEYS)[number]

/** First and one-past-last index in a track's list of ten. */
const RANGE: Record<Exclude<ForecastKey, "NOT_SET">, readonly [number, number]> = {
  PIPELINE: [0, 4],
  BEST_CASE: [4, 7],
  COMMIT: [7, 10],
}

/**
 * The stages of a group on both tracks. The tracks share only the first stage,
 * and it is Pipeline in both, so a stage alone decides its group.
 */
function stagesIn(key: Exclude<ForecastKey, "NOT_SET">): SalesStage[] {
  const [from, to] = RANGE[key]
  return [...new Set([...NETWORKING_SALES_STAGES.slice(from, to), ...SOFTWARE_SALES_STAGES.slice(from, to)])]
}

const GROUP_OF = new Map<SalesStage, ForecastKey>(
  (["PIPELINE", "BEST_CASE", "COMMIT"] as const).flatMap((key) => stagesIn(key).map((stage) => [stage, key] as const))
)

/** Null once the Opportunity is closed: its status says what happened. */
export function forecastOf(stage: SalesStage | null, status: OpportunityStatus): ForecastKey | null {
  if (status !== "ONGOING") return null
  return stage === null ? "NOT_SET" : (GROUP_OF.get(stage) ?? "NOT_SET")
}

export function forecastWhere(key: ForecastKey): Prisma.OpportunityWhereInput {
  return { status: "ONGOING", salesStage: key === "NOT_SET" ? null : { in: stagesIn(key) } }
}

/**
 * A view narrowed to one group. A group holds ongoing Opportunities only, so it
 * takes the place of any status the view asks for: "Won" and "Commit" together
 * would otherwise answer with nothing.
 */
export function withForecast(view: Prisma.OpportunityWhereInput, key: ForecastKey): Prisma.OpportunityWhereInput {
  const and = view.AND === undefined ? [] : Array.isArray(view.AND) ? view.AND : [view.AND]
  return { ...view, status: "ONGOING", AND: [...and, forecastWhere(key)] }
}

export interface ForecastGroup {
  count: number
  /** Null when nothing in the group has a price. Zero would be a claim. */
  value: string | null
  unpricedCount: number
}
export type ForecastTotals = Record<ForecastKey, ForecastGroup>

type StageSum = { salesStage: SalesStage | null; _count: { _all: number; amount: number }; _sum: { amount: Prisma.Decimal | null } }

const TOTALS = { _count: { _all: true, amount: true }, _sum: { amount: true } } as const

function totalsOf(rows: StageSum[]): ForecastTotals {
  const sums = Object.fromEntries(
    FORECAST_KEYS.map((key) => [key, { count: 0, priced: 0, value: ZERO }])
  ) as Record<ForecastKey, { count: number; priced: number; value: typeof ZERO }>
  for (const row of rows) {
    const group = sums[forecastOf(row.salesStage, "ONGOING")!]
    group.count += row._count._all
    group.priced += row._count.amount
    if (row._sum.amount !== null) group.value = group.value.plus(dec(row._sum.amount))
  }
  return Object.fromEntries(
    FORECAST_KEYS.map((key) => {
      const { count, priced, value } = sums[key]
      return [key, { count, value: priced > 0 ? toMoneyString(value) : null, unpricedCount: count - priced }]
    })
  ) as ForecastTotals
}

export const emptyForecast = (): ForecastTotals => totalsOf([])

/**
 * Each group's totals over every Opportunity the view admits, not only the rows
 * on screen. Give it the view's filters without the forecast one, so all the
 * groups stay visible while one is picked.
 */
export async function forecastTotals(view: Prisma.OpportunityWhereInput): Promise<ForecastTotals> {
  const rows = await prisma.opportunity.groupBy({
    by: ["salesStage"],
    where: { AND: [view, { status: "ONGOING" }] },
    ...TOTALS,
  })
  return totalsOf(rows)
}

/** The same totals for each owner, in one read. An owner with nothing open is not in the map. */
export async function forecastByOwner(view: Prisma.OpportunityWhereInput): Promise<Map<string, ForecastTotals>> {
  const rows = await prisma.opportunity.groupBy({
    by: ["ownerEmployeeId", "salesStage"],
    where: { AND: [view, { status: "ONGOING" }] },
    ...TOTALS,
  })
  const owners = [...new Set(rows.map((row) => row.ownerEmployeeId))]
  return new Map(owners.map((id) => [id, totalsOf(rows.filter((row) => row.ownerEmployeeId === id))]))
}
