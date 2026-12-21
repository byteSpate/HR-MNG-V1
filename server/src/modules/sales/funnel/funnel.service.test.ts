import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/env", () => ({ env: { APP_TIMEZONE: "Asia/Dhaka" } }))

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    $queryRaw: vi.fn(),
    // The service now asks the Permission switches. An empty table keeps every
    // switch at its default, which is today's behaviour.
    salesPermission: { findMany: vi.fn().mockResolvedValue([]) },
    employee: { findUnique: vi.fn(), findMany: vi.fn(), findFirst: vi.fn() },
    opportunity: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      groupBy: vi.fn(),
      aggregate: vi.fn(),
      count: vi.fn(),
    },
    salesAccount: { findMany: vi.fn() },
    salesComment: { findMany: vi.fn(), create: vi.fn() },
    auditLog: { findMany: vi.fn(), create: vi.fn() },
    funnelMeeting: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    salesTask: { findMany: vi.fn(), create: vi.fn(), groupBy: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}))

vi.mock("./funnel.quarter", () => ({ readQuarterSummaries: vi.fn() }))

import prisma from "../../../config/prisma"
import { funnelMembership } from "./funnel.members"
import { readQuarterSummaries } from "./funnel.quarter"
import { funnelQuerySchema } from "./funnel.validators"
import { closeChangesFrom, FUNNEL_NOT_YOURS, getFunnel, listFunnelTeam } from "./funnel.service"

const mocked = (fn: unknown) => fn as ReturnType<typeof vi.fn>

const day = (value: string) => new Date(`${value}T00:00:00.000Z`)

const USER = {
  sub: "user-1",
  role: "EMPLOYEE",
  email: "rahim@example.com",
  mustChangePassword: false,
  salesRole: "SALES_USER",
} as never

const ADMIN = {
  sub: "user-2",
  role: "EMPLOYEE",
  email: "admin@example.com",
  mustChangePassword: false,
  salesRole: "SALES_ADMIN",
} as never

const QUERY = {
  sort: "offeredOn" as const,
  direction: "desc" as const,
  limit: 200,
  hideClosed: false,
  changedLastWeek: false,
}

const DEAL = {
  id: "opp-1",
  serial: "BS-OPP-00001",
  salesAccountId: "acc-1",
  salesAccount: { name: "Example Bank" },
  name: "Campus core refresh",
  useCase: null,
  offeredOn: day("2026-09-05"),
  amount: "100.00",
  status: "ONGOING",
  stage: "BID_SUBMISSION",
  expectedCloseDate: day("2026-10-15"),
  lostToPartner: null,
  lostToAmount: null,
  lostToProduct: null,
  nextStep: null,
  lines: [],
  owner: { fullName: "Rahim Uddin" },
  quotes: [],
}

const STRIP = (label: string) => ({
  quarterLabel: label, target: null, won: "0.00", gap: null, openQuoted: null,
  coverage: null, targetMet: false, quoteMissingCount: 0,
})

const dealArgs = () => mocked(prisma.opportunity.findMany).mock.calls[0][0]

beforeEach(() => {
  vi.clearAllMocks()
  // employeeIdFor reads the user's employee record.
  mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } })
  mocked(prisma.employee.findUnique).mockResolvedValue({ id: "emp-1", fullName: "Rahim Uddin" })
  mocked(prisma.opportunity.findMany).mockResolvedValue([DEAL])
  mocked(prisma.salesComment.findMany).mockResolvedValue([])
  mocked(prisma.$queryRaw).mockResolvedValue([])
  mocked(prisma.opportunity.groupBy).mockReset().mockResolvedValue([])
  mocked(readQuarterSummaries).mockImplementation(async (people: { id: string }[], year: number, quarter: number) =>
    new Map(people.map((p) => [p.id, STRIP(`Q${quarter} ${year}`)])))
})

