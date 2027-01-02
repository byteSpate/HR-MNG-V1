import type { Prisma } from "../../../generated/prisma/client"

/**
 * A deleted task or log is kept for Undo and for History, but it is in no list,
 * count, email or KPI. Every read of `SalesTask` must spread this into its
 * `where`. `task.live.test.ts` fails for a read that does not.
 */
export const liveTask = { deletedAt: null } as const satisfies Prisma.SalesTaskWhereInput
