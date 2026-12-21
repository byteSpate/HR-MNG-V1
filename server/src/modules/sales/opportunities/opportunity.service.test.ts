import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    idCounter: { upsert: vi.fn() },
    user: { findUnique: vi.fn(), findMany: vi.fn() },
    employee: { findUnique: vi.fn(), findMany: vi.fn() },
    salesAccount: { findFirst: vi.fn(), findUnique: vi.fn() },
    salesAccountAssignment: { findUnique: vi.fn(), create: vi.fn() },
    opportunity: {
      create: vi.fn(), findMany: vi.fn(), findFirst: vi.fn(), findUnique: vi.fn(),
      update: vi.fn(), count: vi.fn(), groupBy: vi.fn(),
    },
    opportunityStageEntry: { findMany: vi.fn(), create: vi.fn(), update: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn(), findMany: vi.fn() },
    event: { create: vi.fn(), findMany: vi.fn() },
    salesComment: { findMany: vi.fn() },
    salesMeeting: { findMany: vi.fn(), findFirst: vi.fn() },
    salesTask: { create: vi.fn() },
    customerPo: { count: vi.fn() },
    supplierBill: { count: vi.fn() },
    project: { count: vi.fn(), create: vi.fn().mockResolvedValue({ id: "p" }) },
    projectMilestone: { createMany: vi.fn() },
    opportunityQuote: { create: vi.fn(), findFirst: vi.fn(), count: vi.fn() },
  },
}))

vi.mock("../sales.permissions", async () => ({
  ...(await vi.importActual<object>("../sales.permissions")),
  canDo: vi.fn().mockResolvedValue(true),
}))

vi.mock("../../customer/customer.link", () => ({ ensureCustomerForAccount: vi.fn() }))

import prisma from "../../../config/prisma"
import { AppError } from "../../../middleware/errorHandler"
import { dec } from "../../payroll/payroll.money"
import { ensureCustomerForAccount } from "../../customer/customer.link"
import {
  changeOpportunityNextStep,
  changeOpportunityStage,
  changeOpportunityStatus,
  createOpportunity,
  getOpportunity,
  getOpportunityHistory,
  getOpportunityTimeline,
  beforeQuotationSummary,
  listOpportunities,
  opportunityForecast,
  listOpportunityOwners,
  setSoftwareNeeded,
  updateOpportunity,
} from "./opportunity.service"
import { nextOpportunitySerial } from "../sales.serial"
import { canDo } from "../sales.permissions"

const USER = {
  sub: "user-1", role: "EMPLOYEE", email: "sales@example.com",
  mustChangePassword: false, salesRole: "SALES_USER",
} as any

// `assignments` is part of the read include, so the fixture carries it too —
// the payload now reports whether the viewer may write to the deal.
const ACCOUNT = {
  id: "account-1",
  name: "Rising Group",
  ownerEmployeeId: "emp-1",
  assignments: [] as { employeeId: string }[],
}
const OWNER = {
  id: "emp-1", fullName: "Rahim", employmentStatus: "ACTIVE", lastWorkingDay: null,
  user: { salesRole: "SALES_USER", isActive: true },
}
const NOW = new Date("2026-09-09T10:00:00.000Z")

const opportunity = (overrides: Record<string, unknown> = {}) => ({
  id: "opp-1", serial: "BS-OPP-00001", salesAccountId: ACCOUNT.id,
  meetingId: null, track: "NETWORKING", name: "Core refresh",
  oemAccountManager: null, amount: dec("125000"), currency: "BDT",
  expectedCloseDate: null, status: "ONGOING", statusReason: null, closedAt: null,
  stage: "ON_DECK", stageChangedAt: NOW,
  nextStep: null, nextStepDueOn: null, ownerEmployeeId: OWNER.id,
  wonByEmployeeId: null, lastActivityAt: NOW, createdBy: USER.sub,
  createdAt: NOW, updatedAt: NOW, owner: OWNER, salesAccount: ACCOUNT, lines: [],
  ...overrides,
})

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.opportunityStageEntry.findMany).mockResolvedValue([])
  vi.useRealTimers()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  // No PO or supplier bill on the deal unless a test says so (final review Fix 5).
  vi.mocked(prisma.customerPo.count).mockResolvedValue(0)
  vi.mocked(prisma.supplierBill.count).mockResolvedValue(0)
  vi.mocked(prisma.project.count).mockResolvedValue(0)
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } } as any)
  vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(ACCOUNT as any)
  vi.mocked(prisma.salesAccount.findUnique).mockResolvedValue(ACCOUNT as any)
  vi.mocked(prisma.employee.findUnique).mockResolvedValue(OWNER as any)
  vi.mocked(prisma.salesAccountAssignment.findUnique).mockResolvedValue(null as any)
  vi.mocked(prisma.salesAccountAssignment.create).mockResolvedValue({ id: "assignment-1" } as any)
  vi.mocked(prisma.idCounter.upsert).mockResolvedValue({ id: "OPP", value: 1 } as any)
  vi.mocked(prisma.opportunity.create).mockResolvedValue(opportunity() as any)
  vi.mocked(prisma.opportunity.findMany).mockResolvedValue([] as any)
  vi.mocked(prisma.opportunity.count).mockResolvedValue(0)
  vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity() as any)
  vi.mocked(prisma.opportunity.findUnique).mockResolvedValue(opportunity() as any)
  vi.mocked(prisma.auditLog.findMany).mockResolvedValue([] as any)
  vi.mocked(prisma.employee.findMany).mockResolvedValue([] as any)
  vi.mocked(prisma.user.findMany).mockResolvedValue([] as any)
  vi.mocked(prisma.opportunity.update).mockImplementation((async (args: any) =>
    opportunity({ ...args.data }) as any) as any)
})

