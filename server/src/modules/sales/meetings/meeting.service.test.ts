import { beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("../../../config/prisma", () => ({
  default: {
    $transaction: vi.fn(),
    user: { findUnique: vi.fn() },
    salesAccount: { findFirst: vi.fn() },
    opportunity: { findFirst: vi.fn() },
    employee: { findMany: vi.fn() },
    salesContact: { findMany: vi.fn() },
    salesMeeting: { create: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
    salesMeetingAttendee: { deleteMany: vi.fn() },
    salesTask: { create: vi.fn() },
    auditLog: { create: vi.fn() },
    event: { create: vi.fn() },
  },
}))
vi.mock("../sales.mailer", () => ({ sendMeetingChanged: vi.fn(), sendSalesDailyEmail: vi.fn() }))

import prisma from "../../../config/prisma"
import {
  changeMeetingStatus, createMeeting, listMeetingAttendeeOptions, listMeetings, listMeetingsWaitingForMinutes,
  updateMeeting,
} from "./meeting.service"
import { waitingForMinutesWhere } from "./minutes.waiting"
import { sendMeetingChanged } from "../sales.mailer"

const USER = {
  sub: "user-1", role: "EMPLOYEE", email: "rahim@demo.com",
  mustChangePassword: false, salesRole: "SALES_USER",
} as any

/** An employee with Sales Hub access unless a test says otherwise. */
const hubPerson = (id: string, fullName: string, salesRole: string | null = "SALES_USER") => ({
  id, fullName, employmentStatus: "ACTIVE", lastWorkingDay: null,
  user: { salesRole, isActive: true, email: `${id}@demo.com` },
})

const ours = (employeeId: string, fullName: string) => ({
  id: `att-${employeeId}`, side: "OURS", employeeId, contactId: null, name: null, designation: null,
  employee: { fullName }, contact: null,
})
/** The scheduler, emp-1, and one colleague. */
const TWO = [ours("emp-1", "Rahim"), ours("emp-2", "Karim")]

const meeting = (overrides: Record<string, unknown> = {}) => ({
  id: "meeting-1", salesAccountId: "account-1", opportunityId: null, title: "Firewall walkthrough",
  mode: "CUSTOMER_SITE", scheduledAt: new Date("2026-09-20T04:00:00.000Z"), endsAt: null,
  location: null, notes: null, status: "SCHEDULED", cancelReason: null, outcome: null,
  completedAt: null, createdBy: "user-1",
  createdAt: new Date("2026-09-13T06:00:00.000Z"), updatedAt: new Date("2026-09-13T06:00:00.000Z"),
  salesAccount: { name: "Bengal Group", ownerEmployeeId: "emp-1", assignments: [] },
  opportunity: null,
  attendees: [{
    id: "att-1", side: "OURS", employeeId: "emp-1", contactId: null, name: null, designation: null,
    employee: { fullName: "Rahim" }, contact: null,
  }],
  ...overrides,
})

/** 10:00 in Dhaka is 04:00 UTC. */
const BASE = {
  salesAccountId: "account-1", title: "Firewall walkthrough", scheduledAt: "2026-09-20T10:00:00+06:00",
}

beforeEach(() => {
  vi.clearAllMocks()
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => fn(prisma))
  // The caller is emp-1 and works account-1 unless a test says otherwise.
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: { id: "emp-1" } } as any)
  vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue({ id: "account-1", ownerEmployeeId: "emp-1" } as any)
  vi.mocked(prisma.employee.findMany).mockImplementation((async (args: any) =>
    (args.where?.id?.in ?? []).map((id: string) => hubPerson(id, id === "emp-1" ? "Rahim" : id))) as never)
  // Every contact asked for belongs to the account unless a test says otherwise.
  vi.mocked(prisma.salesContact.findMany).mockImplementation((async (args: any) =>
    (args.where?.id?.in ?? []).map((id: string) => ({ id }))) as never)
  vi.mocked(prisma.salesMeeting.create).mockResolvedValue(meeting() as any)
  vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting() as any)
  vi.mocked(prisma.salesMeeting.update).mockImplementation((async (args: any) =>
    meeting({ ...args.data })) as never)
  vi.mocked(prisma.salesMeeting.findMany).mockResolvedValue([] as any)
})

