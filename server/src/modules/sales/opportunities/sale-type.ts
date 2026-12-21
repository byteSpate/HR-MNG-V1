import type { SalesTrack, SaleType } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"

export const PICK_SALE_TYPE = "Choose what was sold: Products only, or A solution with work for the customer."
export const SOFTWARE_IS_PROJECT = "An Application sale is always a project."

export function saleTypeFor(track: SalesTrack, body: { status: string; saleType?: SaleType }): SaleType | null {
  if (body.status !== "WON") {
    if (body.saleType) throw new AppError(400, "Only a Won sale can have a sale type.")
    return null
  }
  if (track === "SOFTWARE_DEVELOPMENT") {
    if (body.saleType === "PRODUCT") throw new AppError(400, SOFTWARE_IS_PROJECT)
    return "PROJECT"
  }
  if (!body.saleType) throw new AppError(400, PICK_SALE_TYPE)
  return body.saleType
}
