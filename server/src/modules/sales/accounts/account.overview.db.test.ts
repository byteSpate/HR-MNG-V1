import { afterAll, beforeEach, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let owner: Person
let stranger: Person
let accountId: string
let dealId: string
const DAY = 86_400_000

beforeEach(async () => {
  await emptyDatabase()
  owner = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  stranger = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  accountId = (await prisma.salesAccount.create({ data: { name: "Delta Freight", ownerEmployeeId: owner.employeeId } })).id
  const base = { salesAccountId: accountId, ownerEmployeeId: owner.employeeId, stage: "ON_DECK" as const }
  dealId = (await prisma.opportunity.create({ data: { ...base, serial: "T-1", name: "Mail", amount: "1000" } })).id
  await prisma.opportunity.create({ data: { ...base, serial: "T-2", name: "Old laptops", amount: "50", status: "WON", closedAt: new Date("2020-03-01T06:00:00Z") } })
  await prisma.opportunity.create({ data: { ...base, serial: "T-3", name: "Laptops", amount: "300", status: "WON", closedAt: new Date() } })
  await prisma.salesContact.createMany({ data: [
    { salesAccountId: accountId, name: "Rahim", isChampion: true },
    { salesAccountId: accountId, name: "Gone", isEconomicBuyer: true, deletedAt: new Date() },
  ] })
  await prisma.salesMeeting.create({ data: { salesAccountId: accountId, opportunityId: dealId, title: "Quote", scheduledAt: new Date(Date.now() + DAY) } })
  const task = { salesAccountId: accountId, opportunityId: dealId, assignedToEmployeeId: owner.employeeId }
  await prisma.salesTask.createMany({ data: [
    { ...task, title: "Late", dueOn: new Date(Date.now() - 3 * DAY) },
    { ...task, title: "Later", dueOn: new Date(Date.now() + 3 * DAY) },
    { ...task, title: "Done", dueOn: new Date(Date.now() - 3 * DAY), status: "DONE" },
  ] })
  await prisma.salesComment.create({ data: { entity: "OPPORTUNITY", entityId: dealId, kind: "MANAGEMENT_NOTE", body: "Secret", authorUserId: owner.userId } })
})
afterAll(() => prisma.$disconnect())

it("adds up one account for the people who work it", async () => {
  const res = await call("get", `/api/sales/accounts/${accountId}/overview`, owner)
  expect(res.status).toBe(200)
  expect(res.body.facts).toMatchObject({
    openDealCount: 1, openDealAmount: "1000.00", wonThisYearCount: 1, wonThisYearAmount: "300.00",
    wonCount: 2, wonAmount: "350.00", lastSale: { name: "Laptops" }, nextMeeting: { title: "Quote" }, meetingsThisYear: 0,
  })
  expect(res.body.counts).toEqual({ contacts: 1, opportunities: 3, meetings: 1, tasks: 2, lateTasks: 1, remarks: 0 })
})

it("gives a person who can only look no money and no deal counts", async () => {
  const res = await call("get", `/api/sales/accounts/${accountId}/overview`, stranger)
  expect(res.body).toEqual({ facts: null, counts: { contacts: 1, opportunities: null, meetings: null, tasks: null, lateTasks: null, remarks: null } })
})

it("counts one Opportunity's tabs, without the hidden Management Note", async () => {
  const res = await call("get", `/api/sales/opportunities/${dealId}/overview`, owner)
  expect(res.body).toEqual({ counts: { documents: 0, meetings: 1, tasks: 2, lateTasks: 1, comments: 0 }, people: { champion: true, economicBuyer: false } })
  expect((await call("get", `/api/sales/opportunities/${dealId}/overview`, stranger)).status).toBe(404)
})
