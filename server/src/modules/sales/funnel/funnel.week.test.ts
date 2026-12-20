import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/env", () => ({ env: { APP_TIMEZONE: "Asia/Dhaka" } }))

vi.mock("../../../config/prisma", () => ({
  default: {
    user: { findUnique: vi.fn() },
    employee: { findUnique: vi.fn() },
    salesTask: { findMany: vi.fn() },
    salesPermission: { findMany: vi.fn() },
  },
}))

import prisma from "../../../config/prisma"
import { clearPermissionCache } from "../sales.permissions"
import { FUNNEL_NOT_YOURS, NO_SALES_PROFILE } from "./funnel.service"
import { getPersonWeek } from "./funnel.week"

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const USER = { sub: "user-1", role: "EMPLOYEE", salesRole: "SALES_USER" } as never
const ADMIN = { sub: "user-2", role: "EMPLOYEE", salesRole: "SALES_ADMIN" } as never
const SUPER = { sub: "user-3", role: "SUPER_ADMIN", salesRole: null } as never

/** A Saturday review. The week it looks back on starts on Sunday 6 September. */
const NOW = new Date("2026-09-12T09:00:00.000Z")

const task = (overrides: Record<string, unknown> = {}) => ({
  id: "t-1", origin: "SELF", type: "OTHER", salesAccountId: null, opportunityId: null, meetingId: null,
  title: "Sent the BOQ", detail: null, dueOn: new Date("2026-09-08T00:00:00.000Z"), priority: "NORMAL",
  status: "PENDING", assignedToEmployeeId: "emp-1", assignedByEmployeeId: null,
  assignedTo: { fullName: "Rahim Uddin" }, assignedBy: null,
  outcome: null, cancelReason: null, completedAt: null,
  createdAt: new Date("2026-09-06T06:00:00.000Z"), updatedAt: new Date("2026-09-06T06:00:00.000Z"),
  salesAccount: null, opportunity: null, meeting: null,
  ...overrides,
})

const takeOut = (id: string, overrides: Record<string, unknown> = {}) =>
  task({
    id, origin: "TAKE_OUT", assignedBy: { fullName: "Admin Person" }, assignedByEmployeeId: "emp-admin",
    createdAt: new Date("2026-09-05T06:00:00.000Z"), ...overrides,
  })

/** One read asks for the open take-outs, the other for the done ones. */
function answer(done: unknown[], open: unknown[] = []) {
  mocked(prisma.salesTask.findMany).mockImplementation(async (args: any) => (args.where.status === "PENDING" ? open : done))
}

beforeEach(() => {
  vi.clearAllMocks()
  clearPermissionCache()
  mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } })
  mocked(prisma.salesPermission.findMany).mockResolvedValue([])
  mocked(prisma.employee.findUnique).mockImplementation(async (args: any) => ({ id: args.where.id, fullName: "Rahim Uddin" }))
  answer([])
})

describe("one person's week for the Saturday review (owner, 2026-11-02)", () => {
  it("looks back on the week that has just finished when no week is asked for", async () => {
    const result = await getPersonWeek({}, USER, NOW)
    expect(result.weekStart).toBe("2026-09-06")
    expect(result.employee).toEqual({ id: "emp-1", fullName: "Rahim Uddin" })
  })

  it("uses the week asked for", async () => {
    const result = await getPersonWeek({ week: "2026-09-13" }, USER, NOW)
    expect(result.weekStart).toBe("2026-09-13")
  })

  it("carries the take-outs and nothing of the daily log (owner, 2026-12-20)", async () => {
    const result = await getPersonWeek({}, USER, NOW)
    expect(Object.keys(result).sort()).toEqual(["employee", "takeOuts", "weekStart"])
    expect(result.takeOuts).toEqual({ open: [], doneThisWeek: [] })
  })

  it("splits take-outs into open ones (any due day) and ones done this week", async () => {
    answer(
      [takeOut("t-done", { status: "DONE", completedAt: new Date("2026-09-09T04:00:00.000Z") })],
      [takeOut("t-open", { dueOn: new Date("2026-09-19T00:00:00.000Z") })],
    )
    const result = await getPersonWeek({}, USER, NOW)
    expect(result.takeOuts.open.map((t) => t.id)).toEqual(["t-open"])
    expect(result.takeOuts.doneThisWeek.map((t) => t.id)).toEqual(["t-done"])
    expect(result.takeOuts.open[0]).toMatchObject({ givenByName: "Admin Person", givenOn: "2026-09-05" })
  })

  it("reads this person's take-outs only, twice and never once per day", async () => {
    await getPersonWeek({}, USER, NOW)
    expect(prisma.salesTask.findMany).toHaveBeenCalledTimes(2)
    for (const [args] of mocked(prisma.salesTask.findMany).mock.calls) {
      expect(args.where).toMatchObject({ assignedToEmployeeId: "emp-1", origin: { in: ["FUNNEL_MEETING", "TAKE_OUT"] } })
    }
  })

  it("shows a Sales Admin another person's week", async () => {
    mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-admin" } })
    const result = await getPersonWeek({ employeeId: "emp-2" }, ADMIN, NOW)
    expect(result.employee.id).toBe("emp-2")
  })

  it("refuses a Sales User who may not read the team", async () => {
    await expect(getPersonWeek({ employeeId: "emp-2" }, USER, NOW)).rejects.toMatchObject({
      statusCode: 403, message: FUNNEL_NOT_YOURS,
    })
    expect(prisma.salesTask.findMany).not.toHaveBeenCalled()
  })

  it("says plainly when the person has no sales profile", async () => {
    mocked(prisma.user.findUnique).mockResolvedValue({ employee: null })
    await expect(getPersonWeek({}, SUPER, NOW)).rejects.toMatchObject({ statusCode: 404, message: NO_SALES_PROFILE })
  })
})
