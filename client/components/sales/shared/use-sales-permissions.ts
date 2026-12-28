"use client"

import { useQuery } from "@tanstack/react-query"

import { getMySalesPermissions } from "@/lib/api/sales/permissions"
import { salesKeys } from "@/lib/api/sales/keys"
import type { SalesPermissionKey } from "@/lib/api/types"
import { useSession } from "@/lib/auth/session-context"
import { permissionAllows } from "./permission-state"
import { salesRoleFlags } from "@/lib/sales-role"

/**
 * What the signed-in person may do in the Sales Hub right now.
 *
 * A Sales Admin and the Super Admin are never asked: they may do everything.
 * Everyone else reads `GET /api/sales/permissions/me` once, and again when the
 * window regains focus, so a switch an admin just changed shows up without a
 * reload. This hides or disables buttons. It is not access control.
 */
export function useSalesPermissions() {
  const { accessToken, status, user } = useSession()
  const { isAdmin, isLead } = salesRoleFlags(user)
  const query = useQuery({
    queryKey: salesKeys.myPermissions(),
    queryFn: () => getMySalesPermissions(accessToken!),
    enabled: status === "authenticated" && !!accessToken && !isAdmin && !!user?.salesRole,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  })

  return {
    // A Sales Manager has every power except `target.set`, which follows the switch.
    can: (key: SalesPermissionKey) =>
      permissionAllows({ isAdmin: isAdmin || (isLead && key !== "target.set"), permissions: query.data?.permissions, key }),
    /** False until the first answer, for a Sales User. A failed read counts as an answer, so no page waits for ever. */
    ready: isAdmin || query.isSuccess || query.isError,
  }
}
