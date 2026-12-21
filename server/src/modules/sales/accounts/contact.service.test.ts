import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    salesAccount: { findFirst: vi.fn(), findUnique: vi.fn() },
    salesContact: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    user: { findUnique: vi.fn() },
    employee: { findUnique: vi.fn() },
    auditLog: { create: vi.fn() },
    event: { create: vi.fn() },
  },
}))

import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { addContact, deleteContact, listContacts, setContactStatus, setPrimaryContact, updateContact } from "./contact.service"

const USER = {
  sub: "user-2",
  role: "EMPLOYEE",
  email: "rahim@demo.com",
  mustChangePassword: false,
  salesRole: "SALES_USER",
} as any

/** What `salesContact.create`/`update` hand back, so `toSummary` has fields. */
const ROW = {
  id: "c-1",
  salesAccountId: "sa-1",
  name: "Mr Rahman",
  designation: "Head of Procurement",
  phone: "01700000000",
  otherPhones: [],
  email: null,
  isPrimary: false,
  status: "UNVERIFIED",
  verifiedAt: null,
  note: null,
  createdAt: new Date("2026-09-07"),
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-2" } } as any)
  // In scope unless a test says otherwise.
  vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue({
    id: "sa-1",
    ownerEmployeeId: "emp-9",
  } as any)
  vi.mocked(prisma.salesAccount.findUnique).mockResolvedValue({
    id: "sa-1",
    ownerEmployeeId: "emp-9",
  } as any)
  vi.mocked(prisma.salesContact.create).mockResolvedValue(ROW as any)
  vi.mocked(prisma.salesContact.update).mockResolvedValue(ROW as any)
})

describe("addContact", () => {
  it("creates the contact and audits it", async () => {
    const result = await addContact(
      "sa-1",
      { name: "Mr Rahman", designation: "Head of Procurement", phone: "01700000000" },
      USER
    )

    expect(result).toMatchObject({ id: "c-1", name: "Mr Rahman", isPrimary: false })
    expect(prisma.salesContact.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ salesAccountId: "sa-1", createdBy: "user-2" }),
      })
    )
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: "SALES_CONTACT",
          entityId: "c-1",
          action: "CREATE",
          changedBy: "user-2",
        }),
      })
    )
  })

  // Verification is an act, not a default, and so is being the primary.
  it("does not silently make a new contact primary or verified", async () => {
    await addContact("sa-1", { name: "Mr Rahman" }, USER)

    const data = vi.mocked(prisma.salesContact.create).mock.calls[0][0].data as any
    expect(data.isPrimary).toBeUndefined()
    expect(data.status).toBeUndefined()
  })

  it("refuses to add a contact to an account the caller cannot see", async () => {
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(addContact("sa-9", { name: "Someone" }, USER)).rejects.toThrow(AppError)

    expect(prisma.salesContact.create).not.toHaveBeenCalled()
  })
})

describe("listContacts", () => {
  it("returns the primary first, then by name", async () => {
    vi.mocked(prisma.salesContact.findMany).mockResolvedValue([ROW] as any)

    const result = await listContacts("sa-1", USER)

    expect(result).toHaveLength(1)
    expect(prisma.salesContact.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { salesAccountId: "sa-1", deletedAt: null },
        orderBy: [{ isPrimary: "desc" }, { name: "asc" }],
      })
    )
  })

  // listContacts is a read, gated by the permissive requireAccountVisible:
  // any Sales Hub member may see an account's contacts, so this only 404s
  // for an account that genuinely does not exist.
  it("refuses a list for an account that does not exist", async () => {
    vi.mocked(prisma.salesAccount.findUnique).mockResolvedValue(null)

    await expect(listContacts("sa-9", USER)).rejects.toThrow(AppError)

    expect(prisma.salesContact.findMany).not.toHaveBeenCalled()
  })
})

