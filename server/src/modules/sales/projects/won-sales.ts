import { z } from "zod"
import prisma from "../../../config/prisma"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { officeDateOf } from "../../attendance/attendance.time"
import { dec, toMoneyString } from "../../payroll/payroll.money"
import { accountScopeFor, employeeIdFor } from "../sales.access"
import { containsText } from "../sales.primitives"
import type { WonSaleRow } from "../sales.types"
import { projectListSelect, projectRowOf } from "./project.service"
import { listProjectSchema } from "./project.validators"

export const wonSalesSchema = listProjectSchema.pick({ status: true, track: true, q: true }).extend({
  type: z.enum(["PRODUCT", "PROJECT", "NOT_SORTED"]).optional(),
})

export async function listWonSales(query: z.infer<typeof wonSalesSchema>, actor: AccessTokenPayload) {
  const scope = accountScopeFor(actor, await employeeIdFor(actor))
  const match = query.q && containsText(query.q)
  const limit = 200
  const wins = await prisma.opportunity.findMany({
    where: {
      status: "WON", salesAccount: scope,
      saleType: query.type === "NOT_SORTED" ? null : query.type,
      track: query.track,
      ...(query.status && { project: { status: query.status } }),
      ...(match && { OR: [{ serial: match }, { name: match }, { salesAccount: { name: match } },
        { project: { serial: match } }, { project: { name: match } }] }),
    },
    orderBy: [{ closedAt: { sort: "desc", nulls: "last" } }, { id: "desc" }],
    take: limit + 1,
    select: {
      id: true, serial: true, name: true, track: true, saleType: true, amount: true, closedAt: true,
      owner: { select: { fullName: true } }, salesAccount: { select: { name: true } },
      lines: { select: { deliveredOn: true } }, project: { select: projectListSelect },
    },
  })
  const now = new Date()
  const today = officeDateOf(now)
  const rows: WonSaleRow[] = wins.slice(0, limit).map((win) => ({
    opportunityId: win.id, serial: win.serial, name: win.name, salesAccountName: win.salesAccount.name,
    track: win.track, saleType: win.saleType, ownerName: win.owner.fullName,
    wonOn: win.closedAt ? officeDateOf(win.closedAt).toISOString().slice(0, 10) : null,
    value: win.amount == null ? null : toMoneyString(dec(win.amount)),
    project: win.project ? projectRowOf(win.project, today, now) : null,
    delivery: win.saleType === "PRODUCT" ? {
      delivered: win.lines.filter((line) => line.deliveredOn).length, total: win.lines.length,
    } : null,
  }))
  return { rows, truncated: wins.length > limit }
}
