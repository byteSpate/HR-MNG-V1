/** The numbers behind the charts on the Overview, and the work lists. */

import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    salesPermission: { findMany: vi.fn().mockResolvedValue([]) },
    salesTarget: { findMany: vi.fn() },
    opportunity: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
    salesAccount: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
    salesTask: { findMany: vi.fn(), groupBy: vi.fn(), count: vi.fn() },
    salesCommunication: { findMany: vi.fn() },
    salesMeeting: { findMany: vi.fn(), count: vi.fn() },
    auditLog: { findMany: vi.fn() },
    employee: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}))

import prisma from "../../../config/prisma"
import { dec } from "../../payroll/payroll.money"
import { getSalesDashboardPart } from "./dashboard.service"
import { getWorkload, listWork } from "./work.dashboard"

const person = (salesRole: string) =>
  ({ sub: "user-2", role: "EMPLOYEE", email: "rahim@demo.com", mustChangePassword: false, salesRole }) as never
const USER = person("SALES_USER")
const ADMIN = person("SALES_ADMIN")
/** Noon on 15 August in Dhaka: Q3 is running. */
const NOW = new Date("2026-08-15T06:00:00.000Z")
const PEOPLE = [
  { id: "emp-2", fullName: "Rahim", userId: "user-2" },
  { id: "emp-3", fullName: "Nasir", userId: "user-3" },
]

const win = (wonByEmployeeId: string, amount: string | null, closedAt: string, track = "NETWORKING") => ({
  wonByEmployeeId, amount: amount === null ? null : dec(amount), closedAt: new Date(closedAt), track, lines: [],
})
const target = (employeeId: string, amount: string) => ({
  employeeId, amount: dec(amount), startDate: new Date("2026-01-01T00:00:00Z"), endDate: new Date("2026-12-31T00:00:00Z"),
})

let wins: ReturnType<typeof win>[]
let closed: { status: string; closedAt: Date }[]

beforeEach(() => {
  vi.clearAllMocks()
  wins = [
    win("emp-2", "400000", "2026-02-10T06:00:00Z"),
    // 1 March in Dhaka, still February in UTC.
    win("emp-2", "100000", "2026-02-28T19:00:00Z", "SOFTWARE_DEVELOPMENT"),
    win("emp-3", null, "2026-07-02T06:00:00Z"),
  ]
  closed = [
    { status: "LOST", closedAt: new Date("2026-01-05T06:00:00Z") },
    { status: "LOST", closedAt: new Date("2026-08-05T06:00:00Z") },
    { status: "CANCELLED", closedAt: new Date("2026-08-06T06:00:00Z") },
  ]
  vi.mocked(prisma.salesPermission.findMany).mockResolvedValue([] as never)
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-2" } } as never)
  vi.mocked(prisma.employee.findUnique).mockResolvedValue(PEOPLE[0] as never)
  vi.mocked(prisma.employee.findMany).mockResolvedValue(PEOPLE as never)
  vi.mocked(prisma.salesTarget.findMany).mockResolvedValue([target("emp-2", "1000000")] as never)
  vi.mocked(prisma.opportunity.findMany).mockImplementation((async ({ where }: any) => {
    if (where.status !== "WON") return closed
    const by = where.wonByEmployeeId
    return wins.filter((row) => (typeof by === "string" ? by === row.wonByEmployeeId : by.in.includes(row.wonByEmployeeId)))
  }) as never)
  vi.mocked(prisma.opportunity.groupBy).mockResolvedValue([] as never)
  for (const table of [prisma.opportunity, prisma.salesAccount, prisma.salesTask, prisma.salesMeeting]) {
    vi.mocked(table.count as any).mockResolvedValue(0)
  }
  for (const table of [prisma.salesAccount, prisma.salesTask, prisma.salesMeeting, prisma.salesCommunication, prisma.auditLog]) {
    vi.mocked(table.findMany as any).mockResolvedValue([])
  }
  for (const table of [prisma.salesAccount, prisma.salesTask]) vi.mocked(table.groupBy as any).mockResolvedValue([])
})