const createData = () => (vi.mocked(prisma.salesMeeting.create).mock.calls[0][0] as any).data
const updateData = () => (vi.mocked(prisma.salesMeeting.update).mock.calls[0][0] as any).data

describe("scheduling a meeting", () => {
  it("schedules a meeting on an account the caller works, with the scheduler on our side", async () => {
    await createMeeting(BASE as any, USER)

    expect(createData()).toMatchObject({
      salesAccountId: "account-1", title: "Firewall walkthrough", mode: "CUSTOMER_SITE",
      createdBy: "user-1",
    })
    expect(createData().scheduledAt.toISOString()).toBe("2026-09-20T04:00:00.000Z")
    expect(createData().attendees.create).toEqual([
      expect.objectContaining({ side: "OURS", employeeId: "emp-1" }),
    ])
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ entity: "SALES_MEETING", action: "CREATE" }),
    }))
    // Sent against the account, so the account's Timeline shows it with no
    // second timeline system.
    expect(prisma.event.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        type: "sales.meeting.scheduled", entity: "SALES_ACCOUNT", entityId: "account-1",
      }),
    }))
  })

  it("refuses an account the caller can only see", async () => {
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(createMeeting(BASE as any, USER)).rejects.toMatchObject({ statusCode: 404 })
    expect(prisma.salesMeeting.create).not.toHaveBeenCalled()
  })

  it("does not add the scheduler twice when they list themselves", async () => {
    await createMeeting({
      ...BASE,
      attendees: [{ side: "OURS", employeeId: "emp-1" }, { side: "OURS", employeeId: "emp-2" }],
    } as any, USER)

    const ours = createData().attendees.create.filter((a: any) => a.side === "OURS")
    expect(ours.map((a: any) => a.employeeId)).toEqual(["emp-1", "emp-2"])
  })

  it("refuses an our-side attendee without Sales Hub access, and names them", async () => {
    vi.mocked(prisma.employee.findMany).mockImplementation((async (args: any) =>
      (args.where?.id?.in ?? []).map((id: string) =>
        id === "emp-9" ? hubPerson(id, "Karim", null) : hubPerson(id, "Rahim"))) as never)

    await expect(createMeeting({
      ...BASE, attendees: [{ side: "OURS", employeeId: "emp-9" }],
    } as any, USER)).rejects.toThrow(/Karim/)
    expect(prisma.salesMeeting.create).not.toHaveBeenCalled()
  })

  it("takes their side as a saved contact of the account, or a typed name", async () => {
    await createMeeting({
      ...BASE,
      attendees: [
        { side: "THEIRS", contactId: "contact-1" },
        { side: "THEIRS", name: "Mr. Hasan", designation: "IT Head" },
      ],
    } as any, USER)

    expect(prisma.salesContact.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: { in: ["contact-1"] }, salesAccountId: "account-1", OR: [{ deletedAt: null }, { id: { in: [] } }] },
    }))
    expect(createData().attendees.create).toEqual(expect.arrayContaining([
      expect.objectContaining({ side: "THEIRS", contactId: "contact-1" }),
      expect.objectContaining({ side: "THEIRS", name: "Mr. Hasan", designation: "IT Head" }),
    ]))
  })

  it("refuses a contact that belongs to another account", async () => {
    vi.mocked(prisma.salesContact.findMany).mockResolvedValue([] as any)

    await expect(createMeeting({
      ...BASE, attendees: [{ side: "THEIRS", contactId: "contact-9" }],
    } as any, USER)).rejects.toThrow(/contact/i)
  })

  it("refuses a deal that belongs to another account", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue(null)

    await expect(createMeeting({ ...BASE, opportunityId: "opp-9" } as any, USER))
      .rejects.toThrow(/Opportunity/i)
    expect(prisma.opportunity.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "opp-9", salesAccountId: "account-1" },
    }))
  })
})