describe("a deal's margin, from its products", () => {
  /** A product line on the deal, priced and with a margin unless a test says otherwise. */
  const line = (overrides: Record<string, unknown> = {}) => ({
    id: "l1", opportunityId: "opp-1", product: "Firewall", oemBrand: null, model: null, quantity: null,
    unitValue: null, lineValue: dec("10000"), marginPercent: dec("12"), note: null, order: 0,
    createdAt: NOW, updatedAt: NOW, ...overrides,
  })

  it("adds up its products' margins", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      lines: [line(), line({ id: "l2", product: "Switch", lineValue: dec("5000"), marginPercent: dec("10"), order: 1 })],
    }) as any)

    const deal = await getOpportunity("opp-1", USER)

    // 12% of 10,000 plus 10% of 5,000.
    expect(deal.marginAmount).toBe("1700.00")
    expect(deal.unmarginedLineCount).toBe(0)
    expect(deal.lines[0]).toMatchObject({ marginPercent: "12.00", marginAmount: "1200.00" })
  })

  it("has no margin rather than ৳0 when no product carries one, and counts the products without", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      // A margin with no Total price cannot be worked out: Total price is never calculated.
      lines: [line({ lineValue: null })],
    }) as any)

    const deal = await getOpportunity("opp-1", USER)

    expect(deal.marginAmount).toBeNull()
    expect(deal.unmarginedLineCount).toBe(1)
    expect(deal.lines[0].marginAmount).toBeNull()
  })

  it("no longer keeps a margin on the deal itself", async () => {
    await createOpportunity(
      { salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING", marginPercent: "12" } as any, USER
    )
    await updateOpportunity("opp-1", { name: "Core switch refresh", marginPercent: "15" } as any, USER)

    const created = vi.mocked(prisma.opportunity.create).mock.calls[0][0].data as any
    const updated = vi.mocked(prisma.opportunity.update).mock.calls[0][0].data as any
    expect(created).not.toHaveProperty("marginPercent")
    expect(updated).not.toHaveProperty("marginPercent")
  })
})

describe("opportunity serials and creation", () => {
  it("issues distinct serials from the transaction counter", async () => {
    vi.mocked(prisma.idCounter.upsert)
      .mockResolvedValueOnce({ id: "OPP", value: 1 } as any)
      .mockResolvedValueOnce({ id: "OPP", value: 2 } as any)

    await expect(nextOpportunitySerial(prisma as any)).resolves.toBe("BS-OPP-00001")
    await expect(nextOpportunitySerial(prisma as any)).resolves.toBe("BS-OPP-00002")
  })

  it("defaults the deal owner to the account owner and writes audit and event rows", async () => {
    const result = await createOpportunity(
      { salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING" }, USER
    )

    expect(result.serial).toBe("BS-OPP-00001")
    expect(prisma.opportunity.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        serial: "BS-OPP-00001", ownerEmployeeId: OWNER.id,
        stage: "ON_DECK", status: "ONGOING",
      }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ entity: "OPPORTUNITY", action: "CREATE" }),
    }))
    expect(prisma.event.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        type: "sales.opportunity.created", href: "/opportunities/opp-1",
      }),
    }))
  })

  it("refuses creation on an account the Sales User does not work", async () => {
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null as any)
    await expect(createOpportunity(
      { salesAccountId: "other", name: "Hidden", track: "NETWORKING" }, USER
    )).rejects.toThrow(/does not exist, or is not yours/i)
    expect(prisma.opportunity.create).not.toHaveBeenCalled()
  })

  it("names an owner without account access and explains addAssignment", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({
      ...OWNER, id: "emp-2", fullName: "Karim",
    } as any)
    await expect(createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING",
      ownerEmployeeId: "emp-2",
    }, USER)).rejects.toThrow(/Karim.*addAssignment/i)
  })

  it("adds a missing owner assignment inside the creation transaction when requested", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({ ...OWNER, id: "emp-2", fullName: "Karim" } as any)
    await createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING",
      ownerEmployeeId: "emp-2", addAssignment: true,
    }, USER)
    expect(prisma.salesAccountAssignment.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ salesAccountId: ACCOUNT.id, employeeId: "emp-2" }),
    })
  })

  it("does not auto-assign an employee who cannot open the Sales Hub", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({
      ...OWNER, id: "emp-2", fullName: "Karim", user: { salesRole: "SALES_USER", isActive: false },
    } as any)
    await expect(createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING",
      ownerEmployeeId: "emp-2", addAssignment: true,
    }, USER)).rejects.toThrow(/deactivated|cannot open/i)
    expect(prisma.salesAccountAssignment.create).not.toHaveBeenCalled()
  })

  it("does not accept an ineligible owner merely because they are already assigned", async () => {
    vi.mocked(prisma.employee.findUnique).mockResolvedValue({
      ...OWNER, id: "emp-2", fullName: "Karim", user: { salesRole: null, isActive: true },
    } as any)
    vi.mocked(prisma.salesAccountAssignment.findUnique).mockResolvedValue({ id: "assignment-1" } as any)

    await expect(createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING",
      ownerEmployeeId: "emp-2",
    }, USER)).rejects.toThrow(/Sales Hub access/i)
    expect(prisma.opportunity.create).not.toHaveBeenCalled()
  })

  it("records the meeting a deal came out of, when it was made from that meeting's minutes", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue({ id: "meeting-1" } as any)

    await createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Firewall", track: "NETWORKING", meetingId: "meeting-1",
    } as any, USER)

    expect(prisma.salesMeeting.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "meeting-1", salesAccountId: ACCOUNT.id },
    }))
    expect((vi.mocked(prisma.opportunity.create).mock.calls[0][0] as any).data.meetingId).toBe("meeting-1")
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ after: expect.objectContaining({ meetingId: "meeting-1" }) }),
    }))
  })

  it("refuses a meeting from another account as a deal's origin", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(null)

    await expect(createOpportunity({
      salesAccountId: ACCOUNT.id, name: "Firewall", track: "NETWORKING", meetingId: "meeting-9",
    } as any, USER)).rejects.toThrow(/That meeting is not on this account/)
    expect(prisma.opportunity.create).not.toHaveBeenCalled()
  })
})

