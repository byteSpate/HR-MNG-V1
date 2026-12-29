/** Important announcements: the pop-up, the tab on the bell, and the email. */

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"
import { sendImportantAnnouncements } from "./announcement.email"

let hr: Person
let reader: Person
let manager: Person

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  reader = await person("EMPLOYEE")
  manager = await person("REPORTING_MANAGER")
})
afterAll(() => prisma.$disconnect())

const HOUR = 3_600_000
const later = () => new Date(Date.now() + HOUR).toISOString()

async function publish(over: object = {}) {
  const made = await call("post", "/api/announcements", hr, { title: "Office closed", body: "On Sunday.\n\nStay home.", isImportant: true, ...over })
  expect(made.status).toBe(201)
  return made.body.id as string
}
const edit = async (id: string, body: object) => {
  const saved = await call("patch", `/api/announcements/${id}`, hr, body)
  expect(saved.status).toBe(200)
}
const popups = async (who: Person) => (await call("get", "/api/announcements/popups", who)).body as Array<{ id: string; notificationId: string; title: string }>
const inbox = async (who: Person, tab: string) => (await call("get", `/api/notifications?tab=${tab}`, who)).body.items as Array<{ title: string; href: string }>
const mails = () => prisma.emailDispatch.findMany({ where: { kind: "ANNOUNCEMENT" }, orderBy: { to: "asc" } })
const emailOf = async (...people: Person[]) =>
  (await prisma.user.findMany({ where: { employee: { id: { in: people.map((p) => p.employeeId) } } }, select: { email: true } })).map((u) => u.email).sort()
/** The email is sent after the answer, so wait for it. */
const mailedTo = async (count: number) => {
  await vi.waitFor(async () => expect((await mails()).filter((m) => m.sentAt)).toHaveLength(count), { timeout: 5000 })
  return (await mails()).map((m) => m.to).sort()
}

describe("the pop-up", () => {
  it("shows an important one to everybody but the writer, until they read it", async () => {
    const id = await publish()
    await mailedTo(2)
    expect(await popups(hr)).toEqual([])
    const [popup] = await popups(reader)
    expect(popup).toMatchObject({ id, title: "Office closed", body: "On Sunday.\n\nStay home." })
    expect((await call("patch", `/api/notifications/${popup.notificationId}/read`, reader)).status).toBe(204)
    expect(await popups(reader)).toEqual([])
    expect(await popups(manager)).toHaveLength(1)
  })

  it("leaves out normal, scheduled and deleted ones", async () => {
    await publish({ isImportant: false })
    await publish({ publishedAt: later() })
    const gone = await publish()
    await mailedTo(2)
    expect((await call("delete", `/api/announcements/${gone}`, hr)).status).toBe(204)
    expect(await popups(reader)).toEqual([])
    expect(await inbox(reader, "announcements")).toHaveLength(1)
  })

  it("goes only to the role it is for", async () => {
    await publish({ audience: "ROLE", targetRole: "REPORTING_MANAGER" })
    expect(await mailedTo(1)).toEqual(await emailOf(manager))
    expect(await popups(reader)).toEqual([])
    expect(await popups(manager)).toHaveLength(1)
  })
})

describe("the bell", () => {
  it("keeps announcements in their own tab and counts them", async () => {
    const id = await publish({ isImportant: false })
    expect(await inbox(reader, "announcements")).toMatchObject([{ title: "Office closed", href: `/announcements?open=${id}` }])
    expect(await inbox(reader, "primary")).toEqual([])
    expect(await inbox(reader, "all")).toHaveLength(1)
    expect((await call("get", "/api/notifications/count", reader)).body).toEqual({ unread: 1, announcements: 1 })
  })
})

describe("the email", () => {
  it("goes once to each active reader, and never for a normal one", async () => {
    const left = await person("EMPLOYEE")
    await prisma.user.updateMany({ where: { employee: { id: left.employeeId } }, data: { isActive: false } })
    await publish({ isImportant: false })
    const id = await publish()
    expect(await mailedTo(2)).toEqual(await emailOf(reader, manager))
    await edit(id, { title: "Office closed on Sunday" })
    await Promise.all([sendImportantAnnouncements(), sendImportantAnnouncements()])
    expect(await mails()).toHaveLength(2)
  })

  it("waits until a scheduled one is live, and uses the audience it has then", async () => {
    const id = await publish({ publishedAt: later() })
    expect(await sendImportantAnnouncements()).toBe(0)
    await edit(id, { audience: "ROLE", targetRole: "EMPLOYEE" })
    expect(await sendImportantAnnouncements(new Date(Date.now() + 2 * HOUR))).toBe(1)
    expect((await mails()).map((m) => m.to)).toEqual(await emailOf(reader))
    expect(await prisma.notification.count({ where: { entityId: id } })).toBe(1)
  })

  it("goes out when a live one is made important later", async () => {
    const id = await publish({ isImportant: false })
    // Read as normal news. It must still open once now that it is important.
    expect((await call("post", "/api/notifications/read-all", reader)).status).toBe(200)
    await edit(id, { isImportant: true })
    await mailedTo(2)
    expect(await popups(reader)).toHaveLength(1)
  })
})
