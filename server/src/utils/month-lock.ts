/**
 * The payroll month lock.
 *
 * A month with an APPROVED or DISBURSED PayrollRun is closed. Anything that
 * would change what that month's payroll *should* have paid must refuse,
 * because the money has already been decided — and in the DISBURSED case,
 * already left the building.
 *
 * Lives in `src/utils` rather than in the payroll module because leave and
 * attendance both call it. Leave importing from
 * `../attendance/attendance.holidays` for a payroll rule would be the wrong
 * dependency in two directions at once.
 *
 * Callers: holiday writes, leave approval, attendance corrections and
 * rejections, payroll adjustments, and exit-detail edits.
 */

import prisma from "../config/prisma"
import type { Prisma } from "../generated/prisma/client"
import { AppError } from "../middleware/errorHandler"
import { lockPayrollMonths } from "./row-lock"

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const

/**
 * DRAFT and SUBMITTED deliberately pass. Neither has paid anybody yet, and a
 * run still being worked is *expected* to be reprocessed — `process` is an
 * idempotent rebuild precisely so a late correction can be absorbed. Locking
 * at SUBMITTED would mean a rejected run could never have its cause fixed.
 */
const LOCKED_STATUSES = ["APPROVED", "DISBURSED"] as const

export function monthName(date: Date): string {
  return MONTH_NAMES[date.getUTCMonth()]
}

/**
 * Throws 409 when `date` falls in a month whose payroll is already approved
 * or disbursed. Reads the date in UTC, matching the date-only convention
 * every module stores calendar dates in.
 */
export async function assertMonthNotLocked(
  date: Date,
  db: Pick<Prisma.TransactionClient, "payrollRun"> = prisma
): Promise<void> {
  const month = date.getUTCMonth() + 1
  const year = date.getUTCFullYear()

  const run = await db.payrollRun.findUnique({
    // The live run for the month; a deleted run has no key.
    where: { activeKey: `${year}-${String(month).padStart(2, "0")}` },
    select: { status: true },
  })

  if (run && (LOCKED_STATUSES as readonly string[]).includes(run.status)) {
    throw new AppError(
      409,
      `${monthName(date)} ${year} payroll is already ${run.status.toLowerCase()}. ` +
        `You cannot change that month now. If something is wrong, HR can add an adjustment to the next payroll.`
    )
  }
}

/**
 * The check to use before a write. It locks every month from `from` to `to`
 * and then checks them, inside the caller's transaction, so payroll cannot
 * close a month between the check and the write.
 *
 * Every month in the range, not only the two ends: maternity leave covers
 * four, and any one of them may be closed.
 */
export async function holdOpenMonths(
  tx: Prisma.TransactionClient,
  ranges: Array<{ from: Date; to: Date }>
): Promise<void> {
  const firsts = new Map<string, Date>()
  for (const { from, to } of ranges) {
    const last = Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1)
    let cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1))
    while (cursor.getTime() <= last) {
      firsts.set(cursor.toISOString(), cursor)
      cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1))
    }
  }
  const months = [...firsts.values()]
  await lockPayrollMonths(
    tx,
    months.map((m) => ({ year: m.getUTCFullYear(), month: m.getUTCMonth() + 1 })),
    "change"
  )
  for (const month of months) await assertMonthNotLocked(month, tx)
}
