import request from "supertest"
import ExcelJS from "exceljs"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

/** The file store is outside the app, so only that one part is a stand-in. */
const store = vi.hoisted(() => ({ upload: vi.fn(), destroy: vi.fn() }))
vi.mock("../../media/media.service", async (original) => ({
  ...(await original<object>()),
  uploadBuffer: store.upload,
  destroyAsset: store.destroy,
  signedDocumentUrl: (publicId: string, format: string, type: string) => ({ url: `https://store.test/${type}/${publicId}?${format}`, expiresAt: "2026-12-24T00:05:00.000Z" }),
}))

import app from "../../../app"
import prisma from "../../../config/prisma"
import { SalesRole } from "../../../generated/prisma/client"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"

let owner: Person
let stranger: Person
let admin: Person
let opportunityId: string
let accountId: string
const S = "/api/sales"
const PDF = Buffer.from("%PDF-1.7 hello")
const DOCX = Buffer.from([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])

beforeEach(async () => {
  await emptyDatabase()
  store.upload.mockReset().mockImplementation(async (buffer: Buffer, publicId: string) => ({ publicId, version: 1, bytes: buffer.length, format: "pdf" }))
  store.destroy.mockReset()
  owner = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  stranger = await person("EMPLOYEE", { salesRole: SalesRole.SALES_USER })
  admin = await person("EMPLOYEE", { salesRole: SalesRole.SALES_ADMIN })
  accountId = (await prisma.salesAccount.create({ data: { name: "Rising Group", ownerEmployeeId: owner.employeeId } })).id
  opportunityId = (await prisma.opportunity.create({
    data: { serial: "BS-OPP-F1", salesAccountId: accountId, name: "App", track: "SOFTWARE_DEVELOPMENT", stage: "ON_DECK", ownerEmployeeId: owner.employeeId },
  })).id
})
afterAll(() => prisma.$disconnect())

const send = (who: Person, path: string, file: Buffer, name: string, fields: Record<string, string> = {}) => {
  const req = request(app).post(`${S}${path}`).set("Authorization", `Bearer ${who.token}`)
  for (const [k, v] of Object.entries(fields)) req.field(k, v)
  return req.attach("file", file, name)
}
const upload = (who: Person, file: Buffer, name: string, fields: Record<string, string> = {}) =>
  send(who, `/opportunities/${opportunityId}/documents/file`, file, name, { name: "SRS", ...fields })
const list = async (who = owner) => (await call("get", `${S}/opportunities/${opportunityId}/documents`, who)).body

