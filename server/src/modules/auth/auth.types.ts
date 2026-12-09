import type { Role, SalesRole, Theme } from "../../generated/prisma/client"

export interface AccessTokenPayload {
  sub: string
  role: Role
  email: string
  mustChangePassword: boolean
  /**
   * The second permission axis. Null means no Sales Hub access. In the token
   * so `requireSales` stays a zero-query check exactly as `requireRole` is —
   * the cost is that a grant or revoke takes up to 15 minutes to bite, which
   * is already true of `role`.
   */
  salesRole: SalesRole | null
}

export interface PublicUser {
  id: string
  email: string
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  employeeCode?: string
  /** Mirrors AccessTokenPayload.salesRole — the client needs it in the
      session to decide whether to show a door to the Sales Hub. */
  salesRole: SalesRole | null
  /** The colour theme the person picked. The client applies it on sign-in. */
  theme: Theme
  /** False until the person has seen the one-time "choose your colours" window. */
  themeIntroSeen: boolean
}