const charts = async (employeeId: string | undefined, actor: never) =>
  (await getSalesDashboardPart({ employeeId, part: "charts", now: NOW }, actor)).charts!

describe("the charts on the Overview", () => {
  it("gives one person's year against their target, and names the wins with no price", async () => {
    wins.push(win("emp-2", null, "2026-08-01T06:00:00Z"))
    const answer = await charts(undefined, USER)
    expect(answer.year).toEqual({ target: "1000000.00", won: "500000.00", percent: 50, dealsWon: 3, unpricedWonCount: 1 })
    expect(answer.quarters.map((q) => q.valueWon)).toEqual(["500000.00", "0.00", "0.00", "0.00"])
    expect(answer.people).toBeUndefined()
  })

  it("puts a win in its month in Dhaka, split by team", async () => {
    const { months } = await charts(undefined, USER)
    expect(months).toHaveLength(12)
    expect(months[1]).toEqual({ month: 2, networking: "400000.00", software: "0.00", dealsWon: 1, unpricedWonCount: 0 })
    expect(months[2]).toEqual({ month: 3, networking: "0.00", software: "100000.00", dealsWon: 1, unpricedWonCount: 0 })
  })

  it("counts how deals ended in each quarter", async () => {
    expect((await charts("all", ADMIN)).ended).toEqual([
      { quarter: 1, won: 2, lost: 1, cancelled: 0 },
      { quarter: 2, won: 0, lost: 0, cancelled: 0 },
      { quarter: 3, won: 1, lost: 1, cancelled: 1 },
      { quarter: 4, won: 0, lost: 0, cancelled: 0 },
    ])
  })

  it("has no percent when nobody set a target, never 0%", async () => {
    vi.mocked(prisma.salesTarget.findMany).mockResolvedValue([] as never)
    expect((await charts(undefined, USER)).year).toMatchObject({ target: null, percent: null })
  })

  it("names each person for the team, the best result first and no target last", async () => {
    vi.mocked(prisma.salesTarget.findMany).mockResolvedValue([target("emp-3", "200000"), target("emp-2", "1000000")] as never)
    expect((await charts("all", ADMIN)).people).toEqual([
      { employeeId: "emp-2", employeeName: "Rahim", target: "1000000.00", won: "500000.00", percent: 50 },
      { employeeId: "emp-3", employeeName: "Nasir", target: "200000.00", won: "0.00", percent: 0 },
    ])
    vi.mocked(prisma.salesTarget.findMany).mockResolvedValue([target("emp-3", "200000")] as never)
    expect((await charts("all", ADMIN)).people!.map((row) => row.percent)).toEqual([0, null])
  })

  it("groups the open money by forecast, over the asked person's own deals", async () => {
    vi.mocked(prisma.opportunity.groupBy).mockResolvedValue([
      { salesStage: "AWARENESS", _count: { _all: 2, amount: 1 }, _sum: { amount: dec("300000") } },
    ] as never)
    expect((await charts(undefined, USER)).forecast.PIPELINE).toEqual({ count: 2, value: "300000.00", unpricedCount: 1 })
    expect(JSON.stringify(vi.mocked(prisma.opportunity.groupBy).mock.calls[0][0])).toContain('"ownerEmployeeId":{"in":["emp-2"]}')
  })

  it("is refused to a Sales User for the team or for somebody else", async () => {
    await expect(charts("all", USER)).rejects.toMatchObject({ statusCode: 403 })
    await expect(charts("emp-3", USER)).rejects.toMatchObject({ statusCode: 403 })
  })
})

