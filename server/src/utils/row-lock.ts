/**
 * Row and month locks for decisions that two people can make at once.
 *
 * The rule for every approve, reject, cancel or pay action: lock the row,
 * read it again INSIDE the transaction, check its status, then write. A check
 * made before the transaction proves nothing, because somebody else can
 * decide between the read and the write.
 *
 * Lock order, so two actions can never wait on each other in a circle:
 * the decided row (leave request), then payroll months (oldest first), then
 * the employee. Payroll approval takes the month, then the run. Attendance
 * changes take the month, then the record, because a leave approval updates
 * attendance records while it holds the month.
 */

import { Prisma } from "../generated/prisma/client"

type Tx = Prisma.TransactionClient

export type LockableTable =
  | "AssetRequest"
  | "Attendance"
  | "Employee"
  | "EmployeeChangeRequest"
  | "ExpenseClaim"
  | "KpiPeriod"
  | "KpiScorecard"
  | "LeaveRequest"
  | "PayrollAdjustment"
  | "PayrollRun"
  | "Settlement"

/**
 * Holds one row until the transaction ends. A second caller waits here, and
 * then reads whatever the first one saved. A missing row locks nothing; the
 * caller's own read answers 404.
 *
 * NO KEY UPDATE, not plain UPDATE: it still blocks every other decision, but
 * not an unrelated insert that only points at the row, such as a clock-in
 * for the same employee.
 */
export async function lockRow(tx: Tx, table: LockableTable, id: string): Promise<void> {
  await tx.$queryRaw`SELECT "id" FROM ${Prisma.raw(`"${table}"`)} WHERE "id" = ${id} FOR NO KEY UPDATE`
}

/** The first half of the advisory key. It keeps month locks apart from other advisory locks. */
const PAYROLL_MONTH_LOCK = 1885436274

/**
 * Locks payroll months, whether or not a run exists for them yet.
 *
 * "close" is for the one action that closes a month, approving its run. It
 * waits for every open change to that month, and new changes wait for it.
 * "change" is for anything that edits a month; many can hold it together.
 */
export async function lockPayrollMonths(
  tx: Tx,
  months: Array<{ year: number; month: number }>,
  mode: "change" | "close"
): Promise<void> {
  const keys = [...new Set(months.map((m) => m.year * 100 + m.month))].sort((a, b) => a - b)
  for (const key of keys) {
    // `SELECT 1 FROM`, because the function returns void and Prisma cannot
    // read a void column.
    if (mode === "close") {
      await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock(${PAYROLL_MONTH_LOCK}::int, ${key}::int)`
    } else {
      await tx.$queryRaw`SELECT 1 AS ok FROM pg_advisory_xact_lock_shared(${PAYROLL_MONTH_LOCK}::int, ${key}::int)`
    }
  }
}
