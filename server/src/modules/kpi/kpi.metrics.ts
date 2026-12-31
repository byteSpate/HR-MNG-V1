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
  /** Adds up the money of the records. Without it the app counts the records. */
  addsMoney?: true
}

export const OPPORTUNITIES_WON = "OPPORTUNITIES_WON"
export const VALUE_OF_DEALS_WON = "VALUE_OF_DEALS_WON"
export const OPPORTUNITIES_OPENED = "OPPORTUNITIES_OPENED"
export const ACCOUNTS_VISITED = "ACCOUNTS_VISITED"
export const CUSTOMER_MEETINGS = "CUSTOMER_MEETINGS"
export const CUSTOMER_VISITS = "CUSTOMER_VISITS"
export const FOLLOW_UPS_ON_TIME = "FOLLOW_UPS_ON_TIME"

export const KPI_METRICS: readonly KpiMetric[] = [
  {
    key: OPPORTUNITIES_WON,
    version: 2,
    title: "Opportunities won",
    kind: "COUNT",
    unit: "wins",
    description:
      "Deals marked Won in the Sales Hub. The credit goes to the person who won the deal, and to everybody of the same team (app or network) who works on that account.",
  },
  {
    key: VALUE_OF_DEALS_WON,
    version: 1,
    title: "Value of deals won",
    kind: "COUNT",
    unit: "taka",
    addsMoney: true,
    description:
      "The prices of the deals marked Won in the Sales Hub, added up in taka. The credit goes to the person who owned the deal when it was won. A deal with no price adds 0.",
  },
  {
    key: OPPORTUNITIES_OPENED,
    version: 2,
    title: "New opportunities",
    kind: "COUNT",
    unit: "opportunities",
    description:
      "New deals added in the Sales Hub. The credit goes to the first owner, and to everybody of the same team (app or network) who works on that account. It counts every new deal, whatever its value.",
  },
  {
    key: ACCOUNTS_VISITED,
    version: 1,
    title: "Customers visited",
    kind: "COUNT",
    unit: "customers",
    description:
      "Different customers the person visited. It counts completed meetings at the customer's office, and work saved with \"I did this\" as Visit follow-up with an account. Each customer counts once in the period.",
  },
  {
    key: CUSTOMER_VISITS,
    version: 1,
    title: "Customer visits",
    kind: "COUNT",
    unit: "visits",
    description:
      "Completed meetings at the customer's office, for everybody of ours who was there. One customer on one day counts once.",
  },
  {
    key: CUSTOMER_MEETINGS,
    version: 1,
    title: "Customer meetings",
    kind: "COUNT",
    unit: "meetings",
    description: "Completed meetings with a customer, online or at any office, for everybody of ours who was there.",
  },
  {
    key: FOLLOW_UPS_ON_TIME,
    version: 1,
    title: "Follow-ups on time",
    kind: "RATE",
    unit: "",
    description:
      "Customer tasks marked Done on or before their first due day. Moving the date does not help. Cancelled tasks and \"I did this\" are left out.",
  },
]

export const findMetric = (key: string): KpiMetric | undefined => KPI_METRICS.find((metric) => metric.key === key)

export const addsMoney = (key: string | null): boolean => key !== null && !!findMetric(key)?.addsMoney
