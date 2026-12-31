/**
 * Helpers for `*.db.test.ts`: a guarded real database, and a gate that makes
 * two requests meet at the same row in a known order.
 */

import { Client } from "pg"
import request from "supertest"

import app from "../app"
import prisma from "../config/prisma"
import type { Role, SalesRole, SalesTrack } from "../generated/prisma/client"
import { signAccessToken } from "../modules/auth/auth.utils"

const url = process.env.DATABASE_URL ?? ""

/** These tests empty every table. Anything but a local throwaway database stops here. */
function assertThrowawayDatabase(): void {
  const { hostname, pathname } = new URL(url || "postgresql://unset/unset")
  const local = hostname === "127.0.0.1" || hostname === "localhost"
  if (!local || !pathname.endsWith("_race_test")) {
    throw new Error("Race tests need a local database whose name ends in _race_test. See scripts/test-db.sh.")
  }
  if (process.env.SMTP_HOST) throw new Error("Race tests must not have a mail server set.")
}
assertThrowawayDatabase()

export async function emptyDatabase(): Promise<void> {
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
    SELECT tablename::text FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  const list = tables.map((t) => `"${t.tablename}"`).join(", ")
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} CASCADE`)
  // Attendance refuses to work without the standard shift.
  await prisma.shift.create({
    data: { name: "General", startTime: "09:00", endTime: "18:00", weeklyOffDays: [5, 6] },
  })
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Holds rows from a separate connection. Requests that need a held row queue
 * behind it, and PostgreSQL serves a row's queue in arrival order, so
 * starting A, seeing it wait, then starting B fixes who wins.
 */
export class Gate {
  private isOpen = false

  /**
   * `watcher` is a second connection on purpose. PostgreSQL freezes
   * pg_stat_activity for the length of a transaction, so the connection that
   * holds the rows would keep seeing the first count it read.
   */
  private constructor(
    private readonly client: Client,
    private readonly watcher: Client
  ) {}

  static async hold(table: string, ids: string[]): Promise<Gate> {
    const client = new Client({ connectionString: url })
    await client.connect()
    const watcher = new Client({ connectionString: url })
    await watcher.connect()
    await client.query("BEGIN")
    await client.query(`SELECT "id" FROM "${table}" WHERE "id" = ANY($1) FOR UPDATE`, [ids])
    return new Gate(client, watcher)
  }

  /**
   * Waits until `count` other connections are stopped on a lock, and returns
   * how many are. This is the proof that the requests overlapped. Bounded: it
   * returns the smaller number after two seconds instead of hanging.
   */
  async waiting(count: number): Promise<number> {
    let seen = 0
    for (let i = 0; i < 100; i++) {
      const { rows } = await this.watcher.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_stat_activity
         WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`
      )
      seen = rows[0].n
      if (seen >= count) return seen
      await sleep(20)
    }
    return seen
  }

  /** Safe to call twice, so a failing test can always let go in `finally`. */
  async open(): Promise<void> {
    if (this.isOpen) return
    this.isOpen = true
    await this.client.query("ROLLBACK").catch(() => {})
    await this.client.end()
    await this.watcher.end()
  }
}

export interface Reply {
  status: number
  body: any
}

/**
 * Runs `first`, sees it waiting, runs `second`, sees both waiting, then lets
 * them go. `overlapped` must be 2, or the test proved nothing.
 */
export async function race(
  table: string,
  ids: string[],
  first: () => Promise<Reply>,
  second: () => Promise<Reply>
): Promise<{ first: Reply; second: Reply; overlapped: number }> {
  const gate = await Gate.hold(table, ids)
  let overlapped = 0
  try {
    const a = first()
    await gate.waiting(1)
    const b = second()
    overlapped = await gate.waiting(2)
    await gate.open()
    const [firstReply, secondReply] = await Promise.all([a, b])
    return { first: firstReply, second: secondReply, overlapped }
  } catch (err) {
    await gate.open().catch(() => {})
    throw err
  }
}

/** Makes every insert into `table` fail, to prove that a decision rolls back as a whole. */
export async function withFailingInserts<T>(table: "Event" | "Journal", run: () => Promise<T>): Promise<T> {
  await prisma.$executeRawUnsafe(
    `CREATE OR REPLACE FUNCTION race_test_fail() RETURNS trigger AS $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$ LANGUAGE plpgsql`
  )
  await prisma.$executeRawUnsafe(
    `CREATE TRIGGER race_test_fail BEFORE INSERT ON "${table}" FOR EACH ROW EXECUTE FUNCTION race_test_fail()`
  )
  try {
    return await run()
  } finally {
    await prisma.$executeRawUnsafe(`DROP TRIGGER race_test_fail ON "${table}"`)
  }
}

export interface Person {
  userId: string
  employeeId: string
  email: string
  token: string
}

let serial = 0

