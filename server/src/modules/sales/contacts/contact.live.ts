import type { Prisma } from "../../../generated/prisma/client"

/**
 * Deleted contacts are kept so old meetings can still show the name. Every
 * new reader of `SalesContact` must spread this into its `where`.
 * Readers of history (account history, meetings, minutes) must not.
 */
export const liveContact = { deletedAt: null } as const satisfies Prisma.SalesContactWhereInput
