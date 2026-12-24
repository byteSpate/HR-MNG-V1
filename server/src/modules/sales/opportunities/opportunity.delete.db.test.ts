import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { SalesRole } from "../../../generated/prisma/client"
import { call, emptyDatabase, person, race, type Person } from "../../../test/db.testkit"
import { clearPermissionCache } from "../sales.permissions"

let owner: Person
let collaborator: Person
let stranger: Person
let salesAdmin: Person
let superAdmin: Person
let accountId: string
let serial = 0

beforeEach(async () => {
  await emptyDatabase()
  owner = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  collaborator = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  stranger = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  salesAdmin = await person("EMPLOYEE", { salesRole: SalesRole.SALES_ADMIN })
  superAdmin = await person("SUPER_ADMIN")
  accountId = (await prisma.salesAccount.create({
    data: {
      name: "Rising Group", ownerEmployeeId: owner.employeeId,
      assignments: { create: { employeeId: collaborator.employeeId, assignedBy: owner.userId } },
    },
  })).id
})
afterAll(() => prisma.$disconnect())

const deal = (over: object = {}) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-D${++serial}`, salesAccountId: accountId, name: "Wrong track", track: "NETWORKING",
      stage: "ON_DECK", ownerEmployeeId: owner.employeeId, ...over,
    },
  })
const project = (opportunityId: string, over: object = {}) =>
  prisma.project.create({
    data: {
      serial: `BS-PRJ-D${++serial}`, name: "Work", opportunityId, salesAccountId: accountId,
      managerEmployeeId: owner.employeeId, ...over,
    },
  })
const remove = (id: string, who: Person) => call("delete", `/api/sales/opportunities/${id}`, who)
const exists = async (id: string) => (await prisma.opportunity.count({ where: { id } })) === 1

describe("who may delete an open Opportunity", () => {
  it("the account Owner, a collaborator, a Sales Admin and a Super Admin", async () => {
    for (const who of [owner, collaborator, salesAdmin, superAdmin]) {
      const opp = await deal()
      expect((await remove(opp.id, who)).status).toBe(204)
      expect(await exists(opp.id)).toBe(false)
    }
  })

  it("nobody who does not work the account", async () => {
    const opp = await deal()
    expect((await remove(opp.id, stranger)).status).toBe(404)
    expect(await exists(opp.id)).toBe(true)
  })

  it("no Sales User once a Sales Admin has turned the switch off", async () => {
    await prisma.salesPermission.create({ data: { key: "opportunity.delete", enabled: false, updatedBy: salesAdmin.userId } })
    clearPermissionCache()
    const opp = await deal()
    expect((await remove(opp.id, owner)).status).toBe(403)
    expect((await remove(opp.id, salesAdmin)).status).toBe(204)
    await prisma.salesPermission.deleteMany()
    clearPermissionCache()
  })
})

it("takes everything that belongs only to the deal, and keeps tasks and meetings on the account", async () => {
  const opp = await deal()
  await prisma.opportunityLine.create({ data: { opportunityId: opp.id, product: "Router" } })
  await prisma.opportunityQuote.create({ data: { opportunityId: opp.id, amount: "500", quotedOn: new Date("2026-12-01"), stage: "ON_DECK", createdBy: owner.userId, updatedBy: owner.userId } })
  await prisma.salesComment.create({ data: { entity: "OPPORTUNITY", entityId: opp.id, kind: "GENERAL", body: "Hello", authorUserId: owner.userId } })
  const kept = await prisma.salesComment.create({ data: { entity: "SALES_ACCOUNT", entityId: accountId, kind: "GENERAL", body: "Keep", authorUserId: owner.userId } })
  const day = new Date("2026-12-30")
  const task = await prisma.salesTask.create({
    data: { origin: "SELF", title: "Call", salesAccountId: accountId, opportunityId: opp.id, dueOn: day, priority: "NORMAL", assignedToEmployeeId: owner.employeeId },
  })

  expect((await remove(opp.id, owner)).status).toBe(204)

  expect(await prisma.opportunityLine.count()).toBe(0)
  expect(await prisma.opportunityQuote.count()).toBe(0)
  expect((await prisma.salesComment.findMany()).map((c) => c.id)).toEqual([kept.id])
  expect(await prisma.salesTask.findUniqueOrThrow({ where: { id: task.id } })).toMatchObject({ opportunityId: null, salesAccountId: accountId })

  const audit = await prisma.auditLog.findFirstOrThrow({ where: { entity: "OPPORTUNITY", entityId: opp.id, action: "DELETE" } })
  expect(audit.changedBy).toBe(owner.userId)
  expect(audit.before).toMatchObject({ serial: opp.serial, name: "Wrong track", track: "NETWORKING", products: ["Router"] })
  // The deal's own story is gone, so the account's Timeline keeps the fact.
  const event = await prisma.event.findFirstOrThrow({ where: { type: "sales.opportunity.deleted" } })
  expect(event).toMatchObject({ entity: "SALES_ACCOUNT", entityId: accountId, subjectEmployeeId: owner.employeeId })
})

describe("a closed Opportunity", () => {
  it("is deleted by a Sales Admin or Super Admin only", async () => {
    for (const status of ["WON", "LOST", "CANCELLED"] as const) {
      const opp = await deal({ status })
      const refused = await remove(opp.id, owner)
      expect(refused.status).toBe(403)
      expect(refused.body.error).toMatch(/Sales Admin/)
      expect((await remove(opp.id, salesAdmin)).status).toBe(204)
    }
  })

  it("takes its project with it when nobody has worked on it", async () => {
    const opp = await deal({ status: "WON", saleType: "PROJECT" })
    await project(opp.id)
    expect((await remove(opp.id, superAdmin)).status).toBe(204)
    expect(await prisma.project.count()).toBe(0)
  })
})

describe("what stops a delete, for everybody", () => {
  const refused = async (id: string, words: RegExp) => {
    const res = await remove(id, superAdmin)
    expect(res.status).toBe(409)
    expect(res.body.error).toMatch(words)
    expect(await exists(id)).toBe(true)
  }

  it("a project with work in it", async () => {
    const opp = await deal({ status: "WON", saleType: "PROJECT" })
    await project(opp.id, { status: "IN_PROGRESS" })
    await refused(opp.id, /project/i)
  })

  it("a delivered product", async () => {
    const opp = await deal({ status: "WON", saleType: "PRODUCT" })
    await prisma.opportunityLine.create({ data: { opportunityId: opp.id, product: "Router", deliveredOn: new Date("2026-12-01") } })
    await refused(opp.id, /delivered/i)
  })

  it("money, even a cancelled customer PO", async () => {
    const opp = await deal({ status: "WON", saleType: "PRODUCT" })
    const customer = await prisma.customer.create({ data: { legalName: "Rising Group" } })
    await prisma.customerPo.create({
      data: { opportunityId: opp.id, customerId: customer.id, customerPoNumber: "PO-1", serial: "CPO-1", date: new Date("2026-12-01"), status: "CANCELLED", createdBy: owner.userId },
    })
    await refused(opp.id, /money/i)
  })

  it("a Hand-over to the Software team, until the Software deal is gone", async () => {
    const source = await deal()
    const software = await deal({ track: "SOFTWARE_DEVELOPMENT", handedOverFromId: source.id })
    await refused(source.id, new RegExp(software.serial))
    expect((await remove(software.id, owner)).status).toBe(204)
    expect((await remove(source.id, owner)).status).toBe(204)
  })
})

it("answers two people deleting at once: one succeeds, the other is told it is gone", async () => {
  const opp = await deal()
  const result = await race("Opportunity", [opp.id], () => remove(opp.id, owner), () => remove(opp.id, superAdmin))
  expect(result.overlapped).toBe(2)
  expect([result.first.status, result.second.status]).toEqual([204, 404])
  expect(await prisma.auditLog.count({ where: { action: "DELETE", entity: "OPPORTUNITY" } })).toBe(1)
})