export async function person(role: Role, over: { structureId?: string; lastWorkingDay?: Date; salesRole?: SalesRole; salesTeam?: SalesTrack } = {}): Promise<Person> {
  const n = ++serial
  const email = `person${n}@example.test`
  const department = await prisma.department.upsert({
    where: { name: "Race test" },
    update: {},
    create: { name: "Race test" },
  })
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: "not-a-real-hash",
      role,
      salesRole: over.salesRole,
      employee: {
        create: {
          employeeCode: `RT-${String(n).padStart(5, "0")}`,
          fullName: `Test Person ${n}`,
          designation: "Tester",
          departmentId: department.id,
          employmentType: "FULL_TIME",
          joiningDate: new Date("2020-01-01T00:00:00.000Z"),
          salaryStructureId: over.structureId,
          salesTeam: over.salesTeam,
          ...(over.lastWorkingDay
            ? { lastWorkingDay: over.lastWorkingDay, exitReason: "RESIGNATION", employmentStatus: "RESIGNED" }
            : {}),
        },
      },
    },
    include: { employee: true },
  })
  return {
    userId: user.id,
    employeeId: user.employee!.id,
    email,
    token: signAccessToken({ sub: user.id, role, email, mustChangePassword: false, salesRole: over.salesRole ?? null }),
  }
}

/** A real HTTP request through the whole app: routes, role checks, error handler. */
export async function call(
  method: "get" | "post" | "put" | "patch" | "delete",
  path: string,
  who: Person | null,
  body?: object
): Promise<Reply> {
  const req = request(app)[method](path)
  if (who) req.set("Authorization", `Bearer ${who.token}`)
  const res = await (body ? req.send(body) : req)
  return { status: res.status, body: res.body }
}

export const eventCount = (entityId: string, type: string) =>
  prisma.event.count({ where: { entityId, type } })

export const auditCount = (entityId: string, action: string) =>
  prisma.auditLog.count({ where: { entityId, action } })

/** Emails are written to `EmailDispatch` and, with no mail server set, sent to nobody. */
export const emailsAbout = (entityId: string) =>
  prisma.emailDispatch.findMany({ where: { entityId }, select: { to: true, kind: true, subject: true } })

/** Accounts, rules and open periods, so that payroll, claims and settlements can post. */
export async function ledger(): Promise<void> {
  const expense = await prisma.account.create({ data: { code: "5201", name: "Salary", type: "EXPENSE" } })
  const payable = await prisma.account.create({ data: { code: "2301", name: "Salary payable", type: "LIABILITY" } })
  const bank = await prisma.account.create({ data: { code: "1101", name: "Bank", type: "ASSET" } })
  await prisma.postingRule.createMany({
    data: [
      { event: "PAYROLL_ACCRUAL", key: "*", accountId: expense.id },
      { event: "PAYROLL_ACCRUAL", key: "NET_PAY", accountId: payable.id },
      { event: "PAYROLL_PAYMENT", key: "*", accountId: payable.id },
      { event: "PAYROLL_PAYMENT", key: "BANK", accountId: bank.id },
      { event: "EXPENSE_ACCRUAL", key: "*", accountId: expense.id },
      { event: "SETTLEMENT_ACCRUAL", key: "*", accountId: expense.id },
      { event: "SETTLEMENT_PAYMENT", key: "*", accountId: payable.id },
    ],
  })
  // From July 2026 to a year from now, so today's date always has a period.
  const start = new Date("2026-07-01T00:00:00.000Z")
  const now = new Date()
  const months = (now.getUTCFullYear() - 2026) * 12 + now.getUTCMonth() - 6 + 12
  const year = await prisma.financialYear.create({
    data: { name: "Race test year", startDate: start, endDate: new Date(Date.UTC(2026, 6 + months, 0)) },
  })
  await prisma.accountingPeriod.createMany({
    data: Array.from({ length: months }, (_, i) => {
      const first = new Date(Date.UTC(2026, 6 + i, 1))
      return {
        financialYearId: year.id,
        year: first.getUTCFullYear(),
        month: first.getUTCMonth() + 1,
        startDate: first,
        endDate: new Date(Date.UTC(2026, 7 + i, 0)),
      }
    }),
  })
}

/** July 2026, with one payslip of BDT 30,000. */
export async function payrollRun(employee: Person, status: "DRAFT" | "SUBMITTED" = "SUBMITTED") {
  return prisma.payrollRun.create({
    data: {
      month: 7,
      year: 2026,
      activeKey: "2026-07",
      status,
      processedAt: new Date("2026-08-01T03:00:00.000Z"),
      submittedAt: status === "SUBMITTED" ? new Date("2026-08-01T04:00:00.000Z") : null,
      payslips: {
        create: {
          payslipNo: `RT-PAY-${++serial}`,
          employeeId: employee.employeeId,
          calendarDays: 31,
          lopDays: 0,
          payableDays: 31,
          currency: "BDT",
          basic: 30000,
          grossFull: 30000,
          grossPay: 30000,
          totalDeductions: 0,
          netPay: 30000,
          netPayable: 30000,
          fxRateToBdt: 1,
          grossPayBdt: 30000,
          totalDeductionsBdt: 0,
          netPayBdt: 30000,
          netPayableBdt: 30000,
          breakdown: {
            earnings: [{ code: "BASIC", label: "Basic", amount: "30000.00" }],
            deductions: [],
            adjustments: [],
            reimbursements: [],
          },
        },
      },
    },
  })
}
