import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    user: { findUnique: vi.fn() },
    salesContact: { findMany: vi.fn(), count: vi.fn() },
    salesAccount: { findMany: vi.fn() },
  },
}))

import prisma from "../../../config/prisma"
import { buildContactsExportSpec } from "./contacts.export"
import { contactsOrderBy, listAllContacts } from "./contacts.service"
import { listContactsQuerySchema } from "./contacts.validators"

const USER = { sub: "user-1", role: "EMPLOYEE", salesRole: "SALES_USER" } as any
const ADMIN = { sub: "user-9", role: "EMPLOYEE", salesRole: "SALES_ADMIN" } as any
const ROW = {
  id: "c-1", name: "Karim Ahmed", designation: "IT Manager", phone: "01700000000", otherPhones: [], email: "karim@alpha.com",
  status: "VERIFIED", isPrimary: true, isChampion: true, isEconomicBuyer: true, note: null, verifiedAt: new Date("2026-12-01T00:00:00Z"),
  salesAccount: { id: "acc-1", name: "Alpha Ltd", industry: "Banking", ownerEmployeeId: "emp-1", assignments: [{ employeeId: "emp-2" }] },
}
const findManyArgs = () => vi.mocked(prisma.salesContact.findMany).mock.calls[0][0] as any
const q = (raw: Record<string, unknown> = {}) => listContactsQuerySchema.parse(raw)

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } } as any)
  vi.mocked(prisma.salesContact.findMany).mockResolvedValue([ROW] as any)
  vi.mocked(prisma.salesContact.count).mockResolvedValue(1)
  vi.mocked(prisma.salesAccount.findMany).mockResolvedValue([] as any)
})

describe("the Contacts page (owner, 2026-10-18)", () => {
  it("shows a Sales User only contacts of accounts they own or are assigned to", async () => {
    await listAllContacts(q(), USER)
    expect(findManyArgs().where).toEqual({
      deletedAt: null,
      AND: [{ salesAccount: { OR: [{ ownerEmployeeId: "emp-1" }, { assignments: { some: { employeeId: "emp-1" } } }] } }, {}, {}, {}, {}, {}],
    })
  })

  it("shows a Sales Admin every contact", async () => {
    await listAllContacts(q(), ADMIN)
    expect(findManyArgs().where).toEqual({ deletedAt: null, AND: [{ salesAccount: {} }, {}, {}, {}, {}, {}] })
  })

  it("searches name, job title, phone, email and account name, ignoring case and taking % and _ as letters", async () => {
    await listAllContacts(q({ q: " 50%_Ltd " }), ADMIN)
    const text = { contains: "50%_Ltd", mode: "insensitive" }
    expect(findManyArgs().where.AND[1]).toEqual({
      OR: [
        { name: text }, { designation: text }, { phone: text }, { otherPhones: { has: "50%_Ltd" } }, { email: text },
        { salesAccount: { name: text } }, { salesAccount: { industry: text } },
      ],
    })
  })

  it("filters by industry as a whole word, ignoring case, and by status", async () => {
    await listAllContacts(q({ industry: " banking ", status: "VERIFIED" }), ADMIN)
    expect(findManyArgs().where.AND.slice(2, 4)).toEqual([
      { salesAccount: { industry: { equals: "banking", mode: "insensitive" } } },
      { status: "VERIFIED" },
    ])
  })

  it("refuses a status that is not in the list", () => {
    expect(() => q({ status: "MAYBE" })).toThrow()
  })

  it("lists each industry once, whatever the letter case, from the accounts the viewer can see", async () => {
    vi.mocked(prisma.salesAccount.findMany).mockResolvedValue(
      [{ industry: "Banking" }, { industry: "banking" }, { industry: "Garments" }, { industry: " " }] as any,
    )
    const page = await listAllContacts(q(), USER)
    expect(page.industries).toEqual(["Banking", "Garments"])
    const args = vi.mocked(prisma.salesAccount.findMany).mock.calls[0][0] as any
    expect(args.where.AND[0]).toEqual({ OR: [{ ownerEmployeeId: "emp-1" }, { assignments: { some: { employeeId: "emp-1" } } }] })
  })

  it("pages by 50 and sorts by account name", async () => {
    await listAllContacts(q({ page: "2", sort: "account", dir: "desc" }), ADMIN)
    expect(findManyArgs()).toMatchObject({ skip: 50, take: 50, orderBy: [{ salesAccount: { name: "desc" } }, { id: "asc" }] })
  })

  it("answers rows with the account, and the total for paging", async () => {
    vi.mocked(prisma.salesContact.count).mockResolvedValue(73)
    const page = await listAllContacts(q(), ADMIN)
    expect(page).toEqual({
      rows: [{
        id: "c-1", name: "Karim Ahmed", designation: "IT Manager", phone: "01700000000", otherPhones: [], email: "karim@alpha.com",
        status: "VERIFIED", isPrimary: true, isChampion: true, isEconomicBuyer: true, note: null, verifiedAt: "2026-12-01T00:00:00.000Z",
        canManage: true, accountId: "acc-1", accountName: "Alpha Ltd", accountIndustry: "Banking",
      }],
      total: 73, page: 1, pageSize: 50, industries: [],
    })
  })

  it("refuses a page below 1 and an unknown sort", () => {
    expect(listContactsQuerySchema.safeParse({ page: "0" }).success).toBe(false)
    expect(listContactsQuerySchema.safeParse({ sort: "salary" }).success).toBe(false)
  })

  it("downloads the same rows, with no paging, under the title Contacts", async () => {
    const spec = await buildContactsExportSpec(q({ q: "alpha", page: "3" }), USER)
    expect(findManyArgs().skip).toBeUndefined()
    expect(findManyArgs().where.AND[1].OR).toHaveLength(7)
    expect(spec.title).toBe("Contacts")
    expect(spec.rows).toEqual([["Karim Ahmed", "IT Manager", "Champion, Economic Buyer", "01700000000", "karim@alpha.com", "Alpha Ltd", "Banking", "Verified"]])
  })
})

