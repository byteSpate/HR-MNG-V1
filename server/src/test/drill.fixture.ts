/**
 * Made-up data for `scripts/restore-drill.sh`, created through the real API
 * so that its audit rows, events and ledger entries are the real shape.
 */

import { expect, it } from "vitest"

import prisma from "../config/prisma"
import { call, emptyDatabase, ledger, payrollRun, person } from "./db.testkit"

it("fills the source database", async () => {
  await emptyDatabase()
  await ledger()
  const admin = await person("SUPER_ADMIN")
  const hr = await person("HR_ADMIN")
  const finance = await person("FINANCE_OFFICER")
  const employee = await person("EMPLOYEE")

  const type = await prisma.leaveType.create({
    data: { code: "ANNUAL_T", name: "Annual", annualQuota: 5, eligibleFor: ["FULL_TIME"], countsHolidays: true },
  })
  const requests = await Promise.all(
    [["2026-07-06", "2026-07-08"], ["2026-07-20", "2026-07-21"], ["2026-07-27", "2026-07-27"]].map(([from, to]) =>
      prisma.leaveRequest.create({
        data: { employeeId: employee.employeeId, leaveTypeId: type.id, startDate: new Date(from), endDate: new Date(to) },
      })
    )
  )
  expect((await call("patch", `/api/leave/requests/${requests[0].id}/approve`, hr, {})).status).toBe(200)
  expect((await call("patch", `/api/leave/requests/${requests[1].id}/reject`, hr, { note: "Busy week" })).status).toBe(200)

  const run = await payrollRun(employee)
  const approved = await call("post", `/api/payroll/runs/${run.id}/approve`, admin, {
    submittedAt: run.submittedAt!.toISOString(),
  })
  expect(approved.status).toBe(200)
  expect((await call("post", `/api/payroll/runs/${run.id}/disburse`, finance)).status).toBe(200)
  await prisma.$disconnect()
})