describe("opportunity reads and plain edits", () => {
  it("scopes a Sales User list through the parent account and accepts filters", async () => {
    await listOpportunities({ status: "ONGOING", stage: "DEMO_POC", mine: true }, USER)
    expect(prisma.opportunity.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: "ONGOING", stage: "DEMO_POC", ownerEmployeeId: "emp-1",
        salesAccount: { OR: [
          { ownerEmployeeId: "emp-1" },
          { assignments: { some: { employeeId: "emp-1" } } },
        ] },
      }),
    }))
  })

  it("lists every owner represented in the viewer's opportunity directory", async () => {
    vi.mocked(prisma.opportunity.findMany).mockResolvedValue([
      { ownerEmployeeId: "emp-2", owner: { id: "emp-2", fullName: "Karim" } },
      { ownerEmployeeId: "emp-1", owner: { id: "emp-1", fullName: "Rahim" } },
    ] as any)
    await expect(listOpportunityOwners(USER)).resolves.toEqual([
      { id: "emp-2", fullName: "Karim" }, { id: "emp-1", fullName: "Rahim" },
    ])
    expect(prisma.opportunity.findMany).toHaveBeenCalledWith(expect.objectContaining({
      distinct: ["ownerEmployeeId"],
      where: { salesAccount: expect.any(Object) },
    }))
  })

  it("turns dashboard action filters into matching date predicates", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)

    await listOpportunities({ closing: 30, quiet: 30, stuck: 21 } as any, USER)

    expect(prisma.opportunity.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        status: "ONGOING",
        expectedCloseDate: { gte: expect.any(Date), lte: expect.any(Date) },
        lastActivityAt: { lt: expect.any(Date) },
        stageChangedAt: { lt: expect.any(Date) },
      }),
    }))
  })

  it("returns opportunity and line audits as one capped history", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ lines: [] }) as any)
    vi.mocked(prisma.auditLog.findMany)
      // The line has been deleted, so only its create/delete audit anchors it
      // to this Opportunity. Its earlier edits must still remain visible.
      .mockResolvedValueOnce([{ entityId: "line-deleted" }] as any)
      .mockResolvedValueOnce([{
      id: "audit-1", entity: "OPPORTUNITY_LINE", entityId: "line-deleted", action: "UPDATE",
      changedAt: NOW, changedBy: USER.sub, before: { product: "Old" }, after: { product: "Switch" }, note: null,
      }] as any)
    vi.mocked(prisma.user.findMany).mockResolvedValue([{
      id: USER.sub, email: USER.email, displayName: "Rahim", employee: null,
    }] as any)

    await expect(getOpportunityHistory("opp-1", USER)).resolves.toMatchObject({
      items: [{ entity: "OPPORTUNITY_LINE", changedByName: "Rahim", changes: [{ label: "Product" }] }],
      truncated: false,
      limit: 100,
    })
    expect(prisma.auditLog.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { OR: [
        { entity: "OPPORTUNITY", entityId: "opp-1" },
        { entity: "OPPORTUNITY_LINE", entityId: { in: ["line-deleted"] } },
      ] },
      take: 101,
    }))
  })

  it("reports line totals without pretending unpriced lines are zero", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      amount: dec("300"),
      lines: [
        { id: "l1", opportunityId: "opp-1", product: "Switch", lineValue: dec("250"), order: 0, createdAt: NOW, updatedAt: NOW },
        { id: "l2", opportunityId: "opp-1", product: "Service", lineValue: null, order: 1, createdAt: NOW, updatedAt: NOW },
      ],
    }) as any)
    const result = await getOpportunity("opp-1", USER)
    expect(result).toMatchObject({
      amount: "300.00", lineTotal: "250.00", unpricedLineCount: 1,
      amountDiffersFromLines: true,
    })
  })

  it("does not call a null deal amount different from its line total", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      amount: null, lines: [{ id: "l1", opportunityId: "opp-1", product: "Switch", lineValue: dec("250"), order: 0, createdAt: NOW, updatedAt: NOW }],
    }) as any)
    await expect(getOpportunity("opp-1", USER)).resolves.toMatchObject({
      amount: null, amountDiffersFromLines: false,
    })
  })

  it("does not report a difference when no line has been priced yet", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      amount: dec("500000"),
      lines: [
        { id: "l1", opportunityId: "opp-1", product: "Switch", lineValue: null, order: 0, createdAt: NOW, updatedAt: NOW },
        { id: "l2", opportunityId: "opp-1", product: "Service", lineValue: null, order: 1, createdAt: NOW, updatedAt: NOW },
      ],
    }) as any)
    // Nothing has been costed, so there is no line total to differ from.
    // Reporting a difference offers "set deal value to line total", and the
    // total of nothing is zero, so pressing it would wipe a real deal value.
    await expect(getOpportunity("opp-1", USER)).resolves.toMatchObject({
      unpricedLineCount: 2, amountDiffersFromLines: false,
    })
  })

  it("lets the owner, a collaborator and a Sales Admin change quotes alike (owner, 2026-12-20)", async () => {
    expect((await getOpportunity("opp-1", USER)).canEditQuotes).toBe(true)
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-2" } } as any)
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      salesAccount: { ...ACCOUNT, assignments: [{ employeeId: "emp-2" }] },
    }) as any)
    const deal = await getOpportunity("opp-1", USER)
    expect(deal.canManage).toBe(true)
    expect(deal.canEditQuotes).toBe(true)
    expect((await getOpportunity("opp-1", { ...USER, salesRole: "SALES_ADMIN" })).canEditQuotes).toBe(true)
  })

  it("uses the not-visible refusal for an opportunity outside the shared directory", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(null as any)
    await expect(getOpportunity("missing", USER)).rejects.toThrow(/does not exist, or is not yours/i)
  })
})