describe("changing a meeting", () => {
  it("treats a new time as a reschedule: audited, on the Timeline, and the status stays", async () => {
    await updateMeeting("meeting-1", { scheduledAt: "2026-09-21T10:00:00+06:00" } as any, USER)

    expect(updateData().scheduledAt.toISOString()).toBe("2026-09-21T04:00:00.000Z")
    expect(updateData()).not.toHaveProperty("status")
    expect(prisma.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ entity: "SALES_MEETING", action: "UPDATE" }),
    }))
    expect(prisma.event.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: "sales.meeting.rescheduled", entityId: "account-1" }),
    }))
  })

  it("refuses to move a meeting that is no longer scheduled", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ status: "COMPLETED" }) as any)

    await expect(updateMeeting("meeting-1", { scheduledAt: "2026-09-21T10:00:00+06:00" } as any, USER))
      .rejects.toThrow(/scheduled/i)
    expect(prisma.salesMeeting.update).not.toHaveBeenCalled()
  })

  it("lets the notes of a completed meeting be corrected", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ status: "COMPLETED" }) as any)

    await updateMeeting("meeting-1", { notes: "Signed on the day" } as any, USER)

    expect(updateData()).toMatchObject({ notes: "Signed on the day" })
  })

  it("refuses somebody who does not work the account", async () => {
    vi.mocked(prisma.salesAccount.findFirst).mockResolvedValue(null)

    await expect(updateMeeting("meeting-1", { notes: "x" } as any, USER))
      .rejects.toMatchObject({ statusCode: 404 })
  })
})

describe("next steps when a meeting is completed (owner, 2026-11-02)", () => {
  const STEPS = [
    { title: "Send the revised quote", dueOn: "2026-09-25" },
    { title: "Book the site survey", dueOn: "2026-09-28" },
  ]
  const taskData = (n: number) => (vi.mocked(prisma.salesTask.create).mock.calls[n][0] as any).data

  beforeEach(() => {
    vi.mocked(prisma.salesTask.create).mockResolvedValue({
      id: "task-1", title: "x", dueOn: new Date("2026-09-25T00:00:00.000Z"),
    } as any)
  })

  it("makes a task for each next step, linked to the meeting, its account and its Opportunity", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ opportunityId: "opp-1" }) as any)
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue({ id: "opp-1" } as any)

    await changeMeetingStatus("meeting-1", { status: "COMPLETED", nextSteps: STEPS } as any, USER)

    expect(prisma.salesTask.create).toHaveBeenCalledTimes(2)
    expect(taskData(0)).toMatchObject({
      title: "Send the revised quote", meetingId: "meeting-1", salesAccountId: "account-1", opportunityId: "opp-1",
      type: "VISIT_FOLLOW_UP", origin: "SELF", assignedToEmployeeId: "emp-1",
    })
    expect(taskData(0).dueOn.toISOString()).toBe("2026-09-25T00:00:00.000Z")
    expect(taskData(1)).toMatchObject({ title: "Book the site survey", meetingId: "meeting-1" })
  })

  it("gives the next steps to the account owner when an admin with no employee record completes it", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ employee: null } as any)
    const SUPER = { ...USER, role: "SUPER_ADMIN", salesRole: null }

    await changeMeetingStatus("meeting-1", { status: "COMPLETED", nextSteps: STEPS } as any, SUPER)

    expect(prisma.salesTask.create).toHaveBeenCalledTimes(2)
    expect(taskData(0)).toMatchObject({ assignedToEmployeeId: "emp-1", meetingId: "meeting-1" })
  })

  it("makes no task when there are no next steps", async () => {
    await changeMeetingStatus("meeting-1", { status: "COMPLETED", outcome: "Wants a quote" } as any, USER)
    expect(prisma.salesTask.create).not.toHaveBeenCalled()
  })

  it("refuses a date that is not on the calendar and saves nothing at all", async () => {
    await expect(
      changeMeetingStatus("meeting-1", { status: "COMPLETED", nextSteps: [{ title: "Call back", dueOn: "2026-02-30" }] } as any, USER)
    ).rejects.toThrow("2026-02-30 is not a date on the calendar")
    expect(prisma.salesMeeting.update).not.toHaveBeenCalled()
    expect(prisma.salesTask.create).not.toHaveBeenCalled()
  })

  it("ignores next steps when the meeting is cancelled", async () => {
    await changeMeetingStatus("meeting-1", { status: "CANCELLED", reason: "Customer travelling", nextSteps: STEPS } as any, USER)
    expect(prisma.salesTask.create).not.toHaveBeenCalled()
  })
})

