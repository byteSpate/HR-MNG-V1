import assert from "node:assert/strict"
import test from "node:test"

import { salesRoleFlags } from "./sales-role"

const flags = (role: string, salesRole: string | null) => salesRoleFlags({ role, salesRole } as never)

test("who is admin, lead and seller", () => {
  assert.deepEqual(flags("SUPER_ADMIN", null), { isAdmin: true, isLead: true, isSeller: false })
  assert.deepEqual(flags("EMPLOYEE", "SALES_ADMIN"), { isAdmin: true, isLead: true, isSeller: false })
  assert.deepEqual(flags("EMPLOYEE", "SALES_MANAGER"), { isAdmin: false, isLead: true, isSeller: true })
  assert.deepEqual(flags("EMPLOYEE", "SALES_USER"), { isAdmin: false, isLead: false, isSeller: true })
  assert.deepEqual(flags("EMPLOYEE", null), { isAdmin: false, isLead: false, isSeller: false })
  assert.deepEqual(salesRoleFlags(null), { isAdmin: false, isLead: false, isSeller: false })
})
