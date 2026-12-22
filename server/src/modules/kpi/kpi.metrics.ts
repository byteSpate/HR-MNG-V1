/**
 * The KPIs the app can count by itself. A short list in code, not a table:
 * each one needs its own query, so nobody could add one from a screen.
 *
 * Raise `version` when the counting rule changes. Every line keeps the version
 * it was set with, so an old score can say which rule made it.
 */

import type { KpiLineKind } from "../../generated/prisma/client"

export interface KpiMetric {
  key: string
  version: number
  title: string
  kind: KpiLineKind
  unit: string
  description: string
}

export const OPPORTUNITIES_WON = "OPPORTUNITIES_WON"

export const KPI_METRICS: readonly KpiMetric[] = [
  {
    key: OPPORTUNITIES_WON,
    version: 1,
    title: "Opportunities won",
    kind: "COUNT",
    unit: "wins",
    description: "Deals marked Won in the Sales Hub. The credit goes to the person who owned the deal when it was won.",
  },
]

export const findMetric = (key: string): KpiMetric | undefined => KPI_METRICS.find((metric) => metric.key === key)
