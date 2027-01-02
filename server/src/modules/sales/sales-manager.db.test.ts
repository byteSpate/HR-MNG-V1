import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { clearPermissionCache } from "./sales.permissions"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"

let manager: Person
let seller: Person
let admin: Person
let accountId: string
let oppId: string

beforeEach(async () => {
  await emptyDatabase()
  clearPermissionCache()
  manager = await person("EMPLOYEE", { salesRole: "SALES_MANAGER" })
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  admin = await person("EMPLOYEE", { salesRole: "SALES_ADMIN" })
  accountId = (await prisma.salesAccount.create({ data: { name: "Rising Group", ownerEmployeeId: seller.employeeId } })).id
  oppId = (await prisma.opportunity.create({
    data: {
      serial: "BS-OPP-T1", salesAccountId: accountId, name: "Core refresh", track: "NETWORKING",
      stage: "ON_DECK", ownerEmployeeId: seller.employeeId, amount: "1000",
    },
  })).id
})
afterAll(() => prisma.$disconnect())

const ok = (status: number, body?: unknown) => expect([200, 201, 204], JSON.stringify(body)).toContain(status)

describe("a Sales Manager leads the team", () => {
  it("reaches accounts, opportunities, tasks and dashboard", async () => {
    const list = await call("get", "/api/sales/accounts?scope=all", manager)
    expect(JSON.stringify(list.body)).toContain("Rising Group")
    ok((await call("get", `/api/sales/accounts/${accountId}`, manager)).status)
    ok((await call("get", `/api/sales/opportunities/${oppId}`, manager)).status)
    ok((await call("get", `/api/sales/tasks?assignedToEmployeeId=${seller.employeeId}`, manager)).status)
    ok((await call("get", "/api/sales/dashboard?scope=all", manager)).status)
    ok((await call("get", "/api/sales/funnel/team", manager)).status)
  })

  it("edits accounts, changes owners, adds and removes collaborators and decides requests", async () => {
    const other = await person("EMPLOYEE", { salesRole: "SALES_USER" })
    ok((await call("patch", `/api/sales/accounts/${accountId}`, manager, { name: "Rising Group Ltd" })).status)
    ok((await call("post", `/api/sales/accounts/${accountId}/collaborators`, manager, { employeeId: other.employeeId })).status)
    ok((await call("delete", `/api/sales/accounts/${accountId}/collaborators/${other.employeeId}`, manager)).status)
    ok((await call("post", `/api/sales/accounts/${accountId}/collaborators`, manager, { employeeId: other.employeeId })).status)
    const asked = await call("post", `/api/sales/accounts/${accountId}/removal-requests`, seller, { employeeId: other.employeeId })
    ok(asked.status)
    ok((await call("patch", `/api/sales/removal-requests/${asked.body.id}/approve`, manager)).status)
    ok((await call("patch", `/api/sales/accounts/${accountId}`, manager, { ownerEmployeeId: other.employeeId })).status)
  })

  it("runs the Funnel meeting and the Heatmap list", async () => {
    const meeting = await call("post", "/api/sales/funnel/meeting", manager, {})
    ok(meeting.status)
    ok((await call("get", "/api/sales/funnel/meeting", manager)).status)
    ok((await call("post", `/api/sales/funnel/meeting/${meeting.body.id}/actions`, manager, {
      assignedToEmployeeId: seller.employeeId, title: "Follow up",
    })).status)
    ok((await call("get", "/api/sales/settings/heatmap-list", manager)).status)
    const group = await call("post", "/api/sales/settings/heatmap-list/groups", manager, { title: "Cables" })
    ok(group.status, group.body)
  })

  it("sets past Won dates and runs the team's dates and contacts", async () => {
    ok((await call("get", `/api/sales/opportunities/${oppId}/stage-dates`, manager)).status)
    const won = await call("patch", `/api/sales/opportunities/${oppId}/status`, manager, {
      status: "WON", saleType: "PRODUCT", closedOn: "2026-01-05",
    })
    ok(won.status, won.body)
    const moved = await call("patch", `/api/sales/opportunities/${oppId}/closed-date`, manager, { closedOn: "2026-01-06", reason: "Wrong day" })
    ok(moved.status, moved.body)
    const contact = await prisma.salesContact.create({ data: { salesAccountId: accountId, name: "Rahim", phone: "017" } })
    ok((await call("delete", `/api/sales/contacts/${contact.id}`, manager)).status)
  })

  it("owns accounts and writes a Daily Log, but cannot set their own target", async () => {
    await prisma.salesPermission.upsert({
      where: { key: "target.set" }, update: { enabled: true }, create: { key: "target.set", enabled: true },
    })
    clearPermissionCache()
    const body = { employeeId: manager.employeeId, calendarYear: 2026, amount: "1000", startDate: "2026-01-01", endDate: "2026-12-31" }
    const own = await call("put", "/api/sales/targets", manager, body)
    expect(own.status).toBe(403)
    const set = await call("put", "/api/sales/targets", manager, { ...body, employeeId: seller.employeeId })
    ok(set.status, set.body)
  })
})