describe("ending a meeting", () => {
  it("completes it with an optional outcome, in one transaction with its audit row", async () => {
    await changeMeetingStatus("meeting-1", { status: "COMPLETED", outcome: "Wants a quote" } as any, USER)

    expect(updateData()).toMatchObject({ status: "COMPLETED", outcome: "Wants a quote" })
    expect(updateData().completedAt).toBeInstanceOf(Date)
    expect(prisma.$transaction).toHaveBeenCalled()
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1)
    expect(prisma.event.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: "sales.meeting.completed" }),
    }))
  })

  it("cancels it with a reason", async () => {
    await changeMeetingStatus("meeting-1", { status: "CANCELLED", reason: "Customer travelling" } as any, USER)

    expect(updateData()).toMatchObject({ status: "CANCELLED", cancelReason: "Customer travelling" })
    expect(prisma.event.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ type: "sales.meeting.cancelled" }),
    }))
  })

  it("puts a cancelled meeting back to scheduled and clears the reason", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(
      meeting({ status: "CANCELLED", cancelReason: "Customer travelling" }) as any
    )

    await changeMeetingStatus("meeting-1", { status: "SCHEDULED" } as any, USER)

    expect(updateData()).toMatchObject({ status: "SCHEDULED", cancelReason: null })
  })

  it("never reopens or cancels a completed meeting", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ status: "COMPLETED" }) as any)

    await expect(changeMeetingStatus("meeting-1", { status: "SCHEDULED" } as any, USER))
      .rejects.toThrow(/completed/i)
    await expect(changeMeetingStatus("meeting-1", { status: "CANCELLED", reason: "x" } as any, USER))
      .rejects.toThrow(/completed/i)
    expect(prisma.salesMeeting.update).not.toHaveBeenCalled()
  })

  it("refuses to complete a cancelled meeting until it is put back", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ status: "CANCELLED" }) as any)

    await expect(changeMeetingStatus("meeting-1", { status: "COMPLETED" } as any, USER))
      .rejects.toThrow(/back/i)
  })
})

