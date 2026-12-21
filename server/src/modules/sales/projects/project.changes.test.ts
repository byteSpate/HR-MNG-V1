import { beforeEach, expect, it, vi } from "vitest"
import prisma from "../../../config/prisma"
import { officeDateOf } from "../../attendance/attendance.time"
import { listChanges, updateChange } from "./project.changes"
import { addChangeSchema, updateChangeSchema } from "./project.validators"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(), user: { findUnique: vi.fn() }, project: { findFirst: vi.fn(), update: vi.fn() },
    opportunity: { update: vi.fn() }, auditLog: { create: vi.fn() },
    projectChange: { findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn() },
  },
}))
const actor = { sub: "user", email: "user@example.com", mustChangePassword: false, role: "EMPLOYEE", salesRole: "SALES_USER" } as const
const change = { id: "c", projectId: "p", askedOn: new Date("2025-01-01"), decision: "WAITING" }
beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "manager" } } as any)
  vi.mocked(prisma.project.findFirst).mockResolvedValue({ managerEmployeeId: "manager", opportunity: { track: "SOFTWARE_DEVELOPMENT" } } as any)
  vi.mocked(prisma.projectChange.findUnique).mockResolvedValue(change as any)
  vi.mocked(prisma.projectChange.findMany).mockResolvedValue([change] as any)
  vi.mocked(prisma.projectChange.update).mockResolvedValue(change as any)
})
it("rejects future dates", () => {
  expect(addChangeSchema.safeParse({ title: "Export", askedOn: "2999-01-01" }).success).toBe(false)
  expect(updateChangeSchema.safeParse({ decision: "AGREED", decidedOn: "2999-01-01" }).success).toBe(false)
})
it("allows team reads but reserves decisions for managers", async () => {
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "member" } } as any)
  expect(await listChanges("p", actor)).toHaveLength(1)
  await expect(updateChange("c", { decision: "REFUSED" }, actor)).rejects.toThrow(/Manager/)
})
it("defaults to today without changing sale value, budget or finish", async () => {
  await updateChange("c", { decision: "AGREED" }, actor)
  expect(prisma.projectChange.update).toHaveBeenCalledWith(expect.objectContaining({ data: { decision: "AGREED", decidedOn: officeDateOf(new Date()) } }))
  expect(prisma.project.update).not.toHaveBeenCalled()
  expect(prisma.opportunity.update).not.toHaveBeenCalled()
})