describe("the order of the Contacts list (owner, 2026-11-10)", () => {
  it("puts the newest contact first when no column is chosen", () => {
    expect(contactsOrderBy("added", undefined)).toEqual([{ createdAt: "desc" }, { id: "asc" }])
  })

  it("still sorts a chosen column A to Z unless told otherwise", () => {
    expect(contactsOrderBy("name", undefined)).toEqual([{ name: "asc" }, { id: "asc" }])
    expect(contactsOrderBy("name", "desc")).toEqual([{ name: "desc" }, { id: "asc" }])
  })
})

describe("contact roles and the account filter", () => {
  it("filters by role and account inside the person's own accounts", async () => {
    await listAllContacts(q({ role: "CHAMPION", accountId: "7b0b3a52-1d5e-4a0c-9a3f-2f9c1c9b7d11" }), USER)
    expect(findManyArgs().where.AND[0]).toEqual({ salesAccount: { OR: [{ ownerEmployeeId: "emp-1" }, { assignments: { some: { employeeId: "emp-1" } } }] } })
    expect(findManyArgs().where.AND.slice(4)).toEqual([{ isChampion: true }, { salesAccountId: "7b0b3a52-1d5e-4a0c-9a3f-2f9c1c9b7d11" }])
  })

  it("filters Economic Buyers", async () => {
    await listAllContacts(q({ role: "ECONOMIC_BUYER" }), ADMIN)
    expect(findManyArgs().where.AND[4]).toEqual({ isEconomicBuyer: true })
  })

  it("says plainly when the role or account is not in the list", () => {
    expect(listContactsQuerySchema.safeParse({ role: "BOSS" }).error!.issues[0].message).toBe("Choose a role from the list.")
    expect(listContactsQuerySchema.safeParse({ accountId: "x" }).error!.issues[0].message).toBe("Choose an account from the list.")
  })

  it("says the person may manage only when they work the account", async () => {
    const other = { ...ROW, salesAccount: { ...ROW.salesAccount, ownerEmployeeId: "emp-7", assignments: [{ employeeId: "emp-8" }] } }
    vi.mocked(prisma.salesContact.findMany).mockResolvedValue([other] as any)
    expect((await listAllContacts(q(), USER)).rows[0].canManage).toBe(false)
    expect((await listAllContacts(q(), ADMIN)).rows[0].canManage).toBe(true)
  })

  it("puts the role in the export note", async () => {
    const spec = await buildContactsExportSpec(q({ role: "CHAMPION" }), ADMIN)
    expect(spec.filterNote).toBe("Role: Champion")
  })
})