describe("telling attendees about a change", () => {
  const told = () => vi.mocked(sendMeetingChanged).mock.calls.map(([input]: any[]) => [input.to, input.change])
  const bellFor = (employeeId: string) => vi.mocked(prisma.event.create).mock.calls
    .map(([args]: any[]) => args.data)
    .filter((data) => data.entity === "SALES_MEETING" && data.subjectEmployeeId === employeeId)

  it("emails and notifies the people added, not the person who scheduled it", async () => {
    await createMeeting({ ...BASE, attendees: [{ side: "OURS", employeeId: "emp-2" }] } as any, USER)

    expect(told()).toEqual([["emp-2@demo.com", "added"]])
    expect(bellFor("emp-2")).toEqual([expect.objectContaining({ type: "sales.meeting.scheduled", entityId: "meeting-1" })])
    expect(bellFor("emp-1")).toEqual([])
  })

  it("tells everyone else on our side when the time moves, with the old time", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ attendees: TWO }) as any)

    await updateMeeting("meeting-1", { scheduledAt: "2026-09-21T10:00:00+06:00" } as any, USER)

    expect(told()).toEqual([["emp-2@demo.com", "moved"]])
    expect(vi.mocked(sendMeetingChanged).mock.calls[0][0]).toMatchObject({
      previousAt: new Date("2026-09-20T04:00:00.000Z"),
    })
    expect(bellFor("emp-2")).toEqual([expect.objectContaining({ type: "sales.meeting.rescheduled" })])
  })

  it("tells only the newly added person when the attendee list changes", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ attendees: TWO }) as any)
    vi.mocked(prisma.salesMeeting.update).mockResolvedValue(
      meeting({ attendees: [...TWO, ours("emp-3", "Salma")] }) as any
    )

    await updateMeeting("meeting-1", {
      attendees: [
        { side: "OURS", employeeId: "emp-1" }, { side: "OURS", employeeId: "emp-2" },
        { side: "OURS", employeeId: "emp-3" },
      ],
    } as any, USER)

    expect(told()).toEqual([["emp-3@demo.com", "added"]])
  })

  it("tells our side when it is cancelled, with the reason, and again when it is back on", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ attendees: TWO }) as any)
    await changeMeetingStatus("meeting-1", { status: "CANCELLED", reason: "Customer travelling" } as any, USER)

    expect(told()).toEqual([["emp-2@demo.com", "cancelled"]])
    expect(vi.mocked(sendMeetingChanged).mock.calls[0][0]).toMatchObject({ reason: "Customer travelling" })
    expect(bellFor("emp-2")).toEqual([expect.objectContaining({ type: "sales.meeting.cancelled" })])

    vi.mocked(sendMeetingChanged).mockClear()
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(
      meeting({ attendees: TWO, status: "CANCELLED", cancelReason: "Customer travelling" }) as any
    )
    await changeMeetingStatus("meeting-1", { status: "SCHEDULED" } as any, USER)
    expect(told()).toEqual([["emp-2@demo.com", "back_on"]])
  })

  it("sends nothing when a meeting is completed, or when only its notes change", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ attendees: TWO }) as any)

    await changeMeetingStatus("meeting-1", { status: "COMPLETED" } as any, USER)
    await updateMeeting("meeting-1", { notes: "Bring the rack diagram" } as any, USER)

    expect(sendMeetingChanged).not.toHaveBeenCalled()
  })
})

describe("a linked deal keeps the meeting's story", () => {
  const accountEvent = (type: string) => vi.mocked(prisma.event.create).mock.calls
    .map(([args]: any[]) => args.data)
    .find((data) => data.entity === "SALES_ACCOUNT" && data.type === type)

  it("keys the account's meeting event to the deal it is about", async () => {
    vi.mocked(prisma.opportunity.findFirst).mockResolvedValue({ id: "opp-1" } as any)
    vi.mocked(prisma.salesMeeting.create).mockResolvedValue(meeting({ opportunityId: "opp-1" }) as any)

    await createMeeting({ ...BASE, opportunityId: "opp-1" } as any, USER)

    expect(accountEvent("sales.meeting.scheduled")?.payload).toEqual({ meetingId: "meeting-1", opportunityId: "opp-1" })
  })

  it("does the same when a linked meeting moves, or is cancelled", async () => {
    vi.mocked(prisma.salesMeeting.findFirst).mockResolvedValue(meeting({ opportunityId: "opp-1" }) as any)
    vi.mocked(prisma.salesMeeting.update).mockImplementation((async (args: any) =>
      meeting({ opportunityId: "opp-1", ...args.data })) as never)

    await updateMeeting("meeting-1", { scheduledAt: "2026-09-21T10:00:00+06:00" } as any, USER)
    expect(accountEvent("sales.meeting.rescheduled")?.payload).toEqual({ meetingId: "meeting-1", opportunityId: "opp-1" })

    await changeMeetingStatus("meeting-1", { status: "CANCELLED", reason: "Customer travelling" } as any, USER)
    expect(accountEvent("sales.meeting.cancelled")?.payload).toEqual({ meetingId: "meeting-1", opportunityId: "opp-1" })
  })
})