describe("stage, status, and next step", () => {
  beforeEach(() => vi.setSystemTime(NOW))

  it("moves a stage in either direction and writes one audit and one event", async () => {
    await changeOpportunityStage("opp-1", { stage: "DEMO_POC" }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ stage: "DEMO_POC", stageChangedAt: NOW, lastActivityAt: NOW }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.event.create).toHaveBeenCalledTimes(1)
  })

  it("will not move into the first quote stage without the quote, and moves nothing", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "DEMO_POC", offeredOn: null }) as any)
    await expect(changeOpportunityStage("opp-1", { stage: "BID_SUBMISSION" }, USER)).rejects.toMatchObject({
      statusCode: 400,
      message: "Add the quote amount and date to move to this stage. Or click Move without a quote.",
    })
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("saves Quote 1 at the new stage; its date becomes the Funnel date and its amount the value", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "DEMO_POC", offeredOn: null }) as any)
    vi.mocked(prisma.opportunityQuote.create).mockImplementation((async (a: any) => ({ id: "q-1", ...a.data })) as any)
    vi.mocked(prisma.opportunityQuote.findFirst).mockResolvedValue({ id: "q-1", amount: dec("1200000"), quotedOn: new Date("2026-09-05T00:00:00.000Z") } as any)

    await changeOpportunityStage("opp-1", {
      stage: "BID_SUBMISSION",
      quote: { amount: "1200000", quotedOn: "2026-09-05", reference: null, note: null },
    }, USER)

    expect(prisma.opportunityQuote.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ stage: "BID_SUBMISSION", amount: dec("1200000") }),
    })
    expect(prisma.opportunity.update).toHaveBeenCalledWith({
      where: { id: "opp-1" }, data: { offeredOn: new Date("2026-09-05T00:00:00.000Z") },
    })
    expect(prisma.opportunity.update).toHaveBeenCalledWith({
      where: { id: "opp-1" }, data: expect.objectContaining({ amount: dec("1200000") }),
    })
  })

  it("moves without a quote when given a reason, sets today as the Funnel date and writes the reason to History", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "SOLUTIONING", offeredOn: null }) as any)

    await changeOpportunityStage("opp-1", { stage: "BID_SUBMISSION", skipQuoteReason: "OEM price next week" }, USER)

    expect(prisma.opportunityQuote.create).not.toHaveBeenCalled()
    expect(prisma.opportunity.update).toHaveBeenCalledWith({
      where: { id: "opp-1" }, data: { offeredOn: new Date("2026-09-09T00:00:00.000Z") },
    })
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ note: "Moved without a quote: OEM price next week" }),
    })
  })

  it("refuses to move without a quote when a Sales Admin has turned that off", async () => {
    vi.mocked(canDo).mockResolvedValueOnce(false)
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "DEMO_POC", offeredOn: null }) as any)
    await expect(changeOpportunityStage("opp-1", { stage: "BID_SUBMISSION", skipQuoteReason: "later" }, USER))
      .rejects.toMatchObject({
        statusCode: 403,
        message: "A Sales Admin has turned off moving without a quote. Add the quote to move to this stage.",
      })
    expect(canDo).toHaveBeenCalledWith(USER, "opportunity.skip_quote")
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("refuses a quote sent with a stage that is not a quote stage, and a skip that is not needed", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "ON_DECK", offeredOn: null }) as any)
    await expect(changeOpportunityStage("opp-1", {
      stage: "SOLUTIONING", quote: { amount: "5", quotedOn: "2026-09-08", reference: null, note: null },
    }, USER)).rejects.toMatchObject({ statusCode: 400, message: "Quotes are added from a quote stage." })
    await expect(changeOpportunityStage("opp-1", { stage: "SOLUTIONING", skipQuoteReason: "x" }, USER))
      .rejects.toMatchObject({ statusCode: 400, message: "Only the first move to a quote stage can skip the quote." })
  })

  it("moves an Opportunity already on the Funnel with no quote without asking again", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      stage: "BID_SUBMISSION", offeredOn: new Date("2026-08-21T00:00:00.000Z"),
    }) as any)
    await changeOpportunityStage("opp-1", { stage: "TECHNICAL_WIN" }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledTimes(1)
  })

  it("does not stamp a stage that comes before the proposal", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      stage: "SOLUTIONING", offeredOn: null,
    }) as any)

    await changeOpportunityStage("opp-1", { stage: "DEMO_POC" }, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledTimes(1)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ offeredOn: expect.anything() }),
    }))
  })

  it("does not overwrite an offer date when a deal on the Funnel moves on to Technical Win", async () => {
    const offeredOn = new Date("2026-08-21T00:00:00.000Z")
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      stage: "BID_SUBMISSION", offeredOn,
    }) as any)

    await changeOpportunityStage("opp-1", { stage: "TECHNICAL_WIN" }, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledTimes(1)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ offeredOn: expect.anything() }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
  })

  it("refuses a stage change on a won deal and says its stage stays put", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ status: "WON" }) as any)
    await expect(changeOpportunityStage("opp-1", { stage: "TECHNICAL_WIN" }, USER))
      .rejects.toThrow(/cannot move its stage/i)
  })

  it("requires a reason for a lost deal and leaves the stage untouched", async () => {
    await expect(changeOpportunityStatus("opp-1", { status: "LOST" }, USER))
      .rejects.toThrow(/reason/i)
    expect(prisma.opportunity.update).not.toHaveBeenCalled()

    await changeOpportunityStatus("opp-1", { status: "LOST", statusReason: "Competitor" }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.not.objectContaining({ stage: expect.anything() }),
    }))
  })

  it("refuses any second status change, because Won, Lost and Cancelled are final", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ status: "WON", closedAt: NOW }) as any)
    await expect(changeOpportunityStatus("opp-1", { status: "LOST", statusReason: "Price" }, USER))
      .rejects.toThrow("This Opportunity is already Won. If this is a mistake, a Sales Admin can correct it.")
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("never checks for money when the deal is not leaving Won", async () => {
    await changeOpportunityStatus("opp-1", { status: "LOST", statusReason: "Price" }, USER)
    expect(prisma.customerPo.count).not.toHaveBeenCalled()
    expect(prisma.supplierBill.count).not.toHaveBeenCalled()
  })

  it("refuses Won while a product line has no supplier, naming the line (Review Focus 4)", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      status: "ONGOING",
      lines: [
        { id: "l1", product: "FortiGate 100F", supplierId: "s1" },
        { id: "l2", product: "Installation", supplierId: null },
      ],
    }) as any)
    await expect(changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, USER))
      .rejects.toThrow("Pick a supplier for every product before marking this Opportunity won. Missing: Installation.")
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("stamps the current owner as winner on the first win", async () => {
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ wonBy: { connect: { id: "emp-1" } } }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.event.create).toHaveBeenCalledTimes(1)
  })

  it("creates or links the account's customer when the deal is Won", async () => {
    await changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, USER)
    expect(ensureCustomerForAccount).toHaveBeenCalledWith(expect.anything(), "account-1", "skip-on-conflict", USER.sub)
  })

  it("leaves customers alone when the deal is Lost", async () => {
    await changeOpportunityStatus("opp-1", { status: "LOST", statusReason: "Price" }, USER)
    expect(ensureCustomerForAccount).not.toHaveBeenCalled()
  })

  it("updates next-step date at UTC midnight with one audit and one event", async () => {
    await changeOpportunityNextStep("opp-1", {
      nextStep: "Send revised BOM", nextStepDueOn: "2026-09-12",
    }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        nextStepDueOn: new Date("2026-09-12T00:00:00.000Z"), lastActivityAt: NOW,
      }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.event.create).toHaveBeenCalledTimes(1)
    expect(prisma.salesTask.create).not.toHaveBeenCalled()
  })

  it("also makes a task for whoever ticked the box, with the step's text and date", async () => {
    vi.mocked(prisma.salesTask.create).mockResolvedValue({ id: "task-1" } as any)

    await changeOpportunityNextStep("opp-1", {
      nextStep: "Send revised BOM", nextStepDueOn: "2026-09-12", alsoCreateTask: true,
    }, USER)

    expect(prisma.salesTask.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        title: "Send revised BOM", dueOn: new Date("2026-09-12T00:00:00.000Z"),
        assignedToEmployeeId: "emp-1", origin: "SELF",
        salesAccountId: "account-1", opportunityId: "opp-1",
      }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ entity: "SALES_TASK", action: "CREATE" }),
    }))
  })

  it("refuses the box without a step and a date, and changes nothing", async () => {
    await expect(changeOpportunityNextStep("opp-1", {
      nextStep: "Send revised BOM", nextStepDueOn: null, alsoCreateTask: true,
    }, USER)).rejects.toThrow(/date/i)
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
    expect(prisma.salesTask.create).not.toHaveBeenCalled()
  })
})