describe("the quarter strip and filter (owner, 2026-10-13)", () => {
  it("shows this quarter by default, measured for the person whose funnel it is", async () => {
    const grid = await getFunnel(QUERY as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    expect(grid.summary.quarterLabel).toBe("Q4 2026")
    expect(mocked(readQuarterSummaries).mock.calls[0].slice(0, 3)).toEqual([[{ id: "emp-1", fullName: "Rahim Uddin" }], 2026, 4])
  })

  it("shows the quarter asked for, and only its rows, with no second tick (owner, 2026-12-20)", async () => {
    const grid = await getFunnel({ ...QUERY, quarter: "2027-Q2" } as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    expect(grid.summary.quarterLabel).toBe("Q2 2027")
    expect(dealArgs().where.AND).toContainEqual({ expectedCloseDate: { gte: day("2027-04-01"), lt: day("2027-07-01") } })
  })

  it("shows every row when no quarter is asked for", async () => {
    await getFunnel(QUERY as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    expect(JSON.stringify(dealArgs().where)).not.toContain("expectedCloseDate")
  })

  it("shows the rows with no closing date, and measures this quarter", async () => {
    const grid = await getFunnel({ ...QUERY, quarter: "NONE" } as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    expect(dealArgs().where.AND).toContainEqual({ expectedCloseDate: null })
    expect(grid.summary.quarterLabel).toBe("Q4 2026")
  })

  it("ignores the old tick from a browser tab opened before this change", () => {
    expect(funnelQuerySchema.parse({ inQuarter: "true", quarter: "2027-Q1" })).not.toHaveProperty("inQuarter")
  })

  it("reads each row's quotes and owner", async () => {
    await getFunnel(QUERY as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    expect(dealArgs().select).toMatchObject({ owner: { select: { fullName: true } }, quotes: expect.any(Object) })
  })
})

describe("getFunnel: who may see whose", () => {
  it("gives a Sales User their own funnel without being asked for an id", async () => {
    const grid = await getFunnel(QUERY as never, USER)
    expect(grid.employeeId).toBe("emp-1")
    expect(dealArgs().where.AND).toContainEqual(funnelMembership("emp-1"))
  })

  it("refuses a Sales User asking for somebody else's funnel", async () => {
    await expect(getFunnel({ ...QUERY, employeeId: "emp-2" } as never, USER)).rejects.toMatchObject({
      statusCode: 403,
      message: FUNNEL_NOT_YOURS,
    })
  })

  it("lets a Sales Admin open anyone's", async () => {
    mocked(prisma.employee.findUnique).mockResolvedValue({ id: "emp-2", fullName: "Karim Ahmed" })
    const grid = await getFunnel({ ...QUERY, employeeId: "emp-2" } as never, ADMIN)
    expect(grid.employeeId).toBe("emp-2")
  })
})

describe("getFunnel: a shared Funnel (owner, 2026-12-20)", () => {
  it("holds every quoted Opportunity on the accounts the person owns or works on", async () => {
    await getFunnel(QUERY as never, USER)
    expect(dealArgs().where).not.toHaveProperty("ownerEmployeeId")
    expect(dealArgs().where.AND).toEqual([funnelMembership("emp-1")])
  })

  it("narrows to the ones the person owns when asked", async () => {
    await getFunnel({ ...QUERY, owned: true } as never, USER)
    expect(dealArgs().where.AND).toEqual([{ ownerEmployeeId: "emp-1" }])
  })
})

describe("getFunnel: the forecast (owner, 2026-12-20)", () => {
  it("filters rows to one group, and that means ongoing ones even beside a Won filter", async () => {
    await getFunnel({ ...QUERY, forecast: "COMMIT", status: "WON" } as never, USER)
    const where = dealArgs().where
    expect(where.status).toBe("ONGOING")
    expect(where.AND).toContainEqual(expect.objectContaining({ salesStage: { in: expect.arrayContaining(["DECISION_TO_FUND"]) } }))
  })

  it("adds up every group over the view without the forecast filter, not over the rows", async () => {
    mocked(prisma.opportunity.groupBy).mockResolvedValue([{ salesStage: "AWARENESS", _count: { _all: 900, amount: 900 }, _sum: { amount: "5000.00" } }])
    const grid = await getFunnel({ ...QUERY, limit: 1, forecast: "COMMIT", track: "NETWORKING" } as never, USER)
    expect(grid.forecastTotals.PIPELINE).toEqual({ count: 900, value: "5000.00", unpricedCount: 0 })
    const where = mocked(prisma.opportunity.groupBy).mock.calls[0][0].where
    expect(JSON.stringify(where)).not.toContain("salesStage")
    expect(JSON.stringify(where)).toContain("NETWORKING")
  })

  it("says each row's group", async () => {
    mocked(prisma.opportunity.findMany).mockResolvedValue([{ ...DEAL, salesStage: "SOLUTION_FRONT_RUNNER" }])
    expect((await getFunnel(QUERY as never, USER)).rows[0].forecast).toBe("BEST_CASE")
  })
})

describe("getFunnel: membership and filters", () => {
  it("only ever asks for deals that have been quoted", async () => {
    // Funnel membership is offeredOn being set, and it never comes off
    // (§27.2). A deal still in Requirement received must not appear.
    await getFunnel(QUERY as never, USER)
    expect(dealArgs().where.offeredOn).toEqual({ not: null })
  })

  it("keeps Lost and Cancelled deals unless asked to hide them", async () => {
    await getFunnel(QUERY as never, USER)
    expect(dealArgs().where.status).toBeUndefined()
  })

  it("filters the funnel by track", async () => {
    await getFunnel({ ...QUERY, track: "SOFTWARE_DEVELOPMENT" } as never, USER)
    expect(dealArgs().where.track).toBe("SOFTWARE_DEVELOPMENT")
  })

  it("leaves the track out when no track was asked for", async () => {
    await getFunnel(QUERY as never, USER)
    expect(dealArgs().where).not.toHaveProperty("track")
  })

  it("hides closed deals when asked, and that beats a status filter", async () => {
    // Asking for LOST and also to hide closed deals is a contradiction. The
    // narrower answer is the safer one.
    await getFunnel({ ...QUERY, status: "LOST", hideClosed: true } as never, USER)
    expect(dealArgs().where.status).toEqual({ notIn: ["LOST", "CANCELLED"] })
  })

  it("filters on recent activity as an instant, not a date", async () => {
    const now = new Date("2026-09-19T09:00:00.000Z")
    await getFunnel({ ...QUERY, changedLastWeek: true } as never, USER, now)
    expect(dealArgs().where.lastActivityAt.gte.toISOString()).toBe("2026-09-12T09:00:00.000Z")
  })

  it("always bounds the read", async () => {
    // The funnel is a list that only grows. An unbounded read here would be
    // the same defect the performance audit found in 191 other places.
    await getFunnel(QUERY as never, USER)
    // One past the limit, so a longer view is noticed rather than guessed at.
    expect(dealArgs().take).toBe(201)
  })
})

describe("getFunnel: sorting happens in the database", () => {
  it("sorts by offer date, newest first, with a stable second key", async () => {
    await getFunnel(QUERY as never, USER)
    expect(dealArgs().orderBy).toEqual([{ offeredOn: "desc" }, { serial: "asc" }])
  })

  it("puts unpriced and undated deals last whichever way the sort runs", async () => {
    await getFunnel({ ...QUERY, sort: "amount", direction: "asc" } as never, USER)
    expect(dealArgs().orderBy[0]).toEqual({ amount: { sort: "asc", nulls: "last" } })

    vi.clearAllMocks()
    mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } })
    mocked(prisma.employee.findUnique).mockResolvedValue({ id: "emp-1", fullName: "Rahim Uddin" })
    mocked(prisma.opportunity.findMany).mockResolvedValue([DEAL])
    mocked(prisma.salesComment.findMany).mockResolvedValue([])
    mocked(prisma.$queryRaw).mockResolvedValue([])
    await getFunnel({ ...QUERY, sort: "expectedCloseDate", direction: "desc" } as never, USER)
    expect(dealArgs().orderBy[0]).toEqual({ expectedCloseDate: { sort: "desc", nulls: "last" } })
  })

  it("hands back rows in the order the database returned them", async () => {
    // The composer used to re-sort by offer date, so asking for amount order —
    // or oldest first — came back newest first. The mock stands in for the
    // database having honoured the sort.
    const low = { ...DEAL, id: "low", amount: "10.00", offeredOn: day("2026-08-01") }
    const high = { ...DEAL, id: "high", amount: "90.00", offeredOn: day("2026-09-05") }
    const mid = { ...DEAL, id: "mid", amount: "50.00", offeredOn: day("2026-07-01") }
    mocked(prisma.opportunity.findMany).mockResolvedValue([low, high, mid])

    const grid = await getFunnel({ ...QUERY, sort: "amount", direction: "asc" } as never, USER)
    expect(grid.rows.map((r) => r.opportunityId)).toEqual(["low", "high", "mid"])
    expect(grid.rows.map((r) => r.serialNo)).toEqual([1, 2, 3])
  })

  it("sorts by the account's name through the relation", async () => {
    await getFunnel({ ...QUERY, sort: "account", direction: "asc" } as never, USER)
    expect(dealArgs().orderBy[0]).toEqual({ salesAccount: { name: "asc" } })
  })
})

describe("getFunnel: management notes", () => {
  it("does not let a Sales User's read pull back a management note", async () => {
    // A `where`, not a filter over fetched rows: a caller who may not read one
    // must not cause it to be read.
    await getFunnel(QUERY as never, USER)
    const where = mocked(prisma.salesComment.findMany).mock.calls[0][0].where
    expect(where.kind).toEqual({ not: "MANAGEMENT_NOTE" })
  })

  it("places no such restriction on an admin", async () => {
    await getFunnel(QUERY as never, ADMIN)
    const where = mocked(prisma.salesComment.findMany).mock.calls[0][0].where
    expect(where.kind).toBeUndefined()
  })
})

describe("getFunnel: an empty funnel reads nothing extra", () => {
  it("skips the comment and audit queries when there are no deals", async () => {
    mocked(prisma.opportunity.findMany).mockResolvedValue([])
    const grid = await getFunnel(QUERY as never, USER)

    expect(grid.rows).toEqual([])
    // No priced deal, so no figure — not "0.00".
    expect(grid.totals.quoted).toBeNull()
    expect(prisma.salesComment.findMany).not.toHaveBeenCalled()
    expect(prisma.$queryRaw).not.toHaveBeenCalled()
  })
})

describe("getFunnel: a view longer than the page", () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => ({ ...DEAL, id: `opp-${i}` }))

  it("is not truncated, and adds nothing up in the database, when it fits", async () => {
    mocked(prisma.opportunity.findMany).mockResolvedValue(many(3))
    const grid = await getFunnel({ ...QUERY, limit: 3 } as never, USER)
    expect(grid.truncated).toBe(false)
    expect(grid.rows).toHaveLength(3)
    expect(prisma.opportunity.aggregate).not.toHaveBeenCalled()
  })

  it("says so, and totals the whole view rather than the rows it shows", async () => {
    // limit 3 asks for 4; four coming back means there is more.
    mocked(prisma.opportunity.findMany).mockResolvedValue(many(4))
    mocked(prisma.opportunity.aggregate)
      .mockResolvedValueOnce({ _count: { _all: 250 }, _sum: { amount: "25000.00" } })
      .mockResolvedValueOnce({ _count: { _all: 200 }, _sum: { amount: "20000.00" } })
    mocked(prisma.opportunity.count).mockResolvedValue(7)

    const grid = await getFunnel({ ...QUERY, limit: 3 } as never, USER)

    expect(grid.truncated).toBe(true)
    expect(grid.rows).toHaveLength(3)
    expect(grid.totals).toEqual({
      quoted: "25000.00",
      quotedCount: 250,
      stillOpen: "20000.00",
      stillOpenCount: 200,
      unpricedCount: 7,
    })
  })

  it("adds up over the same filters the rows were read with", async () => {
    mocked(prisma.opportunity.findMany).mockResolvedValue(many(4))
    mocked(prisma.opportunity.aggregate).mockResolvedValue({ _count: { _all: 4 }, _sum: { amount: null } })
    mocked(prisma.opportunity.count).mockResolvedValue(0)

    const grid = await getFunnel({ ...QUERY, limit: 3, status: "ONGOING" } as never, USER)

    const where = mocked(prisma.opportunity.aggregate).mock.calls[0][0].where
    expect(where.AND).toContainEqual(funnelMembership("emp-1"))
    expect(where.status).toBe("ONGOING")
    // Nothing priced, so no figure rather than a zero.
    expect(grid.totals.quoted).toBeNull()
  })
})