describe("who can attend on our side", () => {
  const person = (id: string, fullName: string, salesRole: string, extra: Record<string, unknown> = {}) => ({
    id, fullName, designation: "Sales", employmentStatus: "ACTIVE", lastWorkingDay: null,
    user: { salesRole, isActive: true }, ...extra,
  })

  it("offers everyone with Sales Hub access, not only the account's team, and nobody who has left", async () => {
    vi.mocked(prisma.employee.findMany).mockResolvedValue([
      person("emp-2", "Karim", "SALES_USER"),
      person("emp-5", "Nadia", "SALES_ADMIN"),
      person("emp-7", "Salam", "SALES_USER", { employmentStatus: "RESIGNED", lastWorkingDay: new Date("2026-01-31") }),
    ] as any)

    const people = await listMeetingAttendeeOptions()

    expect(people).toEqual([
      { id: "emp-2", fullName: "Karim", designation: "Sales" },
      { id: "emp-5", fullName: "Nadia", designation: "Sales" },
    ])
    const args = vi.mocked(prisma.employee.findMany).mock.calls[0][0] as any
    expect(args.where).toEqual({ user: { salesRole: { not: null }, isActive: true } })
    expect(args.orderBy).toEqual({ fullName: "asc" })
  })
})

describe("listing meetings", () => {
  it("lists in time order, with the filters it was given", async () => {
    await listMeetings({
      salesAccountId: "account-1", from: "2026-09-20T00:00:00+06:00", to: "2026-09-27T00:00:00+06:00",
    } as any, USER)

    const args = vi.mocked(prisma.salesMeeting.findMany).mock.calls[0][0] as any
    expect(args.where.salesAccountId).toBe("account-1")
    expect(args.where.scheduledAt.gte.toISOString()).toBe("2026-09-19T18:00:00.000Z")
    expect(args.where.scheduledAt.lt.toISOString()).toBe("2026-09-26T18:00:00.000Z")
    expect(args.orderBy).toEqual({ scheduledAt: "asc" })
  })

  it("reads mine as the meetings I attend on our side", async () => {
    await listMeetings({ mine: true } as any, USER)

    const args = vi.mocked(prisma.salesMeeting.findMany).mock.calls[0][0] as any
    expect(args.where.attendees).toEqual({ some: { side: "OURS", employeeId: "emp-1" } })
  })

  it("says on each row whether the meeting has minutes, for everyone who can see it", async () => {
    vi.mocked(prisma.salesMeeting.findMany).mockResolvedValue([
      meeting({
        status: "COMPLETED",
        minutes: { id: "minutes-1", status: "SENT", lastSentAt: new Date("2026-09-14T08:00:00.000Z") },
      }),
      meeting({ id: "meeting-2" }),
    ] as any)

    const { items } = await listMeetings({} as any, USER)

    expect(items[0].minutes).toEqual({ id: "minutes-1", status: "SENT", lastSentAt: "2026-09-14T08:00:00.000Z" })
    expect(items[1].minutes).toBeNull()
  })
})

describe("meetings waiting for minutes", () => {
  const NOW = new Date("2026-09-15T04:00:00.000Z")
  const ADMIN = { ...USER, salesRole: "SALES_ADMIN" }

  it("are the caller's own, newest first", async () => {
    await listMeetingsWaitingForMinutes({ mine: true }, USER, NOW)

    const args = vi.mocked(prisma.salesMeeting.findMany).mock.calls[0][0] as any
    expect(args.where).toEqual(waitingForMinutesWhere(["emp-1"], NOW))
    expect(args.orderBy).toEqual({ scheduledAt: "desc" })
  })

  it("are everybody's for a Sales Admin who asks, and still only their own for a Sales User", async () => {
    await listMeetingsWaitingForMinutes({}, ADMIN, NOW)
    await listMeetingsWaitingForMinutes({}, USER, NOW)

    const calls = vi.mocked(prisma.salesMeeting.findMany).mock.calls as any[]
    expect(calls[0][0].where).toEqual(waitingForMinutesWhere(null, NOW))
    expect(calls[1][0].where).toEqual(waitingForMinutesWhere(["emp-1"], NOW))
  })
})

describe("searching the Meetings list (owner, 2026-11-10)", () => {
  it("searches the title, place and account", async () => {
    await listMeetings({ q: "demo" } as any, USER)
    const args = vi.mocked(prisma.salesMeeting.findMany).mock.calls[0][0] as any
    expect(args.where.OR).toEqual([
      { title: { contains: "demo", mode: "insensitive" } },
      { location: { contains: "demo", mode: "insensitive" } },
      { salesAccount: { name: { contains: "demo", mode: "insensitive" } } },
    ])
  })
})
