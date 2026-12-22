import prisma from "../../config/prisma"
import type { Prisma } from "../../generated/prisma/client"
import type { CountableEntry } from "./kpi.measure"

/** Waiting and accepted results, by line. One query, however many scorecards there are. */
export async function openEntriesByLine(
  scorecardIds: string[],
  db: Prisma.TransactionClient | typeof prisma = prisma
): Promise<Map<string, CountableEntry[]>> {
  const rows = await db.kpiEntry.findMany({
    where: { line: { scorecardId: { in: scorecardIds } }, status: { not: "REFUSED" } },
    select: { lineId: true, checkpointId: true, status: true, doneOn: true, quantity: true, part: true, whole: true },
  })
  const byLine = new Map<string, CountableEntry[]>()
  for (const row of rows) byLine.set(row.lineId, [...(byLine.get(row.lineId) ?? []), row])
  return byLine
}
