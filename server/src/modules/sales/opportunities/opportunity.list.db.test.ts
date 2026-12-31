import { afterAll, beforeEach, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let owner: Person
const DAY = 86_400_000
const ago = (days: number) => new Date(Date.now() - days * DAY)

beforeEach(async () => {
  await emptyDatabase()
  owner = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  const other = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  const mine = await prisma.salesAccount.create({ data: { name: "Delta", ownerEmployeeId: owner.employeeId } })
  const theirs = await prisma.salesAccount.create({ data: { name: "Green", ownerEmployeeId: other.employeeId } })
  const base = { salesAccountId: mine.id, ownerEmployeeId: owner.employeeId, stage: "ON_DECK" as const }
  await prisma.opportunity.createMany({ data: [
    { ...base, serial: "A", name: "A", amount: "100", nextStepDueOn: ago(3), salesStage: "AWARENESS" },
    { ...base, serial: "B", name: "B", amount: "900", stageChangedAt: ago(40), expectedCloseDate: ago(5) },
    { ...base, serial: "C", name: "C", amount: null, expectedCloseDate: ago(-30) },
    { ...base, serial: "D", name: "D", amount: "500", status: "WON", closedAt: ago(1), nextStepDueOn: ago(9) },
    { ...base, serial: "E", name: "E", amount: "10", status: "LOST", closedAt: ago(1) },
    { ...base, serial: "F", name: "F", amount: "20", status: "CANCELLED", closedAt: ago(1) },
    { ...base, serial: "X", name: "X", amount: "7777", salesAccountId: theirs.id, ownerEmployeeId: other.employeeId, nextStepDueOn: ago(3) },
  ] })
})
afterAll(() => prisma.$disconnect())

const names = async (query: string) => (await call("get", `/api/sales/opportunities?${query}`, owner)).body.items.map((d: { name: string }) => d.name)
const summary = async (query = "") => (await call("get", `/api/sales/opportunities/summary?${query}`, owner)).body

it("sorts by value both ways with no price last", async () => {
  expect(await names("status=ONGOING&sort=value&dir=desc")).toEqual(["B", "A", "C"])
  expect(await names("status=ONGOING&sort=value&dir=asc")).toEqual(["A", "B", "C"])
})

it("pages a sorted list without missing or repeating a row", async () => {
  const pages = [await names("sort=value&dir=desc&limit=2"), await names("sort=value&dir=desc&limit=2&offset=2"), await names("sort=value&dir=desc&limit=2&offset=4")]
  expect(pages.flat()).toEqual(["B", "D", "A", "F", "E", "C"])
})

it("gives every tab and warning the same number as the rows behind it", async () => {
  const s = await summary("status=ONGOING")
  expect(s.ongoing).toEqual({ count: 3, value: "1000.00", unpricedCount: 1 })
  expect(s.won).toMatchObject({ count: 1, value: "500.00" })
  expect(s.closedOther).toMatchObject({ count: 2, value: "30.00" })
  expect(await names("status=CLOSED_OTHER&sort=name")).toEqual(["E", "F"])
  expect(s.attention).toEqual({ late: 1, stuck: 1, closePassed: 1, stuckDays: 21 })
  expect(await names("late=true")).toEqual(["A"])
  expect(await names("stuck=21")).toEqual(["B"])
  expect(await names("closePassed=true")).toEqual(["B"])
})

it("keeps the tabs' numbers while a filter is on, and totals what is shown", async () => {
  const s = await summary("status=ONGOING&forecast=PIPELINE")
  expect(s.ongoing.count).toBe(3)
  expect(s.shown).toEqual({ count: 1, value: "100.00", unpricedCount: 0 })
  expect(s.forecast.NOT_SET.count).toBe(2)
  expect(s.attention).toMatchObject({ late: 1, stuck: 0 })
})
