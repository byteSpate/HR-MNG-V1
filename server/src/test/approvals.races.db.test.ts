/**
 * P0-04: the other approval paths, against a real PostgreSQL. Each pair of
 * decisions on one record must give one 200, one 409 and one set of effects.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../config/prisma"
import { auditCount, call, emptyDatabase, ledger, payrollRun, person, race, type Person } from "./db.testkit"

let admin: Person
let hr: Person
let finance: Person
let employee: Person

const spentOn = new Date("2026-07-10T00:00:00.000Z")

beforeEach(async () => {
  await emptyDatabase()
  await ledger()
  admin = await person("SUPER_ADMIN")
  hr = await person("HR_ADMIN")
  finance = await person("FINANCE_OFFICER")
  employee = await person("EMPLOYEE")
})
afterAll(() => prisma.$disconnect())

/** The version on the approver's page, read before the race starts. */
let seen: string

async function claim(over: object = {}) {
  const category = await prisma.expenseCategory.create({ data: { code: "OTHER_T", name: "Other test" } })
  const created = await prisma.expenseClaim.create({
    data: { employeeId: employee.employeeId, categoryId: category.id, amount: 1200, expenseDate: spentOn, ...over },
  })
  const list = await call("get", "/api/expenses", finance)
  seen = list.body.find((c: { id: string }) => c.id === created.id).version
  return created
}

interface Kind {
  table: string
  make: () => Promise<{ id: string }>
  approve: (id: string) => Promise<{ status: number; body: any }>
  reject: (id: string) => Promise<{ status: number; body: any }>
  status: (id: string) => Promise<string>
}

const kinds: Record<string, Kind> = {
  "expense claim": {
    table: "ExpenseClaim",
    make: claim,
    approve: (id) => call("patch", `/api/expenses/${id}/approve`, finance, { version: seen }),
    reject: (id) => call("patch", `/api/expenses/${id}/reject`, admin, { note: "No", version: seen }),
    status: async (id) => (await prisma.expenseClaim.findUniqueOrThrow({ where: { id } })).status,
  },
  "attendance day": {
    table: "Attendance",
    make: () =>
      prisma.attendance.create({
        data: {
          employeeId: employee.employeeId,
          date: spentOn,
          checkIn: new Date("2026-07-10T03:00:00.000Z"),
          checkOut: new Date("2026-07-10T12:00:00.000Z"),
        },
      }),
    approve: (id) => call("patch", `/api/attendance/${id}/approve`, hr, {}),
    reject: (id) => call("patch", `/api/attendance/${id}/reject`, admin, { note: "No" }),
    status: async (id) => (await prisma.attendance.findUniqueOrThrow({ where: { id } })).approval,
  },
  "asset request": {
    table: "AssetRequest",
    make: () =>
      prisma.assetRequest.create({
        data: {
          employee: { connect: { id: employee.employeeId } },
          category: { create: { code: "LAPTOP_T", name: "Laptop test", classification: "IT" } },
          reason: "Old one broke",
        },
      }),
    approve: (id) => call("patch", `/api/assets/requests/${id}/approve`, admin, {}),
    reject: (id) => call("patch", `/api/assets/requests/${id}/reject`, admin, { note: "No" }),
    status: async (id) => (await prisma.assetRequest.findUniqueOrThrow({ where: { id } })).status,
  },
  "national ID change": {
    table: "EmployeeChangeRequest",
    make: () =>
      prisma.employeeChangeRequest.create({
        data: { employeeId: employee.employeeId, field: "NATIONAL_ID", newValue: "TEST-ID-1" },
      }),
    approve: (id) => call("patch", `/api/employees/national-id-requests/${id}/approve`, hr, {}),
    reject: (id) => call("patch", `/api/employees/national-id-requests/${id}/reject`, admin, { note: "No" }),
    status: async (id) => (await prisma.employeeChangeRequest.findUniqueOrThrow({ where: { id } })).status,
  },
}