describe("files on an Opportunity", () => {
  it("keeps every version, and opens only for people on the account", async () => {
    const first = await upload(owner, PDF, "srs one.pdf", { docType: "SRS", sharing: "CLIENT" })
    expect(first.status).toBe(201)
    expect(first.body).toMatchObject({ url: null, version: 1, docType: "SRS", sharing: "CLIENT", file: { name: "srs one.pdf", format: "pdf" } })
    expect(JSON.stringify(first.body)).not.toContain("hr/sales")
    const second = await upload(owner, DOCX, "srs two.docx", { newVersionOf: first.body.id })
    expect(second.body).toMatchObject({ version: 2, familyId: first.body.id, docType: "SRS", sharing: "CLIENT" })
    expect(store.upload.mock.calls[1][2]).toBe("raw")
    expect((await list()).map((d: any) => [d.version, d.familyId])).toEqual([[2, first.body.id], [1, first.body.id]])

    const open = (who: Person | null, id = second.body.id) => call("get", `${S}/documents/${id}/open`, who)
    expect((await open(owner)).body.url).toMatch(/^https:\/\/store\.test\/raw\/.*srs-two\.docx/)
    expect((await open(stranger)).status).toBe(404)
    expect((await open(null)).status).toBe(401)
    expect((await upload(stranger, PDF, "x.pdf")).status).toBe(404)
  })

  it("refuses other kinds of file, and a program with a changed name", async () => {
    expect((await upload(owner, Buffer.from("MZ"), "virus.exe")).status).toBe(400)
    expect((await upload(owner, Buffer.from("MZ program"), "virus.pdf")).status).toBe(400)
    expect(store.upload).not.toHaveBeenCalled()
  })

  it("takes the file back out when its row cannot be saved", async () => {
    expect((await upload(owner, PDF, "a.pdf", { newVersionOf: accountId })).status).toBe(400)
    expect(store.destroy).toHaveBeenCalledTimes(1)
    expect(await prisma.opportunityDocumentLink.count()).toBe(0)
  })

  it("gives the next number after one version is removed, and removes the file too", async () => {
    const one = (await upload(owner, PDF, "a.pdf")).body
    const two = (await upload(owner, PDF, "b.pdf", { newVersionOf: one.id })).body
    expect((await call("delete", `${S}/documents/${one.id}`, owner)).status).toBe(204)
    expect(store.destroy).toHaveBeenCalledTimes(1)
    expect((await upload(owner, PDF, "c.pdf", { newVersionOf: two.id })).body).toMatchObject({ version: 3, familyId: one.id })
  })

  it("changes type and sharing on every version", async () => {
    const one = (await upload(owner, PDF, "a.pdf")).body
    await upload(owner, PDF, "b.pdf", { newVersionOf: one.id })
    expect((await call("patch", `${S}/documents/${one.id}`, owner, { sharing: "CLIENT", docType: "DESIGN" })).status).toBe(200)
    expect((await list()).map((d: any) => [d.sharing, d.docType])).toEqual([["CLIENT", "DESIGN"], ["CLIENT", "DESIGN"]])
  })

  it("still takes a link, and a link can be the next version of a file", async () => {
    const file = (await upload(owner, PDF, "a.pdf")).body
    const link = await call("post", `${S}/opportunities/${opportunityId}/documents`, admin, { name: "SRS", url: "https://docs.test/srs", newVersionOf: file.id })
    expect(link.body).toMatchObject({ version: 2, url: "https://docs.test/srs", file: null })
    expect((await call("get", `${S}/documents/${link.body.id}/open`, owner)).status).toBe(400)
  })
})

it("reads a task file and matches people, milestones and dates, or says what is wrong", async () => {
  const project = await prisma.project.create({
    data: { serial: "BS-PRJ-F1", name: "App", opportunityId, salesAccountId: accountId, managerEmployeeId: owner.employeeId, milestones: { create: { title: "Design" } } },
    include: { milestones: true },
  })
  const name = (await prisma.employee.findUniqueOrThrow({ where: { id: owner.employeeId } })).fullName
  const csv = `Task,Due date,Person,Milestone\nDraw,25/12/2026,${name},design\nTest,31/02/2026,Nobody,Launch\n`
  const res = await send(owner, `/projects/${project.id}/tasks/read-file`, Buffer.from(csv), "tasks.csv")
  expect(res.status).toBe(200)
  expect(res.body.rows[0]).toMatchObject({ title: "Draw", dueOn: "2026-12-25", assigneeEmployeeId: owner.employeeId, milestoneId: project.milestones[0].id, problems: [] })
  expect(res.body.rows[1].problems).toHaveLength(3)
  const book = new ExcelJS.Workbook()
  book.addWorksheet("Tasks").addRows([["Task", "Due date"], ["Draw", new Date("2026-12-25T00:00:00.000Z")]])
  const xlsx = await send(owner, `/projects/${project.id}/tasks/read-file`, Buffer.from(await book.xlsx.writeBuffer()), "tasks.xlsx")
  expect(xlsx.body.rows).toMatchObject([{ title: "Draw", dueOn: "2026-12-25" }])
  expect((await send(owner, `/projects/${project.id}/tasks/read-file`, Buffer.from("Name\nDraw\n"), "tasks.csv")).body.error).toMatch(/heading named "Task"/)
  expect((await send(owner, `/projects/${project.id}/tasks/read-file`, Buffer.from("not a workbook"), "tasks.xlsx")).status).toBe(400)
  expect(await prisma.salesTask.count()).toBe(0)
})
