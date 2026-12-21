import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../config/prisma", () => ({
  default: { salesPermission: { findMany: vi.fn() } },
}))

import prisma from "../../config/prisma"
import { accountScopeFor, canManageAccount, isSalesAdmin, isSalesLead } from "./sales.access"
import { canBeAccountOwner } from "./sales.eligibility"
import { canDo, clearPermissionCache, myPermissions } from "./sales.permissions"

const as = (salesRole: string | null, role = "EMPLOYEE") => ({ sub: "u", role, salesRole }) as never

beforeEach(() => {
  clearPermissionCache()
  // Every switch off.
  vi.mocked(prisma.salesPermission.findMany).mockResolvedValue([
    { key: "team.funnel", enabled: false },
    { key: "target.set", enabled: false },
  ] as never)
})

describe("the two questions", () => {
  it("Sales Managers lead the team but are not Sales Admins", () => {
    for (const [role, salesRole, lead, admin] of [
      ["SUPER_ADMIN", null, true, true],
      ["EMPLOYEE", "SALES_ADMIN", true, true],
      ["EMPLOYEE", "SALES_MANAGER", true, false],
      ["EMPLOYEE", "SALES_USER", false, false],
      ["EMPLOYEE", null, false, false],
    ] as const) {
      expect([isSalesLead(as(salesRole, role)), isSalesAdmin(as(salesRole, role))]).toEqual([lead, admin])
    }
  })

  it("a Sales Manager sees and works every account", () => {
    expect(accountScopeFor(as("SALES_MANAGER"), "emp-1")).toEqual({})
    expect(canManageAccount(as("SALES_MANAGER"), "emp-1", "emp-9", [])).toBe(true)
  })

  it("a Sales Manager can own accounts, a Sales Admin cannot", () => {
    const standing = (salesRole: string) =>
      ({ salesRole, loginActive: true, employmentStatus: "ACTIVE", lastWorkingDay: null }) as never
    expect(canBeAccountOwner(standing("SALES_MANAGER"))).toBe(true)
    expect(canBeAccountOwner(standing("SALES_ADMIN"))).toBe(false)
  })

  it("a Sales Manager has every power except target.set, which follows the switch", async () => {
    expect(await canDo(as("SALES_MANAGER"), "team.funnel")).toBe(true)
    expect(await canDo(as("SALES_MANAGER"), "target.set")).toBe(false)
    const mine = await myPermissions(as("SALES_MANAGER"))
    expect(mine["team.funnel"]).toBe(true)
    expect(mine["target.set"]).toBe(false)
  })
})
