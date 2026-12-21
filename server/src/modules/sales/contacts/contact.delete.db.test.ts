import { afterAll, beforeEach, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let owner: Person
let accountId: string
let aId: string
let bId: string

beforeEach(async () => {
  await emptyDatabase()
  owner = await person("SUPER_ADMIN")
  await prisma.user.update({ where: { id: owner.userId }, data: { salesRole: "SALES_USER" } })
  accountId = (await prisma.salesAccount.create({ data: { name: "Rising Group", ownerEmployeeId: owner.employeeId } })).id
  aId = (await prisma.salesContact.create({
    data: { salesAccountId: accountId, name: "Rahim", phone: "01700000001", isPrimary: true, status: "VERIFIED" },
  })).id
  bId = (await prisma.salesContact.create({ data: { salesAccountId: accountId, name: "Karim", phone: "01700000002" } })).id
})
afterAll(() => prisma.$disconnect())

it("removes a deleted contact from lists and pickers but keeps the name on history", async () => {
  await prisma.salesCommunication.create({
    data: { salesAccountId: accountId, contactId: aId, channel: "CALL", occurredAt: new Date("2026-12-01T06:00:00Z"), summary: "Talked", employeeId: owner.employeeId },
  })

  expect((await call("delete", `/api/sales/contacts/${aId}`, owner)).status).toBe(204)
  const row = await prisma.salesContact.findUniqueOrThrow({ where: { id: aId } })
  expect(row).toMatchObject({ isPrimary: false, deletedBy: owner.userId })
  expect(row.deletedAt).not.toBeNull()

  const list = await call("get", `/api/sales/accounts/${accountId}/contacts`, owner)
  expect(list.body.map((c: { id: string }) => c.id)).toEqual([bId])
  const all = await call("get", "/api/sales/contacts", owner)
  expect(all.body.rows.map((c: { id: string }) => c.id)).toEqual([bId])
  const unverified = await call("get", "/api/sales/accounts?scope=all&unverified=true", owner)
  expect(JSON.stringify(unverified.body)).toContain("Rising Group")

  const log = await call("post", `/api/sales/accounts/${accountId}/communications`, owner, {
    channel: "CALL", occurredAt: new Date().toISOString(), summary: "Again", contactId: aId,
  })
  expect(log.status).toBe(400)

  const timeline = await call("get", `/api/sales/accounts/${accountId}/timeline`, owner)
  expect(JSON.stringify(timeline.body)).toContain("Rahim")

  expect((await call("delete", `/api/sales/contacts/${aId}`, owner)).status).toBe(404)
  expect((await call("patch", `/api/sales/contacts/${aId}`, owner, { name: "New Name" })).status).toBe(404)
})

it("refuses a deleted contact as a meeting attendee", async () => {
  await call("delete", `/api/sales/contacts/${aId}`, owner)
  const res = await call("post", "/api/sales/meetings", owner, {
    salesAccountId: accountId, title: "Review", scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
    attendees: [{ side: "THEIRS", contactId: aId }],
  })
  expect(res.status).toBe(400)
  expect(res.body.error).toContain("not a contact of this account")
})

it("keeps a deleted contact on an old meeting when its people are edited", async () => {
  const made = await call("post", "/api/sales/meetings", owner, {
    salesAccountId: accountId, title: "Review", scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
    attendees: [{ side: "THEIRS", contactId: aId }],
  })
  expect(made.status).toBe(201)
  await call("delete", `/api/sales/contacts/${aId}`, owner)
  const edited = await call("patch", `/api/sales/meetings/${made.body.id}`, owner, {
    attendees: [{ side: "THEIRS", contactId: aId }, { side: "THEIRS", contactId: bId }],
  })
  expect(edited.status).toBe(200)
  const added = await call("patch", `/api/sales/meetings/${made.body.id}`, owner, {
    attendees: [{ side: "THEIRS", contactId: bId }, { side: "THEIRS", contactId: aId }, { side: "THEIRS", name: "Guest" }],
  })
  expect(added.status).toBe(200)
})