describe("setPrimaryContact", () => {
  beforeEach(() => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([] as any)
  })

  it("locks the account row before re-reading or changing any contact", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: false,
    } as any)
    vi.mocked(prisma.salesContact.findFirst)
      .mockResolvedValueOnce({ ...ROW, id: "c-2", isPrimary: false } as any)
      .mockResolvedValueOnce({ ...ROW, id: "c-1", isPrimary: true } as any)

    await setPrimaryContact("c-2", USER)

    // The lock must be taken before anything inside the transaction reads or
    // writes a contact row, or two concurrent promotions can both see A as
    // primary and both demote-then-promote, leaving two primaries.
    const lockedAt = vi.mocked(prisma.$queryRaw).mock.invocationCallOrder[0]
    const reReadAt = vi.mocked(prisma.salesContact.findFirst).mock.invocationCallOrder[0]
    const wroteAt = vi.mocked(prisma.salesContact.update).mock.invocationCallOrder[0]
    expect(lockedAt).toBeLessThan(reReadAt)
    expect(lockedAt).toBeLessThan(wroteAt)
  })

  it("demotes the previous primary before promoting the new one, and audits both", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: false,
    } as any)
    vi.mocked(prisma.salesContact.findFirst)
      .mockResolvedValueOnce({ ...ROW, id: "c-2", name: "Ms Begum", isPrimary: false } as any)
      .mockResolvedValueOnce({ ...ROW, id: "c-1", name: "Mr Rahman", isPrimary: true } as any)
    vi.mocked(prisma.salesContact.update).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: true,
    } as any)

    await setPrimaryContact("c-2", USER)

    const calls = vi.mocked(prisma.salesContact.update).mock.calls
    const demoteCall = calls.find((call) => (call[0] as any).where.id === "c-1")
    const promoteCall = calls.find((call) => (call[0] as any).where.id === "c-2")
    expect(demoteCall?.[0]).toMatchObject({ where: { id: "c-1" }, data: { isPrimary: false } })
    expect(promoteCall?.[0]).toMatchObject({ where: { id: "c-2" }, data: { isPrimary: true } })

    // Order matters. A promote-then-demote leaves two rows claiming primary,
    // and anything reading in between sees whichever the sort returned.
    const demoteOrder = vi.mocked(prisma.salesContact.update).mock.invocationCallOrder[0]
    const promoteOrder = vi.mocked(prisma.salesContact.update).mock.invocationCallOrder[1]
    expect(demoteOrder).toBeLessThan(promoteOrder)

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: "SALES_CONTACT",
          entityId: "c-1",
          action: "UPDATE",
          changedBy: "user-2",
          before: { isPrimary: true },
          after: { isPrimary: false },
        }),
      })
    )
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: "SALES_CONTACT",
          entityId: "c-2",
          action: "UPDATE",
          changedBy: "user-2",
          before: { isPrimary: false },
          after: { isPrimary: true },
        }),
      })
    )
  })

  it("does not audit a demotion when the account has no previous primary", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: false,
    } as any)
    vi.mocked(prisma.salesContact.findFirst)
      .mockResolvedValueOnce({ ...ROW, id: "c-2", isPrimary: false } as any)
      .mockResolvedValueOnce(null)

    await setPrimaryContact("c-2", USER)

    expect(prisma.salesContact.update).toHaveBeenCalledTimes(1)
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ entityId: "c-2" }) })
    )
  })

  it("writes nothing when the contact is already the primary", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      isPrimary: true,
    } as any)
    vi.mocked(prisma.salesContact.findFirst).mockResolvedValueOnce({
      ...ROW,
      isPrimary: true,
    } as any)

    await setPrimaryContact("c-1", USER)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  // Guards the invariant even when the pre-lock read is stale: a concurrent
  // request may have already promoted this contact by the time the lock is
  // granted, and the post-lock re-read must be what decides the no-op.
  it("stays a no-op when a concurrent request already promoted this contact before the lock was granted", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: false,
    } as any)
    vi.mocked(prisma.salesContact.findFirst).mockResolvedValueOnce({
      ...ROW,
      id: "c-2",
      isPrimary: true,
    } as any)

    await setPrimaryContact("c-2", USER)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it("refuses a contact on an account the caller cannot see", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      salesAccountId: "sa-9",
    } as any)
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(setPrimaryContact("c-1", USER)).rejects.toThrow(AppError)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
  })

  it("404s a contact that does not exist", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(null)

    await expect(setPrimaryContact("c-nope", USER)).rejects.toThrow(/contact/i)
  })

  it("rolls back both contact changes when writing an audit fails", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      id: "c-2",
      isPrimary: false,
    } as any)
    vi.mocked(prisma.salesContact.findFirst)
      .mockResolvedValueOnce({ ...ROW, id: "c-2", isPrimary: false } as any)
      .mockResolvedValueOnce({ ...ROW, id: "c-1", isPrimary: true } as any)
    vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error("db down"))

    await expect(setPrimaryContact("c-2", USER)).rejects.toThrow("db down")
  })
})