describe("the deal Timeline, management notes", () => {
  const ADMIN = { ...USER, salesRole: "SALES_ADMIN" } as any

  beforeEach(() => {
    vi.mocked(prisma.salesComment.findMany).mockResolvedValue([] as any)
    vi.mocked(prisma.event.findMany).mockResolvedValue([] as any)
    vi.mocked(prisma.salesMeeting.findMany).mockResolvedValue([] as any)
  })

  it("puts meetings about the deal on its Timeline", async () => {
    vi.mocked(prisma.salesMeeting.findMany).mockResolvedValue([{
      id: "meeting-1", title: "Firewall walkthrough", mode: "CUSTOMER_SITE", status: "SCHEDULED",
      scheduledAt: new Date("2026-09-20T04:00:00.000Z"),
    }] as any)

    const { items } = await getOpportunityTimeline("opp-1", USER)

    expect(prisma.salesMeeting.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { opportunityId: "opp-1" },
    }))
    expect(items).toContainEqual(expect.objectContaining({
      id: "meeting:meeting-1", kind: "meeting", title: "Firewall walkthrough",
      at: "2026-09-20T04:00:00.000Z",
    }))
  })

  it("keeps each linked meeting's story on the deal Timeline, not only its current state", async () => {
    vi.mocked(prisma.event.findMany).mockResolvedValue([{
      id: "ev-9", type: "sales.meeting.rescheduled", createdAt: new Date("2026-09-15T06:00:00.000Z"),
      title: "Meeting moved: Firewall walkthrough", meta: "Sun 20 Sep, 10:00 to Mon 21 Sep, 10:00",
    }] as any)

    const { items } = await getOpportunityTimeline("opp-1", USER)

    // The deal's own events, and the account's meeting events keyed to this deal.
    const where = (vi.mocked(prisma.event.findMany).mock.calls[0][0] as any).where
    expect(where.OR).toContainEqual({ entity: "OPPORTUNITY", entityId: "opp-1" })
    expect(where.OR).toContainEqual({
      entity: "SALES_ACCOUNT", entityId: "account-1", type: { startsWith: "sales.meeting." },
      payload: { path: ["opportunityId"], equals: "opp-1" },
    })
    expect(items).toContainEqual(expect.objectContaining({
      id: "event:ev-9", kind: "event", title: "Meeting moved: Firewall walkthrough",
    }))
  })

  it("shows when a linked meeting's minutes were written and sent", async () => {
    await getOpportunityTimeline("opp-1", USER)

    const where = (vi.mocked(prisma.event.findMany).mock.calls[0][0] as any).where
    expect(where.OR).toContainEqual({
      entity: "SALES_ACCOUNT", entityId: "account-1", type: { startsWith: "sales.minutes." },
      payload: { path: ["opportunityId"], equals: "opp-1" },
    })
  })

  it("leaves management notes out of a Sales User's deal Timeline", async () => {
    await getOpportunityTimeline("opp-1", USER)

    expect(prisma.salesComment.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ kind: { not: "MANAGEMENT_NOTE" } }),
    }))
  })

  it("keeps management notes in a Sales Admin's deal Timeline", async () => {
    await getOpportunityTimeline("opp-1", ADMIN)

    const where = (vi.mocked(prisma.salesComment.findMany).mock.calls[0][0] as any).where
    expect(where).not.toHaveProperty("kind")
  })
})

