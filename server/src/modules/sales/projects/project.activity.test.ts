import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    project: { findFirst: vi.fn() },
    auditLog: { findMany: vi.fn() },
    salesTask: { findMany: vi.fn() },
    employee: { findMany: vi.fn() },
  },
}))
vi.mock("../../dealMoney/dealMoney.cost", () => ({ dealCostLineWhere: vi.fn().mockResolvedValue({}) }))

import prisma from "../../../config/prisma"
import { activityText, listProjectActivity } from "./project.activity"

const USER = { sub: "user-1", role: "EMPLOYEE", salesRole: "SALES_USER" } as any
const NOW = new Date("2026-09-28T10:00:00.000Z")
const LATER = new Date("2026-09-29T10:00:00.000Z")

const projectRow = {
  id: "prj-1", serial: "BS-PRJ-00001", name: "Core refresh", status: "IN_PROGRESS",
  managerEmployeeId: "emp-1", team: [], milestones: [], opportunity: { lines: [] },
}

const MILESTONE_ROW = {
  id: "a2", action: "UPDATE", changedBy: "user-1", changedAt: LATER,
  before: { milestone: "Design", done: false }, after: { done: true }, note: "Milestone reached",
}
const STATUS_ROW = {
  id: "a1", action: "UPDATE", changedBy: "user-1", changedAt: NOW,
  before: { status: "NOT_STARTED" }, after: { status: "IN_PROGRESS" }, note: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } } as any)
  vi.mocked(prisma.project.findFirst).mockResolvedValue(projectRow as any)
  vi.mocked(prisma.auditLog.findMany).mockResolvedValue([MILESTONE_ROW, STATUS_ROW] as any)
  vi.mocked(prisma.salesTask.findMany).mockResolvedValue([{ id: "t1", title: "Rack the firewall" }] as any)
  vi.mocked(prisma.employee.findMany).mockResolvedValue([] as any)
  vi.mocked(prisma.user.findMany).mockResolvedValue([
    { id: "user-1", displayName: "rahim", email: "rahim@example.com", employee: { fullName: "Rahim" } },
  ] as any)
})

describe("Project activity", () => {
  it("reads the newest first and names what happened in plain words", async () => {
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a2", text: "Milestone reached: Design", byName: "Rahim" }),
      expect.objectContaining({ id: "a1", text: "Status: Not started to In progress", byName: "Rahim" }),
    ])
  })

  it("reads the rows of this Project and of its own tasks, and no more than a hundred", async () => {
    await listProjectActivity("prj-1", USER)
    expect(prisma.auditLog.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { OR: [
        { entity: "PROJECT", entityId: "prj-1" },
        expect.objectContaining({ entity: "SALES_TASK", entityId: { in: ["t1"] } }),
      ] },
      orderBy: { changedAt: "desc" },
      take: 100,
    }))
  })

  it("calls the Project's start a start", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      { id: "a3", action: "CREATE", changedBy: "user-1", changedAt: LATER, before: null, after: { serial: "BS-PRJ-00001" }, note: null },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a3", text: "Project started" }),
    ])
  })

  it("falls back to the note when a row says nothing this screen can name", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      { id: "a4", action: "UPDATE", changedBy: "user-1", changedAt: LATER, before: null, after: null, note: "Team changed" },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a4", text: "Team changed" }),
    ])
  })

  it("says Project changed when a row has no note and nothing else to say", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      { id: "a5", action: "UPDATE", changedBy: "user-1", changedAt: LATER, before: null, after: null, note: null },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a5", text: "Project changed" }),
    ])
  })

  it("names a milestone from the before side, because that is the one that has the title", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      {
        id: "a6", action: "UPDATE", changedBy: "user-1", changedAt: LATER,
        before: { milestone: "Deployment" }, after: { done: true }, note: null,
      },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a6", text: "Milestone changed: Deployment" }),
    ])
  })

  it("leaves the name blank when the row has nobody to blame, rather than guessing", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([
      { id: "a7", action: "CREATE", changedBy: null, changedAt: LATER, before: null, after: {}, note: null },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ id: "a7", byName: null }),
    ])
    // Nobody to look up, so no directory query at all.
    expect(prisma.user.findMany).not.toHaveBeenCalled()
  })

  it("never shows an email: an admin with no name is a Super Admin", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "user-1", displayName: null, email: "admin@example.com", role: "SUPER_ADMIN", employee: null },
    ] as any)
    const rows = await listProjectActivity("prj-1", USER)
    expect(rows.map((r) => r.byName)).toEqual(["Super Admin", "Super Admin"])
  })

  it("falls back to the display name when there is no employee", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([
      { id: "user-1", displayName: "rahim", email: "rahim@example.com", employee: null },
    ] as any)
    expect(await listProjectActivity("prj-1", USER)).toEqual([
      expect.objectContaining({ byName: "rahim" }), expect.objectContaining({ byName: "rahim" }),
    ])
  })

  it("leaves the name blank when the person is no longer in the directory", async () => {
    vi.mocked(prisma.user.findMany).mockResolvedValue([] as any)
    const rows = await listProjectActivity("prj-1", USER)
    expect(rows.every((r) => r.byName === null)).toBe(true)
  })

  it("asks for each person once, however many rows they wrote", async () => {
    vi.mocked(prisma.auditLog.findMany).mockResolvedValue([MILESTONE_ROW, STATUS_ROW, MILESTONE_ROW] as any)
    await listProjectActivity("prj-1", USER)
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["user-1"] } },
    }))
  })

  it("refuses a Project the caller cannot see", async () => {
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null as any)
    await expect(listProjectActivity("prj-1", USER)).rejects.toThrow("That Project does not exist, or is not yours")
    expect(prisma.auditLog.findMany).not.toHaveBeenCalled()
  })
})