describe.each(Object.entries(kinds))("%s", (_name, kind) => {
  it("approve first: reject gets 409", async () => {
    const { id } = await kind.make()
    const result = await race(kind.table, [id], () => kind.approve(id), () => kind.reject(id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await kind.status(id)).toBe("APPROVED")
  })

  it("reject first: approve gets 409", async () => {
    const { id } = await kind.make()
    const result = await race(kind.table, [id], () => kind.reject(id), () => kind.approve(id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await kind.status(id)).toBe("REJECTED")
  })
})

describe("money behind the decision", () => {
  it("a rejected claim has no ledger entry", async () => {
    const { id } = await claim()
    await race("ExpenseClaim", [id], () => kinds["expense claim"].reject(id), () => kinds["expense claim"].approve(id))
    expect(await prisma.journal.count({ where: { sourceRefId: id } })).toBe(0)
    expect(await auditCount(id, "APPROVE")).toBe(0)
  })

  it("a rejected national ID is not written to the employee", async () => {
    const { id } = await kinds["national ID change"].make()
    const { approve, reject } = kinds["national ID change"]
    await race("EmployeeChangeRequest", [id], () => reject(id), () => approve(id))
    expect((await prisma.employee.findUniqueOrThrow({ where: { id: employee.employeeId } })).nationalId).toBeNull()
  })

  it("an approved claim cannot be changed by its owner in the same moment", async () => {
    const { id } = await claim()
    const result = await race(
      "ExpenseClaim",
      [id],
      () => kinds["expense claim"].approve(id),
      () => call("patch", `/api/expenses/${id}`, employee, { amount: "9999.00" })
    )
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect((await prisma.expenseClaim.findUniqueOrThrow({ where: { id } })).amount.toFixed(2)).toBe("1200.00")
  })

  it("Finance does not approve an amount that changed under them", async () => {
    const { id } = await claim()
    const result = await race(
      "ExpenseClaim",
      [id],
      () => call("patch", `/api/expenses/${id}`, employee, { amount: "9999.00" }),
      () => kinds["expense claim"].approve(id)
    )
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await kinds["expense claim"].status(id)).toBe("PENDING")
    expect(await prisma.journal.count({ where: { sourceRefId: id } })).toBe(0)
  })
})

describe("a claim page left open from before", () => {
  const { approve, reject, status } = kinds["expense claim"]

  it.each([
    ["the amount", { amount: "5000.00" }],
    ["the description", { description: "Something else" }],
  ])("cannot decide after the owner changed %s", async (_what, change) => {
    const { id } = await claim()
    expect((await call("patch", `/api/expenses/${id}`, employee, change)).status).toBe(200)

    for (const reply of [await approve(id), await reject(id)]) {
      expect(reply.status).toBe(409)
      expect(reply.body.error).toMatch(/Refresh the page/)
    }
    const sweep = await call("post", "/api/expenses/batch-approve", finance, { claimIds: [id], versions: { [id]: seen } })
    expect(sweep.body).toMatchObject({ approved: [], failed: [{ id }] })
    expect(await status(id)).toBe("PENDING")
    expect(await prisma.journal.count({ where: { sourceRefId: id } })).toBe(0)

    const list = await call("get", "/api/expenses", finance)
    seen = list.body[0].version
    expect((await approve(id)).status).toBe(200)
  })

  it("cannot decide after a receipt was swapped", async () => {
    const { id } = await claim()
    await prisma.expenseAttachment.create({
      data: { claimId: id, publicId: "race-test", fileName: "new.pdf", bytes: 1, format: "pdf" },
    })
    expect((await approve(id)).status).toBe(409)
  })
})

describe("attendance in a month that payroll has closed", () => {
  const day = () =>
    prisma.attendance.create({
      data: {
        employeeId: employee.employeeId,
        date: spentOn,
        checkIn: new Date("2026-07-10T03:00:00.000Z"),
        checkOut: new Date("2026-07-10T12:00:00.000Z"),
      },
    })
  const approveRun = (run: { id: string; submittedAt: Date | null }) =>
    call("post", `/api/payroll/runs/${run.id}/approve`, admin, { submittedAt: run.submittedAt!.toISOString() })
  const correct = (id: string) =>
    call("patch", `/api/attendance/${id}`, hr, { checkOut: "15:00", note: "Left early" })
  const addDay = (date: string) =>
    call("post", "/api/attendance/manual", hr, {
      employeeId: employee.employeeId, date, checkIn: "09:00", checkOut: "18:00", note: "Device was down",
    })

  it("refuses a correction, a new day and a rejection, and says what to do", async () => {
    const row = await day()
    expect((await approveRun(await payrollRun(employee))).status).toBe(200)

    for (const reply of [await correct(row.id), await addDay("2026-07-13"), await kinds["attendance day"].reject(row.id)]) {
      expect(reply.status).toBe(409)
      expect(reply.body.error).toMatch(/July 2026.*adjustment to the next payroll/)
    }
    expect(await prisma.attendance.findMany()).toEqual([row])
    expect(await prisma.attendanceAudit.count()).toBe(0)
  })

  it("still lets an old waiting day be approved, because that changes no pay", async () => {
    const row = await day()
    expect((await approveRun(await payrollRun(employee))).status).toBe(200)
    expect((await kinds["attendance day"].approve(row.id)).status).toBe(200)
  })

  it("allows changes while payroll is only submitted, and in other months", async () => {
    const row = await day()
    const run = await payrollRun(employee)
    expect((await correct(row.id)).status).toBe(200)
    expect((await approveRun(run)).status).toBe(200)
    expect((await addDay("2026-08-03")).status).toBe(201)
  })

  it("refuses a correction that was waiting while the month closed", async () => {
    const row = await day()
    const run = await payrollRun(employee)
    const result = await race("PayrollRun", [run.id], () => approveRun(run), () => correct(row.id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.attendance.findMany()).toEqual([row])
  })

  it("payroll waits for a correction that started first", async () => {
    const row = await day()
    const run = await payrollRun(employee)
    const result = await race("Attendance", [row.id], () => correct(row.id), () => approveRun(run))
    expect([result.first.status, result.second.status]).toEqual([200, 200])
    expect(result.overlapped).toBe(2)
  })
})

describe("settlement", () => {
  let leaver: Person

  async function draft() {
    const structure = await prisma.salaryStructure.create({ data: { name: "Flat", basic: 30000 } })
    leaver = await person("EMPLOYEE", { structureId: structure.id, lastWorkingDay: new Date("2026-07-31T00:00:00.000Z") })
    const reply = await calculate()
    expect(reply.status).toBeLessThan(300)
    seen = reply.body.version
    return prisma.settlement.findFirstOrThrow({ where: { employeeId: leaver.employeeId } })
  }
  const calculate = () => call("post", `/api/settlements/${leaver.employeeId}/calculate`, finance, {})
  const approve = (id: string) => call("post", `/api/settlements/id/${id}/approve`, admin, { version: seen })
  const reject = (id: string) => call("post", `/api/settlements/id/${id}/reject`, admin, { note: "No", version: seen })
  const pay = (id: string) => call("post", `/api/settlements/id/${id}/pay`, finance, {})

  it("approve first: reject gets 409", async () => {
    const { id } = await draft()
    const result = await race("Settlement", [id], () => approve(id), () => reject(id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await auditCount(id, "REJECT")).toBe(0)
  })

  it("sent back first: approve gets 409 until the approver has seen the note", async () => {
    const { id } = await draft()
    const result = await race("Settlement", [id], () => reject(id), () => approve(id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.journal.count({ where: { sourceRefId: id } })).toBe(0)

    seen = result.first.body.version
    expect((await approve(id)).status).toBe(200)
  })

  it("an old page cannot approve figures that Finance changed", async () => {
    const { id } = await draft()
    const changed = await call("patch", `/api/settlements/id/${id}`, finance, { gratuity: "500.00", reason: "Agreed" })
    expect(changed.status).toBe(200)
    expect((await approve(id)).status).toBe(409)
    seen = changed.body.version
    expect((await approve(id)).status).toBe(200)
  })

  it("approve first: a new calculation does not delete the approved settlement", async () => {
    const { id } = await draft()
    const result = await race("Settlement", [id], () => approve(id), calculate)
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.settlement.findMany({ where: { employeeId: leaver.employeeId } })).toEqual([
      expect.objectContaining({ id, status: "APPROVED" }),
    ])
  })

  it("pays once when two people press Pay", async () => {
    const { id } = await draft()
    expect((await approve(id)).status).toBe(200)
    const result = await race("Settlement", [id], () => pay(id), () => pay(id))
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await prisma.journal.count({ where: { sourceRefId: id, sourceEvent: "PAYMENT" } })).toBe(1)
    expect(await auditCount(id, "PAY")).toBe(1)
  })
})
