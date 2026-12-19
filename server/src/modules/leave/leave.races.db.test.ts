/**
 * P0-02 and P0-03: leave decisions, the shared balance and the payroll month
 * lock, against a real PostgreSQL.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import {
  call,
  emailsAbout,
  emptyDatabase,
  eventCount,
  Gate,
  ledger,
  payrollRun,
  person,
  race,
  withFailingInserts,
  type Person,
} from "../../test/db.testkit"

let admin: Person
let hr: Person
let otherHr: Person
let employee: Person
let annual: string
let unpaid: string

// Next March: always in the future, and inside one leave year.
const NEXT_YEAR = new Date().getUTCFullYear() + 1
const march = (day: number) => `${NEXT_YEAR}-03-${String(day).padStart(2, "0")}`
const july = (day: number) => `2026-07-${String(day).padStart(2, "0")}`

beforeEach(async () => {
  await emptyDatabase()
  await ledger()
  admin = await person("SUPER_ADMIN")
  hr = await person("HR_ADMIN")
  otherHr = await person("HR_ADMIN")
  employee = await person("EMPLOYEE")
  // Five paid days. `countsHolidays` charges every calendar day, so a
  // three-day request is three days whatever weekday it falls on.
  const shared = { eligibleFor: ["FULL_TIME" as const], countsHolidays: true }
  annual = (await prisma.leaveType.create({ data: { code: "ANNUAL_T", name: "Annual", annualQuota: 5, ...shared } })).id
  unpaid = (
    await prisma.leaveType.create({ data: { code: "LWP_T", name: "Leave Without Pay", isPaid: false, annualQuota: 0, ...shared } })
  ).id
})
afterAll(() => prisma.$disconnect())

const pending = (leaveTypeId: string, from: string, to: string) =>
  prisma.leaveRequest.create({
    data: { employeeId: employee.employeeId, leaveTypeId, startDate: new Date(from), endDate: new Date(to) },
  })
const decide = (action: "approve" | "reject" | "revert" | "cancel", id: string, who: Person) =>
  call("patch", `/api/leave/requests/${id}/${action}`, who, action === "reject" || action === "revert" ? { note: "Because" } : {})
const statusOf = async (id: string) => (await prisma.leaveRequest.findUniqueOrThrow({ where: { id } })).status
const balanceLeft = async () => {
  const start = new Date(Date.UTC(NEXT_YEAR, 0, 1))
  const rows = await prisma.leaveRequest.findMany({
    where: { employeeId: employee.employeeId, leaveTypeId: annual, status: "APPROVED", startDate: { gte: start } },
  })
  return 5 - rows.reduce((sum, r) => sum + (r.endDate.getTime() - r.startDate.getTime()) / 86_400_000 + 1, 0)
}

describe("two decisions on one request", () => {
  const cases = [
    { first: "approve", second: "reject", ends: "APPROVED" },
    { first: "reject", second: "approve", ends: "REJECTED" },
    { first: "approve", second: "approve", ends: "APPROVED" },
    { first: "reject", second: "reject", ends: "REJECTED" },
  ] as const

  it.each(cases)("$first then $second: one decision, one event, one email", async ({ first, second, ends }) => {
    const request = await pending(unpaid, march(1), march(2))
    const result = await race(
      "LeaveRequest",
      [request.id],
      () => decide(first, request.id, hr),
      () => decide(second, request.id, otherHr)
    )

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.leaveRequest.findUnique({ where: { id: request.id } })).toMatchObject({
      status: ends,
      approvedBy: hr.userId,
    })
    expect(await eventCount(request.id, "leave.approved")).toBe(ends === "APPROVED" ? 1 : 0)
    expect(await eventCount(request.id, "leave.rejected")).toBe(ends === "REJECTED" ? 1 : 0)
    expect(await emailsAbout(request.id)).toEqual([
      expect.objectContaining({ to: employee.email, kind: "LEAVE_DECIDED" }),
    ])
  })

  it.each(["approve", "reject"] as const)("cancel first: %s gets 409 and emails nobody", async (action) => {
    const request = await pending(unpaid, march(1), march(2))
    const result = await race(
      "LeaveRequest",
      [request.id],
      () => decide("cancel", request.id, employee),
      () => decide(action, request.id, hr)
    )

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await statusOf(request.id)).toBe("CANCELLED")
    expect(await eventCount(request.id, "leave.cancelled")).toBe(1)
    expect(await emailsAbout(request.id)).toEqual([])
  })

  it("reject first: cancel gets 409", async () => {
    const request = await pending(unpaid, march(1), march(2))
    const result = await race(
      "LeaveRequest",
      [request.id],
      () => decide("reject", request.id, hr),
      () => decide("cancel", request.id, employee)
    )
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await statusOf(request.id)).toBe("REJECTED")
    expect(await eventCount(request.id, "leave.cancelled")).toBe(0)
  })

  it("approve first, leave already started: cancel gets 409", async () => {
    const request = await pending(unpaid, july(6), july(7))
    const result = await race(
      "LeaveRequest",
      [request.id],
      () => decide("approve", request.id, hr),
      () => decide("cancel", request.id, employee)
    )
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await statusOf(request.id)).toBe("APPROVED")
  })

  // Existing rule: an employee may cancel approved leave that has not started.
  // So this is a valid later step, not a lost race, and it ends cancelled.
  it("approve first, leave not started: cancel still works, one after the other", async () => {
    const request = await pending(annual, march(1), march(3))
    const result = await race(
      "LeaveRequest",
      [request.id],
      () => decide("approve", request.id, hr),
      () => decide("cancel", request.id, employee)
    )
    expect([result.first.status, result.second.status]).toEqual([200, 200])
    expect(result.overlapped).toBe(2)
    expect(await statusOf(request.id)).toBe("CANCELLED")
    expect(await balanceLeft()).toBe(5)
  })

  it("undoes the decision and emails nobody when a later write fails", async () => {
    const request = await pending(unpaid, march(1), march(2))
    const reply = await withFailingInserts("Event", () => decide("approve", request.id, hr))
    expect(reply.status).toBe(500)
    expect(await prisma.leaveRequest.findUnique({ where: { id: request.id } })).toMatchObject({
      status: "PENDING",
      approvedBy: null,
      decidedAt: null,
    })
    expect(await emailsAbout(request.id)).toEqual([])
  })

  it("keeps role and ownership checks", async () => {
    const request = await pending(unpaid, march(1), march(2))
    const stranger = await person("EMPLOYEE")
    expect((await decide("approve", request.id, employee)).status).toBe(403)
    expect((await decide("cancel", request.id, stranger)).status).toBe(403)
    expect((await decide("revert", request.id, hr)).status).toBe(409)
    expect(await statusOf(request.id)).toBe("PENDING")
  })
})

describe("one balance, two requests", () => {
  it("approves one of two three-day requests against five days", async () => {
    const a = await pending(annual, march(1), march(3))
    const b = await pending(annual, march(10), march(12))
    const result = await race(
      "LeaveRequest",
      [a.id, b.id],
      () => decide("approve", a.id, hr),
      () => decide("approve", b.id, otherHr)
    )

    expect([result.first.status, result.second.status].sort()).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await balanceLeft()).toBe(2)
    expect((await emailsAbout(a.id)).length + (await emailsAbout(b.id)).length).toBe(1)
  })

  it("accepts one of two three-day requests sent together, because pending days are held", async () => {
    const apply = (from: string, to: string) =>
      call("post", "/api/leave/requests", employee, { leaveTypeId: annual, startDate: from, endDate: to })
    const result = await race(
      "Employee",
      [employee.employeeId],
      () => apply(march(1), march(3)),
      () => apply(march(10), march(12))
    )

    expect([result.first.status, result.second.status]).toEqual([201, 400])
    expect(result.second.body.error).toMatch(/only 2 remain/)
    expect(result.overlapped).toBe(2)
    expect(await prisma.leaveRequest.count()).toBe(1)
  })

  it("approves one of two requests for the same dates", async () => {
    const a = await pending(unpaid, march(1), march(3))
    const b = await pending(unpaid, march(3), march(5))
    const result = await race(
      "LeaveRequest",
      [a.id, b.id],
      () => decide("approve", a.id, hr),
      () => decide("approve", b.id, otherHr)
    )
    expect([result.first.status, result.second.status].sort()).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.leaveRequest.count({ where: { status: "APPROVED" } })).toBe(1)
  })

  it.each([
    ["cancel", () => employee],
    ["revert", () => hr],
  ] as const)("gives the days back once when %s is pressed twice", async (action, who) => {
    const request = await pending(annual, march(1), march(3))
    expect((await decide("approve", request.id, hr)).status).toBe(200)
    expect(await balanceLeft()).toBe(2)

    const press = () => decide(action, request.id, who())
    const result = await race("LeaveRequest", [request.id], press, press)
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await statusOf(request.id)).toBe("CANCELLED")
    expect(await balanceLeft()).toBe(5)
  })
})

describe("a leave decision against payroll closing the month", () => {
  const approveRun = (run: { id: string; submittedAt: Date | null }) =>
    call("post", `/api/payroll/runs/${run.id}/approve`, admin, { submittedAt: run.submittedAt!.toISOString() })

  it("month closes first: the leave gets 409 and changes nothing", async () => {
    const run = await payrollRun(employee)
    const request = await pending(unpaid, july(6), july(7))

    // The leave decision is stopped on its own row while payroll goes through.
    const gate = await Gate.hold("LeaveRequest", [request.id])
    const leave = decide("approve", request.id, hr)
    const stopped = await gate.waiting(1)
    const payroll = await approveRun(run).finally(() => gate.open())

    expect(stopped).toBe(1)
    expect(payroll.status).toBe(200)
    expect((await leave).status).toBe(409)
    expect(await statusOf(request.id)).toBe("PENDING")
    expect(await eventCount(request.id, "leave.approved")).toBe(0)
    expect(await emailsAbout(request.id)).toEqual([])
  })

  it("leave commits first: payroll waits for it, then closes the month", async () => {
    const run = await payrollRun(employee)
    const request = await pending(unpaid, july(6), july(7))
    const result = await race(
      "Employee",
      [employee.employeeId],
      () => decide("approve", request.id, hr),
      () => approveRun(run)
    )
    expect([result.first.status, result.second.status]).toEqual([200, 200])
    expect(result.overlapped).toBe(2)

    const leave = await prisma.leaveRequest.findUniqueOrThrow({ where: { id: request.id } })
    const closed = await prisma.payrollRun.findUniqueOrThrow({ where: { id: run.id } })
    expect(leave.status).toBe("APPROVED")
    expect(closed.status).toBe("APPROVED")
    // Both times come from the same process, so they can be compared.
    expect(leave.decidedAt!.getTime()).toBeLessThanOrEqual(closed.approvedAt!.getTime())
  })

  it("checks a closed month in the middle of a long leave", async () => {
    const run = await payrollRun(employee)
    expect((await approveRun(run)).status).toBe(200)
    const request = await pending(unpaid, "2026-06-20", "2026-08-10")
    expect((await decide("approve", request.id, hr)).status).toBe(409)
    expect(await statusOf(request.id)).toBe("PENDING")
  })

  it("refuses a late adjustment or holiday that was waiting while the month closed", async () => {
    const run = await payrollRun(employee)
    const gate = await Gate.hold("PayrollRun", [run.id])
    const payroll = approveRun(run)
    const payrollStopped = await gate.waiting(1)
    const adjustment = call("post", "/api/payroll/adjustments", hr, {
      employeeId: employee.employeeId, month: 7, year: 2026, kind: "EARNING",
      code: "BONUS", label: "Bonus", currency: "BDT", amount: "100.00", reason: "Test",
    })
    const holiday = call("post", "/api/attendance/holidays", hr, { name: "Late", date: july(20), type: "GENERAL" })
    const allStopped = await gate.waiting(3)
    await gate.open()

    expect([payrollStopped, allStopped]).toEqual([1, 3])
    expect((await payroll).status).toBe(200)
    expect((await adjustment).status).toBe(409)
    expect((await holiday).status).toBe(409)
    expect(await prisma.payrollAdjustment.count()).toBe(0)
    expect(await prisma.holiday.count()).toBe(0)
  })
})
