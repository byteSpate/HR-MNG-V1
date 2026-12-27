/** Each Overview page asks for one part, and the server reads only what that part needs. */

import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    salesPermission: { findMany: vi.fn().mockResolvedValue([]) },
    salesCollaboratorRemoval: { count: vi.fn().mockResolvedValue(0) },
    salesTarget: { findMany: vi.fn().mockResolvedValue([]) },
    opportunity: { findMany: vi.fn().mockResolvedValue([]), count: vi.fn().mockResolvedValue(0), groupBy: vi.fn().mockResolvedValue([]) },
    salesAccount: { count: vi.fn().mockResolvedValue(0) },
    salesCommunication: { findMany: vi.fn().mockResolvedValue([]) },
    salesMeeting: { count: vi.fn().mockResolvedValue(0), findMany: vi.fn().mockResolvedValue([]) },
    salesTask: { count: vi.fn().mockResolvedValue(0) },
    funnelMeetingReview: { count: vi.fn().mockResolvedValue(0) },
    auditLog: { findMany: vi.fn().mockResolvedValue([]) },
    employee: {
      findUnique: vi.fn().mockResolvedValue({ id: "emp-2", fullName: "Rahim", userId: "user-2" }),
      findMany: vi.fn().mockResolvedValue([{ id: "emp-2", fullName: "Rahim", userId: "user-2" }]),
      count: vi.fn().mockResolvedValue(1),
    },
    user: { findUnique: vi.fn().mockResolvedValue({ employee: { id: "emp-2" } }) },
  },
}))

import prisma from "../../../config/prisma"
import { getSalesDashboardPart, listSalesPeople } from "./dashboard.service"

const person = (salesRole: string) =>
  ({ sub: "user-2", role: "EMPLOYEE", email: "rahim@demo.com", mustChangePassword: false, salesRole }) as never
const USER = person("SALES_USER")
const ADMIN = person("SALES_ADMIN")

const HEAD = ["scope", "employeeId", "employeeName", "calendarYear", "quarter"]
const keysOf = (payload: object) => Object.keys(payload).filter((key) => !HEAD.includes(key)).sort()

beforeEach(() => vi.clearAllMocks())

describe.each([["one person", USER, undefined], ["the team", ADMIN, "all"]])("the parts of the overview, for %s", (_who, actor, employeeId) => {
  it("sends only the charts, and does not count the work to do", async () => {
    expect(keysOf(await getSalesDashboardPart({ employeeId, part: "charts" }, actor))).toEqual(["charts"])
    expect(prisma.salesTask.count).not.toHaveBeenCalled()
  })

  it("sends only the work to do and its menu numbers, and reads no targets, wins or history", async () => {
    expect(keysOf(await getSalesDashboardPart({ employeeId, part: "actions" }, actor))).toEqual(["actions", "badges"])
    expect(prisma.salesTarget.findMany).not.toHaveBeenCalled()
    expect(prisma.opportunity.findMany).not.toHaveBeenCalled()
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled()
  })

  it("sends only the targets, and does not read history or the work to do", async () => {
    expect(keysOf(await getSalesDashboardPart({ employeeId, part: "targets" }, actor))).toEqual(["margin", "quarters", "targets"])
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled()
    expect(prisma.salesTask.count).not.toHaveBeenCalled()
  })

  it("still sends everything when no part is asked for", async () => {
    const keys = keysOf(await getSalesDashboardPart({ employeeId }, actor))
    expect(keys).toEqual(["actions", "badges", "notBuilt", "quarters", "stats", ...(employeeId ? ["team"] : [])].sort())
  })
})

describe("the team part", () => {
  it("sends only the people and the totals", async () => {
    const payload = await getSalesDashboardPart({ employeeId: "all", part: "team" }, ADMIN)
    expect(keysOf(payload)).toEqual(["team", "totals"])
    expect(payload.team).toHaveLength(1)
    expect(prisma.salesTask.count).not.toHaveBeenCalled()
  })

  it("is refused to a Sales User, whatever the part", async () => {
    for (const part of ["charts", "actions", "targets", "team"] as const) {
      await expect(getSalesDashboardPart({ employeeId: "all", part }, USER)).rejects.toMatchObject({ statusCode: 403 })
    }
  })
})

describe("the names for the person picker", () => {
  it("reads the names and nothing else", async () => {
    expect(await listSalesPeople(ADMIN)).toEqual([{ employeeId: "emp-2", employeeName: "Rahim" }])
    expect(prisma.opportunity.count).not.toHaveBeenCalled()
  })

  it("is refused to somebody who cannot see the team", async () => {
    await expect(listSalesPeople(USER)).rejects.toMatchObject({ statusCode: 403 })
  })
})