// The weekly report's Application column is a fact about the deal, so it is
// set once on the deal and read from there (revision §26.9, §26.17).
describe("software needed on a deal", () => {
  beforeEach(() => vi.setSystemTime(NOW))

  it("records a Yes, with one audit row and one event", async () => {
    await setSoftwareNeeded("opp-1", { softwareNeeded: true }, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ softwareNeeded: true, lastActivityAt: NOW }),
    }))
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.event.create).toHaveBeenCalledTimes(1)
  })

  it("records a No", async () => {
    await setSoftwareNeeded("opp-1", { softwareNeeded: false }, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ softwareNeeded: false }),
    }))
  })

  it("clears it back to blank, because not asked and no software are different facts", async () => {
    await setSoftwareNeeded("opp-1", { softwareNeeded: null }, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ softwareNeeded: null }),
    }))
  })

  it("refuses a deal the caller cannot write to, and changes nothing", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(null as any)

    await expect(setSoftwareNeeded("opp-1", { softwareNeeded: true }, USER)).rejects.toMatchObject({
      statusCode: 404,
    })
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })
})

describe("Software Development track", () => {
  it("creates a Software Opportunity", async () => {
    await createOpportunity({ salesAccountId: ACCOUNT.id, name: "HR app", track: "SOFTWARE_DEVELOPMENT" } as any, USER)
    expect(prisma.opportunity.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ track: "SOFTWARE_DEVELOPMENT", stage: "ON_DECK" }),
    }))
  })

  it("refuses a Software stage on a Networking Opportunity (Review Focus 1)", async () => {
    await expect(changeOpportunityStage("opp-1", { stage: "BRD_SRS" } as any, USER))
      .rejects.toThrow("That stage is for Software Development Opportunities. Pick a Networking stage.")
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("refuses a Networking stage on a Software Opportunity", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ track: "SOFTWARE_DEVELOPMENT" }) as any)
    await expect(changeOpportunityStage("opp-1", { stage: "SOLUTIONING" } as any, USER))
      .rejects.toThrow("That stage is for Networking Opportunities. Pick a Software Development stage.")
  })

  it("will not change the value by hand once there is a quote", async () => {
    vi.mocked(prisma.opportunityQuote.count).mockResolvedValueOnce(2)
    await expect(updateOpportunity("opp-1", { amount: "5000" } as any, USER)).rejects.toMatchObject({
      statusCode: 409, message: "This Opportunity has quotes. To change the amount, add a new quote.",
    })
    vi.mocked(prisma.opportunityQuote.count).mockResolvedValueOnce(0)
    await updateOpportunity("opp-1", { amount: "5000" } as any, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ amount: dec("5000") }),
    }))
  })

  it("changes track while there are no lines, and resets the stage", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "DEMO_POC" }) as any)
    await updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ track: "SOFTWARE_DEVELOPMENT", stage: "ON_DECK", stageChangedAt: expect.any(Date) }),
    }))
  })

  it("refuses a track change once there are lines (Review Focus 2)", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ lines: [{ id: "l1", product: "Firewall", supplierId: "s1" }] }) as any)
    await expect(updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER))
      .rejects.toThrow("Remove the products first. The track can only change while the Opportunity has no products or modules.")
  })

  it("refuses a track change on a closed Opportunity, and says it is closed", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ status: "WON" }) as any)
    await expect(updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER))
      .rejects.toThrow("This Opportunity is closed, so its track cannot change.")
  })

  it("refuses a track change on the Networking side of a Hand-over", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
      opportunity({ handedOverTo: { id: "opp-2", serial: "BS-OPP-00002", name: "Core refresh (Software)" } }) as any)
    await expect(updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER))
      .rejects.toThrow("This Opportunity is linked by a Hand-over, so its track cannot change.")
    expect(prisma.opportunity.update).not.toHaveBeenCalled()
  })

  it("refuses a track change on the Software side of a Hand-over", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
      opportunity({ track: "SOFTWARE_DEVELOPMENT", handedOverFrom: { id: "opp-0", serial: "BS-OPP-00000", name: "Core refresh" } }) as any)
    await expect(updateOpportunity("opp-1", { track: "NETWORKING" } as any, USER))
      .rejects.toThrow("This Opportunity is linked by a Hand-over, so its track cannot change.")
  })

  it("refuses a track change once the Opportunity is in the funnel, because its stage would go back but its offer date would stay", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ offeredOn: new Date("2026-09-01T00:00:00.000Z") }) as any)
    await expect(updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER))
      .rejects.toThrow("This Opportunity is already in the funnel, so its track cannot change.")
  })

  it("records the stage reset in the audit, so History shows the move", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({ stage: "DEMO_POC" }) as any)
    await updateOpportunity("opp-1", { track: "SOFTWARE_DEVELOPMENT" } as any, USER)
    const rows = vi.mocked(prisma.auditLog.create).mock.calls.map((c) => c[0].data)
    // One row per field, so History reads "track moved" and "stage went back".
    expect(rows).toContainEqual(expect.objectContaining({
      before: { track: "NETWORKING" }, after: { track: "SOFTWARE_DEVELOPMENT" },
    }))
    expect(rows).toContainEqual(expect.objectContaining({
      before: { stage: "DEMO_POC" }, after: { stage: "ON_DECK" },
    }))
  })

  it("marks a Software Opportunity Won with no supplier on its modules", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      track: "SOFTWARE_DEVELOPMENT", lines: [{ id: "l1", product: "HR module", supplierId: null }],
    }) as any)
    await changeOpportunityStatus("opp-1", { status: "WON" }, USER)
    expect(prisma.opportunity.update).toHaveBeenCalled()
  })

  it("still wants a supplier on every product of a Networking Opportunity", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(opportunity({
      track: "NETWORKING", lines: [{ id: "l1", product: "Firewall", supplierId: null }],
    }) as any)
    await expect(changeOpportunityStatus("opp-1", { status: "WON", saleType: "PRODUCT" }, USER))
      .rejects.toThrow("Pick a supplier for every product before marking this Opportunity won. Missing: Firewall.")
  })
})

