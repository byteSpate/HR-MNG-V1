import type { Role, SalesRole } from "./api/types"

/** The same two questions the server asks (`sales.access.ts`). This hides buttons; it is not access control. */
export function salesRoleFlags(user: { role: Role; salesRole: SalesRole | null } | null | undefined) {
  const isAdmin = !!user && (user.role === "SUPER_ADMIN" || user.salesRole === "SALES_ADMIN")
  return {
    isAdmin,
    isLead: isAdmin || user?.salesRole === "SALES_MANAGER",
    isSeller: user?.salesRole === "SALES_USER" || user?.salesRole === "SALES_MANAGER",
  }
}