describe("the Team and Targets pages", () => {
  it("adds the year and the open money by forecast to each person, in one read", async () => {
    vi.mocked(prisma.opportunity.groupBy).mockResolvedValue([
      { ownerEmployeeId: "emp-2", salesStage: "AWARENESS", _count: { _all: 2, amount: 2 }, _sum: { amount: dec("300000") } },
      { ownerEmployeeId: "emp-3", salesStage: null, _count: { _all: 1, amount: 0 }, _sum: { amount: null } },
    ] as never)
    const { team, totals } = await getSalesDashboardPart({ employeeId: "all", part: "team", now: NOW }, ADMIN)
    expect(team![0]).toMatchObject({
      yearlyTarget: "1000000.00", yearWon: "500000.00", yearPercent: 50, yearDealsWon: 2, ongoing: 2,
      forecast: { PIPELINE: { count: 2, value: "300000.00", unpricedCount: 0 } },
    })
    expect(team![1]).toMatchObject({ yearlyTarget: null, yearPercent: null, ongoing: 1, forecast: { NOT_SET: { count: 1, value: null, unpricedCount: 1 } } })
    expect(prisma.opportunity.groupBy).toHaveBeenCalledTimes(1)
    expect(totals).toEqual({ opportunities: 0, accountsWorkedOn: 0 })
  })

  it("sends each person's yearly target and the margin with the quarters", async () => {
    const all = await getSalesDashboardPart({ employeeId: "all", part: "targets", now: NOW }, ADMIN)
    expect(all.targets).toEqual([
      { employeeId: "emp-2", employeeName: "Rahim", yearlyTarget: "1000000.00", isYou: true },
      { employeeId: "emp-3", employeeName: "Nasir", yearlyTarget: null, isYou: false },
    ])
    expect(all.margin!.map((stat) => stat.label)).toEqual(["Team Margin Won", "Team Yearly Margin"])
    const one = await getSalesDashboardPart({ part: "targets", now: NOW }, USER)
    expect(one.targets).toEqual([{ employeeId: "emp-2", employeeName: "Rahim", yearlyTarget: "1000000.00", isYou: true }])
  })
})

describe("the lists behind the work to do", () => {
  it("counts the work of each person in one read for each kind", async () => {
    vi.mocked(prisma.opportunity.groupBy).mockResolvedValue([{ ownerEmployeeId: "emp-2", _count: { _all: 3 } }] as never)
    vi.mocked(prisma.salesTask.groupBy as any).mockResolvedValue([{ assignedToEmployeeId: "emp-3", _count: { _all: 4 } }])
    expect(await getWorkload(ADMIN, NOW)).toEqual([
      { employeeId: "emp-2", employeeName: "Rahim", closing: 3, quiet: 3, stuck: 3, tasks: 0, unverified: 0 },
      { employeeId: "emp-3", employeeName: "Nasir", closing: 0, quiet: 0, stuck: 0, tasks: 4, unverified: 0 },
    ])
    await expect(getWorkload(USER, NOW)).rejects.toMatchObject({ statusCode: 403 })
  })

  it("lists the deals behind a number with the same rule that counts them", async () => {
    vi.mocked(prisma.opportunity.count).mockResolvedValue(31 as never)
    vi.mocked(prisma.opportunity.findMany).mockResolvedValue([{
      id: "opp-1", name: "Office network", amount: dec("500000"), expectedCloseDate: new Date("2026-08-20T00:00:00Z"),
      salesAccount: { name: "Example Ltd" }, owner: { fullName: "Rahim" },
    }] as never)
    expect(await listWork({ key: "closing", now: NOW }, USER)).toEqual({
      total: 31,
      rows: [{ id: "opp-1", title: "Office network", account: "Example Ltd", amount: "500000.00", on: "2026-08-20T00:00:00.000Z", who: "Rahim", href: "/opportunities/opp-1" }],
    })
    const listed = vi.mocked(prisma.opportunity.findMany).mock.calls[0][0]!
    const counted = vi.mocked(prisma.opportunity.count).mock.calls[0][0]!
    expect(listed.where).toEqual(counted.where)
    expect(listed.where).toMatchObject({ ownerEmployeeId: { in: ["emp-2"] }, status: "ONGOING" })
    expect(listed.take).toBe(20)
  })

  it("is refused to a Sales User for the team or for somebody else", async () => {
    for (const employeeId of ["all", "emp-3"]) {
      await expect(listWork({ key: "tasks", employeeId, now: NOW }, USER)).rejects.toMatchObject({ statusCode: 403 })
    }
  })
})
