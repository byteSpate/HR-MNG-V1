/**
 * P0-01: two people acting on one payroll run, against a real PostgreSQL.
 * Every race is forced by a held row and checked for real overlap.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import {
  auditCount,
  call,
  emptyDatabase,
  eventCount,
  ledger,
  payrollRun,
  person,
  race,
  withFailingInserts,
  type Person,
} from "../../test/db.testkit"

let admin: Person
let otherAdmin: Person
let finance: Person
let employee: Person

beforeEach(async () => {
  await emptyDatabase()
  await ledger()
  admin = await person("SUPER_ADMIN")
  otherAdmin = await person("SUPER_ADMIN")
  finance = await person("FINANCE_OFFICER")
  employee = await person("EMPLOYEE")
})
afterAll(() => prisma.$disconnect())

type Run = { id: string; submittedAt: Date | null }
const version = (run: Run) => run.submittedAt!.toISOString()
const approve = (run: Run, who: Person | null = admin, submittedAt = version(run)) =>
  call("post", `/api/payroll/runs/${run.id}/approve`, who, { submittedAt })
const reject = (run: Run, who: Person | null = admin, submittedAt = version(run)) =>
  call("post", `/api/payroll/runs/${run.id}/reject`, who, { note: "Check the figures", submittedAt })

const journals = (run: Run, sourceEvent: "ACCRUAL" | "PAYMENT") =>
  prisma.journal.findMany({
    where: { sourceModule: "PAYROLL", sourceRefId: run.id, sourceEvent },
    include: { lines: true },
  })
const stored = (run: Run) => prisma.payrollRun.findUniqueOrThrow({ where: { id: run.id } })

async function expectApprovedOnce(run: Run, by: Person) {
  expect(await stored(run)).toMatchObject({ status: "APPROVED", approvedBy: by.userId })
  const accruals = await journals(run, "ACCRUAL")
  expect(accruals).toHaveLength(1)
  const debit = accruals[0].lines.reduce((sum, line) => sum + Number(line.debit), 0)
  expect(debit).toBe(30000)
  expect(await auditCount(run.id, "APPROVE")).toBe(1)
  expect(await eventCount(run.id, "payroll.run.approved")).toBe(1)
  expect(await prisma.event.count({ where: { type: "payslip.published" } })).toBe(1)
}

async function expectNoApprovalEffects(run: Run) {
  expect(await stored(run)).toMatchObject({ approvedBy: null, approvedAt: null })
  expect(await journals(run, "ACCRUAL")).toHaveLength(0)
  expect(await auditCount(run.id, "APPROVE")).toBe(0)
  expect(await eventCount(run.id, "payroll.run.approved")).toBe(0)
  expect(await prisma.event.count({ where: { type: "payslip.published" } })).toBe(0)
}

describe("two decisions on one submitted run", () => {
  it("approve first: reject gets 409 and leaves nothing behind", async () => {
    const run = await payrollRun(employee)
    const result = await race("PayrollRun", [run.id], () => approve(run), () => reject(run, otherAdmin))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    await expectApprovedOnce(run, admin)
    expect(await auditCount(run.id, "REJECT")).toBe(0)
    expect(await eventCount(run.id, "payroll.run.rejected")).toBe(0)
  })

  it("reject first: approve gets 409 and posts no salary entry", async () => {
    const run = await payrollRun(employee)
    const result = await race("PayrollRun", [run.id], () => reject(run), () => approve(run, otherAdmin))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await stored(run)).toMatchObject({ status: "DRAFT", rejectionNote: "Check the figures" })
    await expectNoApprovalEffects(run)
    expect(await auditCount(run.id, "REJECT")).toBe(1)
    expect(await eventCount(run.id, "payroll.run.rejected")).toBe(1)
  })

  it("two approvals: one wins", async () => {
    const run = await payrollRun(employee)
    const result = await race("PayrollRun", [run.id], () => approve(run), () => approve(run, otherAdmin))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    await expectApprovedOnce(run, admin)
  })

  it("two rejections: one wins", async () => {
    const run = await payrollRun(employee)
    const result = await race("PayrollRun", [run.id], () => reject(run), () => reject(run, otherAdmin))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await auditCount(run.id, "REJECT")).toBe(1)
    expect(await eventCount(run.id, "payroll.run.rejected")).toBe(1)
  })
})

describe("a page left open from before", () => {
  it("cannot decide a run that was sent again", async () => {
    const run = await payrollRun(employee)
    const oldTab = version(run)
    expect((await reject(run)).status).toBe(200)
    expect((await call("post", `/api/payroll/runs/${run.id}/submit`, finance)).status).toBe(200)

    for (const late of [await approve(run, otherAdmin, oldTab), await reject(run, otherAdmin, oldTab)]) {
      expect(late.status).toBe(409)
      expect(late.body.error).toMatch(/refresh/i)
    }
    expect((await stored(run)).status).toBe("SUBMITTED")
    await expectNoApprovalEffects(run)

    const fresh = await call("get", `/api/payroll/runs/${run.id}`, admin)
    expect((await approve(run, admin, fresh.body.submittedAt)).status).toBe(200)
    await expectApprovedOnce(run, admin)
  })

  it("is asked to refresh when it sends no version at all", async () => {
    const run = await payrollRun(employee)
    const reply = await call("post", `/api/payroll/runs/${run.id}/approve`, admin)
    expect(reply.status).toBe(409)
    expect(reply.body.error).toMatch(/refresh/i)
    await expectNoApprovalEffects(run)
  })
})

describe("a failure after the run is claimed", () => {
  it.each(["Journal", "Event"] as const)("undoes the whole approval when the %s write fails", async (table) => {
    const run = await payrollRun(employee)
    const reply = await withFailingInserts(table, () => approve(run))

    expect(reply.status).toBe(500)
    expect((await stored(run)).status).toBe("SUBMITTED")
    await expectNoApprovalEffects(run)

    // Nothing is stuck: the same decision works once the fault is gone.
    expect((await approve(run)).status).toBe(200)
    await expectApprovedOnce(run, admin)
  })
})

describe("the other run actions", () => {
  it("pays a run once when two people press Disburse", async () => {
    const run = await payrollRun(employee)
    expect((await approve(run)).status).toBe(200)
    const disburse = () => call("post", `/api/payroll/runs/${run.id}/disburse`, finance)
    const result = await race("PayrollRun", [run.id], disburse, disburse)

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await journals(run, "PAYMENT")).toHaveLength(1)
    expect(await auditCount(run.id, "DISBURSE")).toBe(1)
  })

  it("does not delete a run that was just sent for approval", async () => {
    const run = await payrollRun(employee, "DRAFT")
    const result = await race(
      "PayrollRun",
      [run.id],
      () => call("post", `/api/payroll/runs/${run.id}/submit`, finance),
      () => call("delete", `/api/payroll/runs/${run.id}`, finance)
    )

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await stored(run)).toMatchObject({ status: "SUBMITTED", deletedAt: null })
    expect(await prisma.payslip.count({ where: { payrollRunId: run.id } })).toBe(1)
  })

  it("does not rewrite payslips after the run was sent for approval", async () => {
    const structure = await prisma.salaryStructure.create({ data: { name: "Flat", basic: 30000 } })
    await prisma.employee.updateMany({ data: { salaryStructureId: structure.id } })
    const run = await payrollRun(employee, "DRAFT")
    const before = await prisma.payslip.findMany({ where: { payrollRunId: run.id } })
    const result = await race(
      "PayrollRun",
      [run.id],
      () => call("post", `/api/payroll/runs/${run.id}/submit`, finance),
      () => call("post", `/api/payroll/runs/${run.id}/process`, finance, {})
    )

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.second.body.error).toMatch(/submitted/i)
    expect(result.overlapped).toBe(2)
    expect(await prisma.payslip.findMany({ where: { payrollRunId: run.id } })).toEqual(before)
  })

  it("refuses every decision on a deleted run", async () => {
    const run = await payrollRun(employee)
    await prisma.payrollRun.update({ where: { id: run.id }, data: { deletedAt: new Date(), activeKey: null } })
    expect((await approve(run)).status).toBe(404)
    expect((await reject(run)).status).toBe(404)
    await expectNoApprovalEffects(run)
  })

  it("keeps permission failures apart from lost races", async () => {
    const run = await payrollRun(employee)
    expect((await approve(run, null)).status).toBe(401)
    for (const who of [finance, employee]) {
      expect((await approve(run, who)).status).toBe(403)
      expect((await reject(run, who)).status).toBe(403)
    }
    expect((await stored(run)).status).toBe("SUBMITTED")
    await expectNoApprovalEffects(run)
  })
})
