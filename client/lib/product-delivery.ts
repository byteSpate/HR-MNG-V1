import type { SaleType } from "./api/types"

export function officeDay(date = new Date()) {
  return date.toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" })
}

export function expiryLabel(end: string | null, today: string) {
  if (!end) return null
  const days = (Date.parse(end) - Date.parse(today)) / 86_400_000
  return days < 0 ? "Ended" : days <= 30 ? "Ends soon" : null
}

export function saleHref(id: string, type: SaleType | null, project: { id: string } | null) {
  if (project) return `/sales/projects/${project.id}`
  return type === "PRODUCT" ? `/sales/projects/product/${id}` : null
}

/** Every row on Won Projects opens something. A Not sorted sale opens its deal, where its type is chosen. */
export function wonRowHref(id: string, type: SaleType | null, project: { id: string } | null) {
  return saleHref(id, type, project) ?? `/sales/opportunities/${id}?tab=project`
}