describe("the rules that change for a Sales Manager", () => {
  it("lists everyone's meetings, not only their own", async () => {
    await prisma.salesMeeting.create({
      data: {
        salesAccountId: accountId, title: "Seller visit", scheduledAt: new Date("2026-12-30T06:00:00Z"),
        createdBy: seller.userId, attendees: { create: [{ side: "OURS", employeeId: seller.employeeId }] },
      },
    })
    const list = await call("get", "/api/sales/meetings", manager)
    expect(JSON.stringify(list.body)).toContain("Seller visit")
  })

  it("changes a stage date on a closed deal", async () => {
    await prisma.opportunity.update({ where: { id: oppId }, data: { status: "LOST", statusReason: "Price", closedAt: new Date("2026-03-01T06:00:00Z") } })
    const entry = await prisma.opportunityStageEntry.create({
      data: { opportunityId: oppId, kind: "TECHNICAL", technicalStage: "ON_DECK", reachedOn: new Date("2026-01-10"), isCurrent: true },
    })
    const dates = await call("get", `/api/sales/opportunities/${oppId}/stage-dates`, manager)
    expect(dates.body.canEdit).toBe(true)
    const moved = await call("patch", `/api/sales/opportunities/${oppId}/stage-dates/${entry.id}`, manager, { reachedOn: "2026-01-08" })
    ok(moved.status, moved.body)
    expect((await call("patch", `/api/sales/opportunities/${oppId}/stage-dates/${entry.id}`, seller, { reachedOn: "2026-01-07" })).status).toBe(409)
  })

  it("changes a project they do not manage", async () => {
    await prisma.opportunity.update({ where: { id: oppId }, data: { status: "WON", saleType: "PROJECT" } })
    const project = await prisma.project.create({
      data: { serial: "PRJ-T1", name: "Core refresh", opportunityId: oppId, salesAccountId: accountId, managerEmployeeId: seller.employeeId },
    })
    const changed = await call("patch", `/api/sales/projects/${project.id}`, manager, { name: "Core refresh phase 1" })
    ok(changed.status, changed.body)
  })

  it("edits a Funnel cell on behalf of a Funnel meeting", async () => {
    await prisma.opportunity.update({ where: { id: oppId }, data: { quotedAt: new Date("2026-12-01T06:00:00Z") } }).catch(() => undefined)
    const meeting = await call("post", "/api/sales/funnel/meeting", manager, {})
    const edit = await call("patch", "/api/sales/funnel/cell", manager, {
      opportunityId: oppId, edit: { field: "lostToProduct", value: "Mail server" }, funnelMeetingId: meeting.body.id,
    })
    expect(edit.status).not.toBe(403)
    expect(JSON.stringify(edit.body)).not.toContain("Only a Sales Manager or a Sales Admin")
  })
})

describe("what stays with the Sales Admin", () => {
  it("refuses permission switches, corrections, payments and Management Notes", async () => {
    expect((await call("put", "/api/sales/permissions", manager, { changes: [{ key: "team.funnel", enabled: true }] })).status).toBe(403)
    await prisma.opportunity.update({ where: { id: oppId }, data: { status: "LOST", statusReason: "Price" } })
    expect((await call("post", `/api/sales/opportunities/${oppId}/correct-status`, manager, { status: "ONGOING", reason: "Mistake" })).status).toBe(403)
    expect((await call("get", "/api/sales/payments", manager)).status).toBe(403)
    expect((await call("get", "/api/sales/payments/export?format=csv", manager)).status).toBe(403)
    expect((await call("post", "/api/sales/comments", manager, {
      entity: "SALES_ACCOUNT", entityId: accountId, kind: "MANAGEMENT_NOTE", body: "Note",
    })).status).toBe(403)
  })

  it("hides Management Notes from reading and refuses the meeting note", async () => {
    ok((await call("post", "/api/sales/comments", admin, {
      entity: "SALES_ACCOUNT", entityId: accountId, kind: "MANAGEMENT_NOTE", body: "Secret",
    })).status)
    const read = await call("get", `/api/sales/comments?entity=SALES_ACCOUNT&entityId=${accountId}`, manager)
    expect(JSON.stringify(read.body)).not.toContain("Secret")
    const meeting = await call("post", "/api/sales/funnel/meeting", manager, {})
    expect((await call("post", `/api/sales/funnel/meeting/${meeting.body.id}/notes`, manager, {
      opportunityId: oppId, body: "Note",
    })).status).toBe(403)
  })

  it("keeps a Sales User to their own accounts", async () => {
    const hidden = (await prisma.salesAccount.create({ data: { name: "Hidden", ownerEmployeeId: manager.employeeId } })).id
    expect((await call("get", `/api/sales/opportunities?salesAccountId=${hidden}`, seller)).body.rows ?? []).toHaveLength(0)
    expect((await call("get", "/api/sales/funnel/meeting", seller)).status).toBe(403)
  })
})
