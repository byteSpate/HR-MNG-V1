import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    salesAccount: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
    salesAccountAssignment: { create: vi.fn(), createMany: vi.fn(), deleteMany: vi.fn() },
    salesCollaboratorRemoval: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), updateMany: vi.fn() },
    opportunity: { count: vi.fn() },
    employee: { findUnique: vi.fn() },
    user: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
    event: { create: vi.fn() },
  },
}))
vi.mock("./account.card", () => ({ visitingCardUrlOf: () => null }))

import prisma from "../../../config/prisma"
import { MAY_NOT_CHANGE_OWNER } from "./account.owner-rules"
import { OWNER_AND_REMOVAL, saveSalesAccount } from "./account.save"
import { updateSalesAccountSchema } from "./account.validators"

const actor = (sub: string, salesRole = "SALES_USER") => ({ sub, role: "EMPLOYEE", salesRole }) as any
const OWNER = actor("emp-1")
const COLLABORATOR = actor("emp-3")
const STRANGER = actor("emp-8")
const ADMIN = actor("emp-0", "SALES_ADMIN")
const UUID = "5f1d7e0a-9b1c-4c55-8a53-2f7f3d0f4a11"

const login = { salesRole: "SALES_USER", isActive: true }
const PEOPLE: Record<string, any> = {
  "emp-1": { id: "emp-1", fullName: "Rahim", employmentStatus: "ACTIVE", lastWorkingDay: null, user: login },
  "emp-2": { id: "emp-2", fullName: "Karim", employmentStatus: "ACTIVE", lastWorkingDay: null, user: login },
  "emp-3": { id: "emp-3", fullName: "Salma", employmentStatus: "ACTIVE", lastWorkingDay: null, user: login },
  "emp-4": { id: "emp-4", fullName: "Nasir", employmentStatus: "ACTIVE", lastWorkingDay: null, user: login },
  "emp-left": { id: "emp-left", fullName: "Babul", employmentStatus: "RESIGNED", lastWorkingDay: null, user: login },
}

/** The account as the database would hold it, so a later step sees what an earlier one wrote. */
let owner: string
let members: string[]
let fields: Record<string, unknown>
const row = () => ({
  id: "acc-1", name: "Rising Group", industry: null, website: null, address: null, status: "ACTIVE",
  statusReason: null, visitingCard: null, createdAt: new Date("2026-10-01T00:00:00Z"), ...fields,
  ownerEmployeeId: owner, owner: PEOPLE[owner],
  assignments: members.map((id) => ({ employeeId: id, employee: { id, fullName: PEOPLE[id].fullName } })),
})

beforeEach(() => {
  vi.clearAllMocks()
  owner = "emp-1"
  members = ["emp-3", "emp-4"]
  fields = {}
  const db = prisma as any
  db.$transaction.mockImplementation(async (fn: any) => fn(prisma))
  db.user.findUnique.mockImplementation(async ({ where }: any) => ({ employee: where.id === "emp-0" ? null : { id: where.id } }))
  db.employee.findUnique.mockImplementation(async ({ where }: any) => PEOPLE[where.id] ?? null)
  db.salesAccount.findUnique.mockImplementation(async () => row())
  db.salesAccount.findFirst.mockResolvedValue(null)
  db.salesAccount.update.mockImplementation(async ({ data }: any) => {
    const { ownerEmployeeId, ...rest } = data
    if (ownerEmployeeId) owner = ownerEmployeeId
    fields = { ...fields, ...rest }
    return row()
  })
  db.salesAccountAssignment.create.mockImplementation(async ({ data }: any) => { members = [...members, data.employeeId] })
  db.salesAccountAssignment.createMany.mockImplementation(async ({ data }: any) => { members = [...members, ...data.map((d: any) => d.employeeId)] })
  db.salesAccountAssignment.deleteMany.mockImplementation(async ({ where }: any) => { members = members.filter((id) => id !== where.employeeId) })
  db.salesCollaboratorRemoval.findFirst.mockResolvedValue(null)
  db.salesCollaboratorRemoval.findMany.mockResolvedValue([])
  db.salesCollaboratorRemoval.create.mockResolvedValue({ id: "r-1" })
  db.opportunity.count.mockResolvedValue(0)
})