describe("one row as one sentence", () => {
  const names = {
    employees: new Map([["e1", "Rahim"], ["e2", "Karim"]]), milestones: new Map([["m1", "Design"]]),
    modules: new Map([["l1", "Login"]]), tasks: new Map([["t1", "Draw the screens"]]),
  }
  const text = (row: object) => activityText({ entity: "PROJECT", entityId: "p1", action: "UPDATE", before: null, after: null, note: null, ...row }, names)
  const task = (row: object) => text({ entity: "SALES_TASK", entityId: "t1", ...row })

  it.each([
    [{ before: { milestone: "Design", done: false, dueOn: "2026-12-25" }, after: { title: "Design", dueOn: "2027-01-05", tasksMoved: 3 }, note: "Milestone changed" },
      "Milestone changed: Design (date 25/12/2026 to 05/01/2027, 3 open tasks moved too)"],
    [{ before: { milestone: "Design", done: false, dueOn: null }, after: { dueOn: "2027-01-05" }, note: "Milestone changed" },
      "Milestone changed: Design (date no date to 05/01/2027)"],
    [{ before: { dueOn: "2026-12-25T00:00:00.000Z" }, after: { dueOn: null } }, "Our target date: 25/12/2026 to no date"],
    [{ before: { managerEmployeeId: "e1" }, after: { managerEmployeeId: "e2" } }, "Project Manager: Rahim to Karim"],
    [{ before: { team: ["e1"] }, after: { team: ["e2"] }, note: "Project Team changed" }, "Project Team changed: added Karim, removed Rahim"],
    [{ before: { promisedOn: "2026-12-25" }, after: { promisedOn: "2027-01-05", reason: "More modules", approvedBy: null }, note: "Promised date changed" },
      "Promised date: 25/12/2026 to 05/01/2027 (More modules)"],
    [{ after: { promisedOn: "2027-01-05", approvedBy: "Mr Hasan" } }, "Client approved 05/01/2027: Mr Hasan"],
    [{ after: { clientItem: "Logo files", neededOn: "2026-12-30" }, note: "Waiting for client" }, "Waiting for client: Logo files"],
    [{ before: { task: "Old task" }, note: "Task deleted" }, "Task deleted: Old task"],
    [{ after: { lineId: "l1", done: true }, note: "Line marked done" }, "Line marked done: Login"],
  ])("project row %#", (row, expected) => expect(text(row)).toBe(expected))

  it.each([
    [{ action: "CREATE", after: { title: "Draw", dueOn: "2026-12-25", assignedToEmployeeId: "e2" } }, "Task added: Draw (due 25/12/2026, Karim)"],
    [{ before: { dueOn: "2026-12-25", assignedToEmployeeId: "e1", milestoneId: null }, after: { dueOn: "2026-12-28", assignedToEmployeeId: "e2", milestoneId: "m1" } },
      "Task changed: Draw the screens (date 25/12/2026 to 28/12/2026, person Rahim to Karim, milestone none to Design)"],
    [{ before: { status: "PENDING" }, after: { status: "DONE" } }, "Task Draw the screens: Done"],
  ])("task row %#", (row, expected) => expect(task(row)).toBe(expected))
})
