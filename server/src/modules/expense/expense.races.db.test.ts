/**
 * Two finance officers deciding one expense claim at the same moment, against
 * a real PostgreSQL. Approving posts an accrual journal, so if approve and
 * reject could both succeed, a REJECTED claim would keep a posted journal.
 * Every race is forced by a held row and checked for real overlap.
 */

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { auditCount, call, emailsAbout, emptyDatabase, eventCount, ledger, person, race, type Person } from "../../test/db.testkit"
import { claimVersion } from "./expense.service"

let financeA: Person
let financeB: Person
let employee: Person

beforeEach(async () => {
  await emptyDatabase()
  await ledger()
  financeA = await person("FINANCE_OFFICER")
  financeB = await person("FINANCE_OFFICER")
  employee = await person("EMPLOYEE")
})
afterAll(() => prisma.$disconnect())

type Claim = Awaited<ReturnType<typeof pendingClaim>>

async function pendingClaim() {
  const category = await prisma.expenseCategory.create({ data: { code: "TRAVEL", name: "Travel" } })
  return prisma.expenseClaim.create({
    data: {
      employeeId: employee.employeeId,
      categoryId: category.id,
      amount: "1500.00",
      currency: "BDT",
      description: "Test taxi fare",
      expenseDate: new Date(),
      status: "PENDING",
    },
  })
}

const approve = (claim: Claim, who: Person) =>
  call("patch", `/api/expenses/${claim.id}/approve`, who, { version: claimVersion(claim) })
const reject = (claim: Claim, who: Person) =>
  call("patch", `/api/expenses/${claim.id}/reject`, who, { note: "No receipt", version: claimVersion(claim) })

const stored = (claim: Claim) => prisma.expenseClaim.findUniqueOrThrow({ where: { id: claim.id } })
const journals = (claim: Claim) => prisma.journal.count({ where: { sourceModule: "EXPENSE", sourceRefId: claim.id } })

describe("two decisions on one pending claim", () => {
  it("approve first: reject gets 409, one accrual, nothing from the reject", async () => {
    const claim = await pendingClaim()
    const result = await race("ExpenseClaim", [claim.id], () => approve(claim, financeA), () => reject(claim, financeB))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await stored(claim)).toMatchObject({ status: "APPROVED", reviewedBy: financeA.userId })
    expect(await journals(claim)).toBe(1)
    expect([await auditCount(claim.id, "APPROVE"), await auditCount(claim.id, "REJECT")]).toEqual([1, 0])
    expect([await eventCount(claim.id, "expense.approved"), await eventCount(claim.id, "expense.rejected")]).toEqual([1, 0])
  })

  it("reject first: approve gets 409 and posts no accrual", async () => {
    const claim = await pendingClaim()
    const result = await race("ExpenseClaim", [claim.id], () => reject(claim, financeB), () => approve(claim, financeA))

    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect(result.overlapped).toBe(2)
    expect(await stored(claim)).toMatchObject({ status: "REJECTED", reviewedBy: financeB.userId, fxRateToBdt: null })
    expect(await journals(claim)).toBe(0)
    expect([await auditCount(claim.id, "APPROVE"), await auditCount(claim.id, "REJECT")]).toEqual([0, 1])
    expect([await eventCount(claim.id, "expense.approved"), await eventCount(claim.id, "expense.rejected")]).toEqual([0, 1])
    // Only the rejection is emailed. The lost approval sends nothing.
    const kinds = (await emailsAbout(claim.id)).map((e) => e.kind)
    expect(kinds.every((k) => !/approv/i.test(k))).toBe(true)
  })
})
