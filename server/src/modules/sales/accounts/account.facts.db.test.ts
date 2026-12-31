import { afterAll, beforeEach, expect, it, vi } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let lead: Person
let seller: Person
let mineId: string
let otherId: string

const DAY = 86_400_000

beforeEach(async () => {
  await emptyDatabase()
  lead = await person("EMPLOYEE", { salesRole: "SALES_MANAGER" })
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  mineId = (await prisma.salesAccount.create({ data: { name: "Delta Freight", ownerEmployeeId: seller.employeeId } })).id
  otherId = (await prisma.salesAccount.create({ data: { name: "Green Leaf", ownerEmployeeId: lead.employeeId } })).id

  const now = Date.now()
  await prisma.opportunity.createMany({
    data: [
      { serial: "T-1", salesAccountId: mineId, name: "Mail", ownerEmployeeId: seller.employeeId, amount: "1000.00", stage: "ON_DECK", status: "ONGOING", lastActivityAt: new Date(now - 2 * DAY) },
      { serial: "T-2", salesAccountId: mineId, name: "Wi-Fi", ownerEmployeeId: seller.employeeId, amount: "500.00", stage: "ON_DECK", status: "ONGOING", lastActivityAt: new Date(now - 9 * DAY) },
      { serial: "T-3", salesAccountId: mineId, name: "Laptops", ownerEmployeeId: seller.employeeId, amount: "300.00", stage: "ON_DECK", status: "WON", closedAt: new Date(now - DAY), lastActivityAt: new Date(now - DAY) },
      { serial: "T-4", salesAccountId: mineId, name: "Old", ownerEmployeeId: seller.employeeId, amount: "700.00", stage: "ON_DECK", status: "LOST", closedAt: new Date(now - DAY), lastActivityAt: new Date(now - DAY) },
    ],
  })
  await prisma.salesMeeting.create({ data: { salesAccountId: mineId, title: "Next", scheduledAt: new Date(now + 3 * DAY) } })
  await prisma.salesMeeting.create({ data: { salesAccountId: mineId, title: "Later", scheduledAt: new Date(now + 9 * DAY) } })
  await prisma.salesContact.createMany({
    data: [
      { salesAccountId: mineId, name: "Rahim", isChampion: true, status: "VERIFIED" },
      { salesAccountId: mineId, name: "Karim" },
      { salesAccountId: mineId, name: "Gone", deletedAt: new Date() },
      { salesAccountId: otherId, name: "Salma" },
    ],
  })
})
afterAll(() => prisma.$disconnect())

it("gives each of my accounts its list facts", async () => {
  const res = await call("get", "/api/sales/accounts/facts", seller)
  expect(res.status).toBe(200)
  expect(Object.keys(res.body)).toEqual([mineId])
  const facts = res.body[mineId]
  expect(facts).toMatchObject({
    openDealCount: 2,
    openDealAmount: "1500.00",
    wonThisYearAmount: "300.00",
    hasChampion: true,
    unverifiedContactCount: 1,
  })
  expect(Date.parse(facts.lastActivityAt)).toBeGreaterThan(Date.now() - 2 * DAY)
  expect(Date.parse(facts.nextMeetingAt)).toBeLessThan(Date.now() + 4 * DAY)
})

it("gives an account with nothing on it empty facts, not zero money", async () => {
  const res = await call("get", "/api/sales/accounts/facts?scope=all", lead)
  expect(res.status).toBe(200)
  expect(res.body[otherId]).toEqual({
    openDealCount: 0,
    openDealAmount: null,
    wonThisYearAmount: null,
    lastActivityAt: null,
    nextMeetingAt: null,
    hasChampion: false,
    unverifiedContactCount: 1,
  })
})

it("does not give a Sales User the facts of every account", async () => {
  const res = await call("get", "/api/sales/accounts/facts?scope=all", seller)
  expect(res.status).toBe(403)
  expect(res.body.error).toContain("My Accounts")
})

it("answers in the same number of queries for 2 accounts or 12", async () => {
  const spies = [
    vi.spyOn(prisma.opportunity, "groupBy"),
    vi.spyOn(prisma.salesMeeting, "groupBy"),
    vi.spyOn(prisma.salesContact, "groupBy"),
    vi.spyOn(prisma.salesAccount, "findMany"),
  ]
  const calls = () => spies.reduce((n, s) => n + s.mock.calls.length, 0)
  await call("get", "/api/sales/accounts/facts?scope=all", lead)
  const few = calls()
  for (let i = 0; i < 10; i++) {
    await prisma.salesAccount.create({ data: { name: `More ${i}`, ownerEmployeeId: lead.employeeId } })
  }
  await call("get", "/api/sales/accounts/facts?scope=all", lead)
  expect(calls() - few).toBe(few)
  spies.forEach((s) => s.mockRestore())
})