describe("getFunnel: the slipped closing date", () => {
  it("asks the database for closing-date moves only, one per deal", async () => {
    // Filtering after a limit meant five unrelated edits hid a deal's slip.
    await getFunnel(QUERY as never, USER)

    const query = mocked(prisma.$queryRaw).mock.calls[0][0]
    const text = query.strings.join(" ")
    expect(text).toContain("jsonb_exists")
    expect(text).toContain("expectedCloseDate")
    expect(text).toContain("PARTITION BY")
    expect(query.values).toContain(1)
    expect(query.values).toContain("opp-1")
  })
})

describe("closeChangesFrom", () => {
  it("keeps only the audit rows that touched the closing date", () => {
    const changes = closeChangesFrom([
      {
        entityId: "opp-1",
        before: { amount: "1.00" },
        after: { amount: "2.00" },
        changedAt: new Date("2026-09-01T10:00:00.000Z"),
      },
      {
        entityId: "opp-1",
        before: { expectedCloseDate: "2026-09-30T00:00:00.000Z" },
        after: { expectedCloseDate: "2026-10-15T00:00:00.000Z" },
        changedAt: new Date("2026-09-10T10:00:00.000Z"),
      },
    ])
    expect(changes).toHaveLength(1)
    expect(changes[0].from?.toISOString()).toBe("2026-09-30T00:00:00.000Z")
    expect(changes[0].to?.toISOString()).toBe("2026-10-15T00:00:00.000Z")
  })

  it("survives an audit row whose value is not a date string", () => {
    // The audit log is written by many modules over years. A reader that
    // throws on one odd row takes the whole grid down with it.
    const changes = closeChangesFrom([
      {
        entityId: "opp-1",
        before: { expectedCloseDate: null },
        after: { expectedCloseDate: "not a date" },
        changedAt: new Date("2026-09-10T10:00:00.000Z"),
      },
    ])
    expect(changes).toHaveLength(1)
    expect(changes[0].from).toBeNull()
    expect(changes[0].to).toBeNull()
  })
})