describe("Networking stages", () => {
  beforeEach(() => vi.setSystemTime(NOW))

  it("starts a Networking Opportunity at stage 1 and a Software one at Requirement received", async () => {
    await createOpportunity({ salesAccountId: ACCOUNT.id, name: "Core refresh", track: "NETWORKING" } as any, USER)
    expect(prisma.opportunity.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ stage: "ON_DECK" }),
    }))
    await createOpportunity({ salesAccountId: ACCOUNT.id, name: "HR module", track: "SOFTWARE_DEVELOPMENT" } as any, USER)
    expect(prisma.opportunity.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ stage: "ON_DECK" }),
    }))
  })

  it("puts a Software Opportunity at stage 1 of Networking when its track changes back", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
      opportunity({ track: "SOFTWARE_DEVELOPMENT", stage: "PROPOSAL_SUBMISSION" }) as any)
    await updateOpportunity("opp-1", { track: "NETWORKING" } as any, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ track: "NETWORKING", stage: "ON_DECK" }),
    }))
  })

  it("asks for the quote at stage 4 and at a later stage an Opportunity skips to", async () => {
    for (const stage of ["BID_SUBMISSION", "BID_SUBMISSION", "TECHNICAL_WIN"] as const) {
      vi.clearAllMocks()
      vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
        opportunity({ stage: "ON_DECK", offeredOn: null }) as any)
      await expect(changeOpportunityStage("opp-1", { stage }, USER)).rejects.toMatchObject({ statusCode: 400 })
      expect(prisma.opportunity.update).not.toHaveBeenCalled()
    }
  })

  it("does not stamp stages 2 and 3", async () => {
    for (const stage of ["SOLUTIONING", "DEMO_POC"] as const) {
      vi.clearAllMocks()
      vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
        opportunity({ stage: "ON_DECK", offeredOn: null }) as any)
      await changeOpportunityStage("opp-1", { stage }, USER)
      expect(prisma.opportunity.update).toHaveBeenCalledTimes(1)
    }
  })
})

describe("Before Quotation (owner, 2026-11-02)", () => {
  const NETWORKING_BEFORE = ["ON_DECK", "DISCOVERY_QUALIFICATION", "SOLUTIONING", "DEMO_POC"]
  const SOFTWARE_BEFORE = ["ON_DECK", "REQUIREMENT_GATHERING", "BRD_SRS", "DEMO_POC"]
  const whereOf = (n = 0) => (vi.mocked(prisma.opportunity.findMany).mock.calls[n][0] as any).where

  beforeEach(() => vi.setSystemTime(NOW))

  it("lists ongoing Opportunities that are before the quote stages of their own track", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    await listOpportunities({ view: "BEFORE_QUOTATION" } as any, USER)

    expect(whereOf()).toMatchObject({
      status: "ONGOING",
      OR: [
        { track: "NETWORKING", stage: { in: NETWORKING_BEFORE } },
        { track: "SOFTWARE_DEVELOPMENT", stage: { in: SOFTWARE_BEFORE } },
      ],
    })
  })

  it("never lists a closed one, even when the status filter asks for it", async () => {
    await listOpportunities({ view: "BEFORE_QUOTATION", status: "WON" } as any, USER)
    expect(whereOf().status).toBe("ONGOING")
  })

  it("keeps the other filters", async () => {
    await listOpportunities({ view: "BEFORE_QUOTATION", ownerEmployeeId: "emp-2", stage: "BRD_SRS" } as any, USER)
    expect(whereOf()).toMatchObject({ ownerEmployeeId: "emp-2", stage: "BRD_SRS" })
  })

  it("does not change the plain list when no view is asked for", async () => {
    await listOpportunities({} as any, USER)
    expect(whereOf().OR).toBeUndefined()
    expect(whereOf().status).toBeUndefined()
  })

  it("counts quote due soon, no next step, quiet and stuck, with the same days the dashboard uses", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    vi.mocked(prisma.opportunity.count).mockImplementation((async (args: any) => {
      const w = args.where
      if (w.expectedQuoteOn) return 2
      if (w.nextStep === null) return 3
      if (w.lastActivityAt) return 4
      if (w.stageChangedAt) return 5
      return 10
    }) as any)

    await expect(beforeQuotationSummary({}, USER)).resolves.toEqual({
      total: 10, quoteDueSoon: 2, noNextStep: 3, quiet: 4, stuck: 5,
    })

    const wheres = vi.mocked(prisma.opportunity.count).mock.calls.map((c) => (c[0] as any).where)
    for (const w of wheres) {
      expect(w).toMatchObject({ status: "ONGOING", salesAccount: expect.any(Object) })
      expect(w.OR).toHaveLength(2)
    }
    const quiet = wheres.find((w) => w.lastActivityAt)
    const stuck = wheres.find((w) => w.stageChangedAt)
    const due = wheres.find((w) => w.expectedQuoteOn)
    expect(quiet.lastActivityAt.lt.getTime()).toBe(NOW.getTime() - 30 * 86_400_000)
    expect(stuck.stageChangedAt.lt.getTime()).toBe(NOW.getTime() - 21 * 86_400_000)
    expect(due.expectedQuoteOn.lte.getTime() - due.expectedQuoteOn.gte.getTime()).toBe(14 * 86_400_000)
  })

  it("narrows the counts to one owner when asked", async () => {
    await beforeQuotationSummary({ ownerEmployeeId: "emp-2" }, USER)
    for (const call of vi.mocked(prisma.opportunity.count).mock.calls) {
      expect((call[0] as any).where.ownerEmployeeId).toBe("emp-2")
    }
  })

  it("changes the expected quote date, writes the audit row and counts it as activity", async () => {
    await updateOpportunity("opp-1", { expectedQuoteOn: "2026-11-20" } as any, USER)

    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ expectedQuoteOn: new Date("2026-11-20T00:00:00.000Z"), lastActivityAt: expect.any(Date) }),
    }))
    const audit = vi.mocked(prisma.auditLog.create).mock.calls[0][0] as any
    expect(audit.data).toMatchObject({ entity: "OPPORTUNITY", action: "UPDATE" })
    expect(JSON.stringify(audit.data.after)).toContain("expectedQuoteOn")
  })

  it("clears the expected quote date when null is sent", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
      opportunity({ expectedQuoteOn: new Date("2026-11-20T00:00:00.000Z") }) as any
    )
    await updateOpportunity("opp-1", { expectedQuoteOn: null } as any, USER)
    expect(prisma.opportunity.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ expectedQuoteOn: null }),
    }))
  })

  it("shows the expected quote date on the Opportunity", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(
      opportunity({ expectedQuoteOn: new Date("2026-11-20T00:00:00.000Z") }) as any
    )
    await expect(getOpportunity("opp-1", USER)).resolves.toMatchObject({ expectedQuoteOn: "2026-11-20" })
  })
})