describe("setContactStatus", () => {
  it("stamps verifiedAt and verifiedBy when a contact is marked VERIFIED", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await setContactStatus("c-1", { status: "VERIFIED" }, USER)

    expect(prisma.salesContact.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "c-1" },
        data: expect.objectContaining({
          status: "VERIFIED",
          verifiedBy: "user-2",
          verifiedAt: expect.any(Date),
        }),
      })
    )
  })

  it("puts a verification on the account timeline", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await setContactStatus("c-1", { status: "VERIFIED" }, USER)

    expect(prisma.event.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          type: "sales.contact.verified",
          entity: "SALES_ACCOUNT",
          entityId: "sa-1",
        }),
      })
    )
  })

  // A stale verification is worse than none: it says somebody reached this
  // person when the last attempt proved otherwise.
  it("clears verifiedAt when a verified contact is later marked INVALID", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({
      ...ROW,
      status: "VERIFIED",
      verifiedAt: new Date("2026-08-01"),
    } as any)

    await setContactStatus("c-1", { status: "INVALID" }, USER)

    expect(prisma.salesContact.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: "INVALID",
          verifiedAt: null,
          verifiedBy: null,
        }),
      })
    )
    expect(prisma.event.create).not.toHaveBeenCalled()
  })

  it("audits a status change with before and after", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await setContactStatus("c-1", { status: "UNREACHABLE", note: "Rang out twice" }, USER)

    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: "SALES_CONTACT",
          entityId: "c-1",
          action: "UPDATE",
          changedBy: "user-2",
          before: { status: "UNVERIFIED" },
          after: { status: "UNREACHABLE" },
          note: "Rang out twice",
        }),
      })
    )
  })

  it("writes nothing when the status is already what was asked for", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await setContactStatus("c-1", { status: "UNVERIFIED" }, USER)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
    expect(prisma.auditLog.create).not.toHaveBeenCalled()
  })

  it("refuses a contact on an account the caller cannot see", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(setContactStatus("c-1", { status: "VERIFIED" }, USER)).rejects.toThrow(AppError)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
  })
})

describe("updateContact", () => {
  it("updates only the fields sent, and audits before and after", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)
    vi.mocked(prisma.salesContact.update).mockResolvedValue({
      ...ROW,
      designation: "Head of IT",
    } as any)

    await updateContact("c-1", { designation: "Head of IT" }, USER)

    expect(prisma.salesContact.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "c-1" },
        // Unsent fields keep the row's current value, not undefined —
        // Prisma would otherwise interpret `undefined` as "no change" only
        // by luck of the field being absent from the object, not by design.
        data: {
          name: "Mr Rahman",
          designation: "Head of IT",
          phone: "01700000000",
          otherPhones: [],
          email: null,
          note: null,
        },
      })
    )
    expect(prisma.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          entity: "SALES_CONTACT",
          entityId: "c-1",
          action: "UPDATE",
          changedBy: "user-2",
          before: expect.objectContaining({ designation: "Head of Procurement" }),
          after: expect.objectContaining({ designation: "Head of IT" }),
        }),
      })
    )
  })

  it("clears a field when it is explicitly set to null", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await updateContact("c-1", { designation: null }, USER)

    expect(prisma.salesContact.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ designation: null }) })
    )
  })

  it("refuses an edit that would leave the contact with no phone and no email", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)

    await expect(updateContact("c-1", { phone: null }, USER)).rejects.toThrow(/phone number or an email/i)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
  })

  it("allows clearing the phone when the contact still has an email", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({ ...ROW, email: "rahman@demo.com" } as any)

    await updateContact("c-1", { phone: null }, USER)

    expect(prisma.salesContact.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ phone: null, email: "rahman@demo.com" }) })
    )
  })

  it("refuses an edit on an account the caller cannot see", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(updateContact("c-1", { name: "New Name" }, USER)).rejects.toThrow(AppError)

    expect(prisma.salesContact.update).not.toHaveBeenCalled()
  })

  it("404s a contact that does not exist", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(null)

    await expect(updateContact("c-nope", { name: "New Name" }, USER)).rejects.toThrow(/contact/i)
  })
})