describe("listFunnelTeam", () => {
  beforeEach(() => {
    mocked(prisma.employee.findMany).mockResolvedValue([
      { id: "emp-1", fullName: "Rahim Uddin" },
      { id: "emp-2", fullName: "Karim Ahmed" },
    ])
    mocked(prisma.opportunity.groupBy)
      .mockResolvedValueOnce([
        { salesAccountId: "acc-1", ownerEmployeeId: "emp-1", _count: { _all: 2 }, _sum: { amount: "200.00" } },
        { salesAccountId: "acc-2", ownerEmployeeId: "emp-1", _count: { _all: 1 }, _sum: { amount: "100.00" } },
      ])
      .mockResolvedValueOnce([{ salesAccountId: "acc-1", ownerEmployeeId: "emp-1", _count: { _all: 2 }, _sum: { amount: "200.00" } }])
    mocked(prisma.salesAccount.findMany).mockResolvedValue([
      { id: "acc-1", ownerEmployeeId: "emp-1", assignments: [] },
      { id: "acc-2", ownerEmployeeId: "emp-1", assignments: [] },
    ])
    mocked(prisma.salesTask.groupBy).mockResolvedValueOnce([{ assignedToEmployeeId: "emp-2", _count: { _all: 1 } }])
    mocked(prisma.funnelMeeting.findUnique).mockResolvedValue({
      reviews: [{ employeeId: "emp-1" }],
    })
  })

  it("shows each person's open take-outs, zero when none", async () => {
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(result.rows.map((r) => r.openTakeOuts)).toEqual([0, 1])
  })

  it("no longer carries Before Quotation and logged counts (owner, 2026-12-20)", async () => {
    const [row] = (await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))).rows
    expect(row).not.toHaveProperty("beforeQuoteCount")
    expect(row).not.toHaveProperty("loggedCount")
  })

  it("shows a shared Opportunity on each person's row (owner, 2026-12-20)", async () => {
    mocked(prisma.salesAccount.findMany).mockResolvedValue([
      { id: "acc-1", ownerEmployeeId: "emp-1", assignments: [{ employeeId: "emp-2" }] },
      { id: "acc-2", ownerEmployeeId: "emp-1", assignments: [] },
    ])
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(result.rows[0]).toMatchObject({ dealCount: 3, quoted: "300.00" })
    expect(result.rows[1]).toMatchObject({ dealCount: 2, quoted: "200.00", stillOpen: "200.00" })
  })

  it("is refused to a Sales User", async () => {
    await expect(listFunnelTeam(USER)).rejects.toMatchObject({ statusCode: 403 })
  })

  it("lists everyone in the hub, including people with no quoted deals", async () => {
    // A person with an empty funnel is the one the admin most needs to see.
    // Dropping them would hide exactly the problem the meeting exists for.
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(result.rows.map((r) => r.employeeName)).toEqual(["Rahim Uddin", "Karim Ahmed"])
    expect(result.rows[1].dealCount).toBe(0)
    // Nothing quoted is not the same fact as "quoted nothing".
    expect(result.rows[1].quoted).toBeNull()
    expect(result.rows[1].stillOpen).toBeNull()
  })

  it("carries both totals and the reviewed tick", async () => {
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(result.rows[0]).toMatchObject({
      dealCount: 3,
      quoted: "300.00",
      stillOpen: "200.00",
      reviewed: true,
    })
    expect(result.rows[1].reviewed).toBe(false)
  })

  it("names the week being reviewed, not the week we are in", async () => {
    // Saturday 19 Sep reviews the week whose Sunday is 13 Sep.
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(result.weekStart).toBe("2026-09-13")
  })

  it("reads the office's Saturday, not the UTC date, when picking the week", async () => {
    // 03:00 in Dhaka on Saturday 12 Sep is still Friday 11 Sep in UTC. Read
    // off the UTC date it reviewed the week before the one just finished.
    const result = await listFunnelTeam(ADMIN, new Date("2026-09-11T21:00:00.000Z"))
    expect(result.weekStart).toBe("2026-09-06")
  })

  it("adds each person's quarter figures", async () => {
    const result = await listFunnelTeam(ADMIN, new Date("2026-10-13T06:00:00.000Z"), "2026-Q4")
    expect(result.quarterLabel).toBe("Q4 2026")
    expect(result.rows[0].summary.quarterLabel).toBe("Q4 2026")
    expect(mocked(readQuarterSummaries).mock.calls[0][0]).toHaveLength(2)
  })

  it("aggregates in the database rather than fetching every deal", async () => {
    await listFunnelTeam(ADMIN, new Date("2026-09-19T09:00:00.000Z"))
    expect(prisma.opportunity.groupBy).toHaveBeenCalledTimes(2)
    expect(prisma.salesAccount.findMany).toHaveBeenCalledTimes(1)
    expect(prisma.opportunity.findMany).not.toHaveBeenCalled()
  })
})

describe("searching the funnel (owner, 2026-11-10)", () => {
  it("searches the number, name and account, inside the person's own funnel", async () => {
    await getFunnel({ ...QUERY, q: "bank" } as never, USER, new Date("2026-10-13T06:00:00.000Z"))
    const where = dealArgs()!.where as any
    // Beside the membership, so neither list can replace the other.
    expect(where.AND[0]).toEqual(funnelMembership("emp-1"))
    expect(where.AND[1].OR).toEqual([
      { serial: { contains: "bank", mode: "insensitive" } },
      { name: { contains: "bank", mode: "insensitive" } },
      { salesAccount: { name: { contains: "bank", mode: "insensitive" } } },
    ])
    expect(where.offeredOn).toEqual({ not: null })
  })
})