describe("saveSalesAccount", () => {
  it("saves a field and an added collaborator together", async () => {
    const saved = await saveSalesAccount("acc-1", { industry: "Banking", collaborators: { add: ["emp-2"], remove: [] } }, OWNER)
    expect(saved.collaboratorChanges).toEqual({ added: ["Karim"], removed: [], requested: [] })
    expect(saved.industry).toBe("Banking")
    expect(saved.assignees.map((a) => a.fullName)).toContain("Karim")
    expect(prisma.$transaction).toHaveBeenCalledTimes(1)
  })

  it("a Sales Admin removes at once", async () => {
    const saved = await saveSalesAccount("acc-1", { collaborators: { add: [], remove: ["emp-3"] } }, ADMIN)
    expect(saved.collaboratorChanges).toEqual({ added: [], removed: ["Salma"], requested: [] })
    expect(members).toEqual(["emp-4"])
  })

  it("an Owner makes a request, and the person stays for now", async () => {
    const saved = await saveSalesAccount("acc-1", { collaborators: { add: [], remove: ["emp-3"] } }, OWNER)
    expect(saved.collaboratorChanges).toEqual({ added: [], removed: [], requested: ["Salma"] })
    expect(members).toContain("emp-3")
  })

  it("writes no account field when one collaborator is refused", async () => {
    await expect(
      saveSalesAccount("acc-1", { industry: "Banking", collaborators: { add: ["emp-left"], remove: [] } }, OWNER)
    ).rejects.toThrow(/has left the company/)
    expect(prisma.salesAccount.update).not.toHaveBeenCalled()
  })

  it("refuses an Owner who gives the account away and removes a person in one save", async () => {
    await expect(
      saveSalesAccount("acc-1", { ownerEmployeeId: "emp-3", collaborators: { add: [], remove: ["emp-4"] } }, OWNER)
    ).rejects.toMatchObject({ statusCode: 409, message: OWNER_AND_REMOVAL })
    expect(prisma.salesCollaboratorRemoval.create).not.toHaveBeenCalled()
  })

  it("lets an Owner add a person and make them the Owner in one save", async () => {
    const saved = await saveSalesAccount("acc-1", { ownerEmployeeId: "emp-2", collaborators: { add: ["emp-2"], remove: [] } }, OWNER)
    expect(saved.ownerEmployeeId).toBe("emp-2")
  })

  it("a collaborator can add a person and ask to remove one", async () => {
    const saved = await saveSalesAccount("acc-1", { collaborators: { add: ["emp-2"], remove: ["emp-4"] } }, COLLABORATOR)
    expect(saved.collaboratorChanges).toEqual({ added: ["Karim"], removed: [], requested: ["Nasir"] })
  })

  it("a collaborator still cannot give the account to a new Owner", async () => {
    await expect(saveSalesAccount("acc-1", { ownerEmployeeId: "emp-4" }, COLLABORATOR)).rejects.toMatchObject({
      statusCode: 403, message: MAY_NOT_CHANGE_OWNER,
    })
  })

  it("a person who does not work the account can change nothing", async () => {
    await expect(saveSalesAccount("acc-1", { collaborators: { add: ["emp-2"], remove: [] } }, STRANGER)).rejects.toMatchObject({ statusCode: 403 })
    expect(prisma.salesAccountAssignment.create).not.toHaveBeenCalled()
  })
})

describe("the account save body", () => {
  const ok = (body: unknown) => updateSalesAccountSchema.safeParse(body).success

  it("accepts collaborators alone and refuses empty lists alone", () => {
    expect(ok({ collaborators: { add: [UUID], remove: [] } })).toBe(true)
    expect(ok({ collaborators: { add: [UUID] } })).toBe(true)
    expect(ok({ collaborators: { add: [], remove: [] } })).toBe(false)
  })

  it("refuses the same person in both lists, or twice in one", () => {
    expect(ok({ collaborators: { add: [UUID], remove: [UUID] } })).toBe(false)
    expect(ok({ collaborators: { add: [UUID, UUID], remove: [] } })).toBe(false)
  })
})