describe("searching the Opportunities list (owner, 2026-11-10)", () => {
  it("searches the number, name, account and owner, without losing the Before Quotation stages", async () => {
    await listOpportunities({ q: "dhaka", view: "BEFORE_QUOTATION" }, USER)
    const where = vi.mocked(prisma.opportunity.findMany).mock.calls[0][0]!.where as any
    expect(where.AND).toEqual([{
      OR: [
        { serial: { contains: "dhaka", mode: "insensitive" } },
        { name: { contains: "dhaka", mode: "insensitive" } },
        { salesAccount: { name: { contains: "dhaka", mode: "insensitive" } } },
        { owner: { fullName: { contains: "dhaka", mode: "insensitive" } } },
      ],
    }])
    // The stage list is still there, so the search narrows it and does not replace it.
    expect(where.OR).toBeDefined()
  })

  it("adds nothing when there is no search", async () => {
    await listOpportunities({}, USER)
    const where = vi.mocked(prisma.opportunity.findMany).mock.calls[0][0]!.where as any
    expect(where).not.toHaveProperty("AND")
  })
})

describe("the quarter and forecast filters (owner, 2026-12-20)", () => {
  const whereOf = () => vi.mocked(prisma.opportunity.findMany).mock.calls[0][0]!.where as any
  const closing = (from: string, to: string) => ({ expectedCloseDate: { gte: new Date(`${from}T00:00:00.000Z`), lt: new Date(`${to}T00:00:00.000Z`) } })

  beforeEach(() => {
    vi.mocked(prisma.opportunity.findMany).mockResolvedValue([] as any)
    vi.mocked(prisma.opportunity.groupBy).mockResolvedValue([] as any)
  })

  it("lists the Opportunities closing in one quarter, or with no closing date", async () => {
    await listOpportunities({ quarter: "2027-Q2" } as any, USER)
    expect(whereOf().AND).toEqual([closing("2027-04-01", "2027-07-01")])
    vi.mocked(prisma.opportunity.findMany).mockClear()
    await listOpportunities({ quarter: "NONE" } as any, USER)
    expect(whereOf().AND).toEqual([{ expectedCloseDate: null }])
  })

  it("keeps a 'closing in 30 days' link and a quarter together", async () => {
    await listOpportunities({ quarter: "2027-Q2", closing: 30 } as any, USER)
    expect(whereOf().expectedCloseDate).toEqual({ gte: expect.any(Date), lte: expect.any(Date) })
    expect(whereOf().AND).toEqual([closing("2027-04-01", "2027-07-01")])
  })

  it("a forecast group means ongoing ones, even beside a Won filter", async () => {
    await listOpportunities({ forecast: "NOT_SET", status: "WON" } as any, USER)
    expect(whereOf().status).toBe("ONGOING")
    expect(whereOf().AND).toContainEqual({ status: "ONGOING", salesStage: null })
  })

  it("adds up the groups over what this person may see, with every filter but the forecast", async () => {
    await opportunityForecast({ quarter: "2027-Q2", forecast: "COMMIT", q: "bank" } as any, USER)
    const where = vi.mocked(prisma.opportunity.groupBy).mock.calls[0][0].where as any
    expect(where.AND[0].salesAccount).toEqual({ OR: [{ ownerEmployeeId: "emp-1" }, { assignments: { some: { employeeId: "emp-1" } } }] })
    expect(where.AND[0].AND).toContainEqual(closing("2027-04-01", "2027-07-01"))
    expect(JSON.stringify(where)).not.toContain("salesStage")
    expect(JSON.stringify(where)).toContain("bank")
  })
})
