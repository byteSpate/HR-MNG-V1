import { apiFetch } from "../client"
import type {
  HeatmapOverview,
  SalesDashboardPartName,
  SalesDashboardParts,
  SalesPerson,
  SalesWorkKey,
  SalesWorkList,
  SalesWorkloadRow,
} from "../types"

/** The Heatmap band. The same `employeeId` rules as the dashboard: a uuid, or "all". */
export function getHeatmapOverview(accessToken: string, employeeId?: string): Promise<HeatmapOverview> {
  const search = new URLSearchParams()
  if (employeeId) search.set("employeeId", employeeId)
  const qs = search.toString()
  return apiFetch<HeatmapOverview>(`/api/sales/dashboard/heatmap${qs ? `?${qs}` : ""}`, { accessToken })
}

/** Only what one Overview page needs. `employeeId` is a uuid, or "all" for the team. */
export function getSalesDashboardPart<Part extends SalesDashboardPartName>(
  accessToken: string,
  part: Part,
  employeeId?: string
): Promise<SalesDashboardParts[Part]> {
  const search = new URLSearchParams({ part })
  if (employeeId) search.set("employeeId", employeeId)
  return apiFetch<SalesDashboardParts[Part]>(`/api/sales/dashboard?${search}`, { accessToken })
}

/** The names for the person picker. Only for people who may see the team. */
export function listSalesPeople(accessToken: string): Promise<SalesPerson[]> {
  return apiFetch<SalesPerson[]>("/api/sales/dashboard/people", { accessToken })
}

/** The first records behind one line of "What needs doing". */
export function listSalesWork(accessToken: string, key: SalesWorkKey, employeeId?: string): Promise<SalesWorkList> {
  const search = new URLSearchParams({ key })
  if (employeeId) search.set("employeeId", employeeId)
  return apiFetch<SalesWorkList>(`/api/sales/dashboard/work?${search}`, { accessToken })
}

/** How much work each person has. Only for people who may see the team. */
export function getSalesWorkload(accessToken: string): Promise<SalesWorkloadRow[]> {
  return apiFetch<SalesWorkloadRow[]>("/api/sales/dashboard/workload", { accessToken })
}