describe("Champion and Economic Buyer", () => {
  const data = (fn: "create" | "update") => (vi.mocked(prisma.salesContact[fn]).mock.calls[0][0] as any).data
  const audit = () => (vi.mocked(prisma.auditLog.create).mock.calls[0][0] as any).data

  it("saves both roles on add, and audits them", async () => {
    vi.mocked(prisma.salesContact.create).mockResolvedValue({ ...ROW, isChampion: true, isEconomicBuyer: true } as any)
    await addContact("sa-1", { name: "Mr Rahman", phone: "01700000000", isChampion: true, isEconomicBuyer: true }, USER)
    expect(data("create")).toMatchObject({ isChampion: true, isEconomicBuyer: true })
    expect(audit().after).toMatchObject({ isChampion: true, isEconomicBuyer: true })
  })

  it("leaves both roles off when not sent", async () => {
    await addContact("sa-1", { name: "Mr Rahman", phone: "01700000000" }, USER)
    expect(data("create")).toMatchObject({ isChampion: false, isEconomicBuyer: false })
  })

  it("changes only the role that was sent", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({ ...ROW, isChampion: true, isEconomicBuyer: true } as any)
    vi.mocked(prisma.salesContact.update).mockResolvedValue({ ...ROW, isChampion: false, isEconomicBuyer: true } as any)
    await updateContact("c-1", { isChampion: false }, USER)
    expect(data("update")).toMatchObject({ isChampion: false, isEconomicBuyer: true })
    expect(audit().before).toMatchObject({ isChampion: true })
    expect(audit().after).toMatchObject({ isChampion: false })
  })
})

describe("deleteContact", () => {
  it("hides the contact, drops the main mark and audits it", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({ ...ROW, isPrimary: true } as any)
    await deleteContact("c-1", USER)
    const data = (vi.mocked(prisma.salesContact.update).mock.calls[0][0] as any).data
    expect(data).toMatchObject({ deletedBy: "user-2", isPrimary: false })
    expect(data.deletedAt).toBeInstanceOf(Date)
    expect((vi.mocked(prisma.auditLog.create).mock.calls[0][0] as any).data).toMatchObject({
      entity: "SALES_CONTACT", action: "DELETE", before: { name: "Mr Rahman", isPrimary: true },
    })
  })

  it("refuses on an account the person cannot work", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue(ROW as any)
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)
    await expect(deleteContact("c-1", USER)).rejects.toThrow(AppError)
    expect(prisma.salesContact.update).not.toHaveBeenCalled()
  })

  it("404s a contact that is already deleted", async () => {
    vi.mocked(prisma.salesContact.findUnique).mockResolvedValue({ ...ROW, deletedAt: new Date() } as any)
    await expect(deleteContact("c-1", USER)).rejects.toThrow(/does not exist/)
  })

  it("lists only live contacts", async () => {
    vi.mocked(prisma.salesContact.findMany).mockResolvedValue([] as any)
    await listContacts("sa-1", USER)
    expect((vi.mocked(prisma.salesContact.findMany).mock.calls[0][0] as any).where).toEqual({ salesAccountId: "sa-1", deletedAt: null })
  })
})
