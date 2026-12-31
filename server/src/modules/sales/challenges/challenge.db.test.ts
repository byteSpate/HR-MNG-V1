import { afterAll, beforeEach, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let owner: Person
let helper: Person
let stranger: Person
let manager: Person
let accountId: string
let dealId: string
let otherDealId: string

const deal = (serial: string, salesAccountId: string, ownerEmployeeId: string) =>
  prisma.opportunity.create({ data: { serial, salesAccountId, name: `Deal ${serial}`, ownerEmployeeId, stage: "ON_DECK" } })

beforeEach(async () => {
  await emptyDatabase()
  owner = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  helper = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  stranger = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  manager = await person("EMPLOYEE", { salesRole: "SALES_MANAGER" })
  accountId = (await prisma.salesAccount.create({
    data: { name: "Delta Freight", ownerEmployeeId: owner.employeeId, assignments: { create: { employeeId: helper.employeeId } } },
  })).id
  const other = await prisma.salesAccount.create({ data: { name: "Green Leaf", ownerEmployeeId: stranger.employeeId } })
  dealId = (await deal("T-1", accountId, owner.employeeId)).id
  otherDealId = (await deal("T-2", other.id, stranger.employeeId)).id
})
afterAll(() => prisma.$disconnect())

const path = () => `/api/sales/accounts/${accountId}/challenges`

it("lets the owner, a collaborator and a Sales Manager add one, and nobody else", async () => {
  for (const who of [owner, helper, manager]) {
    expect((await call("post", path(), who, { text: "Mail goes down every week" })).status).toBe(201)
  }
  expect((await call("post", path(), stranger, { text: "Mail goes down every week" })).status).toBe(404)
  expect((await call("get", path(), owner)).body).toHaveLength(3)
})

it("links only an Opportunity on the same account, and hides it from people who cannot open deals", async () => {
  const wrong = await call("post", path(), owner, { text: "No backup", opportunityId: otherDealId })
  expect(wrong.status).toBe(400)
  expect(wrong.body.error).toBe("That Opportunity is not on this account. Pick one from this account.")

  await call("post", path(), owner, { text: "No backup", opportunityId: dealId })
  expect((await call("get", path(), helper)).body[0].opportunity).toMatchObject({ id: dealId, serial: "T-1" })
  const seen = await call("get", path(), stranger)
  expect(seen.body[0]).toMatchObject({ text: "No backup", opportunity: null, opportunityHidden: true })
  expect(JSON.stringify((await call("get", `/api/sales/accounts/${accountId}/history`, stranger)).body)).not.toContain("Deal T-1")
})

it("marks one solved, opens it again, and removes a deleted one from the list", async () => {
  const { id } = (await call("post", path(), owner, { text: "No backup" })).body
  expect((await call("patch", `/api/sales/challenges/${id}`, stranger, { solved: true })).status).toBe(404)
  expect((await call("patch", `/api/sales/challenges/${id}`, owner, { solved: true })).body.solvedAt).not.toBeNull()
  expect((await call("patch", `/api/sales/challenges/${id}`, owner, { solved: false })).body.solvedAt).toBeNull()
  expect((await call("patch", `/api/sales/challenges/${id}`, owner, {})).status).toBe(400)

  expect((await call("delete", `/api/sales/challenges/${id}`, owner)).status).toBe(204)
  expect((await call("get", path(), owner)).body).toEqual([])
  expect((await call("delete", `/api/sales/challenges/${id}`, owner)).status).toBe(404)
  expect(JSON.stringify((await call("get", `/api/sales/accounts/${accountId}/history`, owner)).body)).toContain("No backup")
})
