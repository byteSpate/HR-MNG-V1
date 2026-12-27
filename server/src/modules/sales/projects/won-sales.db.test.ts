import { readFileSync } from "node:fs"
import { join } from "node:path"

import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { signAccessToken } from "../../auth/auth.utils"
import { call, emptyDatabase, person, race, type Person } from "../../../test/db.testkit"

let admin: Person
let other: Person
let accountId: string


beforeEach(async () => {
  await emptyDatabase()
  admin = await person("SUPER_ADMIN")
  other = await person("SUPER_ADMIN")
  accountId = (await prisma.salesAccount.create({ data: { name: "Rising Group", ownerEmployeeId: admin.employeeId } })).id
})
afterAll(() => prisma.$disconnect())

let serial = 0
const opportunity = (over: object = {}) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-T${++serial}`, salesAccountId: accountId, name: "Core refresh", track: "NETWORKING",
      stage: "ON_DECK", ownerEmployeeId: admin.employeeId, ...over,
    },
  })

const oldProject = (opportunityId: string, over: object = {}) => prisma.project.create({ data: {
  serial: `PRJ-${++serial}`, name: "Old work", opportunityId, salesAccountId: accountId,
  managerEmployeeId: admin.employeeId, ...over,
} })

it("backfills only won opportunities that have a project", async () => {
  const won = await opportunity({ status: "WON" })
  const old = await opportunity({ status: "WON" })
  const open = await opportunity()
  const lost = await opportunity({ status: "LOST" })
  await oldProject(won.id)
  await oldProject(lost.id, { status: "CANCELLED" })
  const sql = readFileSync(join(__dirname, "../../../../prisma/migrations/20261221061914_won_sales/migration.sql"), "utf8")
  await prisma.$executeRawUnsafe(sql.slice(sql.indexOf('UPDATE "Opportunity"')))
  for (const row of [won, old, open, lost]) {
    expect((await prisma.opportunity.findUniqueOrThrow({ where: { id: row.id } })).saleType).toBe(row === won ? "PROJECT" : null)
  }
})

it("serializes competing product and project wins", async () => {
  const opp = await opportunity()
  const win = (who: Person, saleType: string) => () =>
    call("patch", `/api/sales/opportunities/${opp.id}/status`, who, { status: "WON", saleType })
  const result = await race("Opportunity", [opp.id], win(admin, "PRODUCT"), win(other, "PROJECT"))
  expect(result.overlapped).toBe(2)
  expect([result.first.status, result.second.status]).toEqual([200, 200])
  const row = await prisma.opportunity.findUniqueOrThrow({ where: { id: opp.id }, include: { project: true } })
  expect(row.saleType).toBe(row.project ? "PROJECT" : "PRODUCT")
  expect(result.first.body.saleType).toBe(row.saleType)
  expect(result.second.body.saleType).toBe(row.saleType)
})

it("lists only wins, filters the three types and records delivery without changing the warranty", async () => {
  const product = await opportunity({ status: "WON", saleType: "PRODUCT", closedAt: new Date("2026-12-01T20:00:00Z") })
  const old = await opportunity({ status: "WON" })
  await opportunity()
  const line = await prisma.opportunityLine.create({ data: { opportunityId: product.id, product: "Router" } })
  const path = `/api/sales/lines/${line.id}/delivery`
  const patch = (body: object) => call("patch", path, admin, body)
  expect((await patch({ deliveredOn: "2999-01-01" })).status).toBe(400)
  const tick = await patch({ delivered: true, warrantyEndsOn: "2030-01-01" })
  expect(tick.status).toBe(200)
  expect(tick.body.deliveredOn).toBeTruthy()
  expect(tick.body.deliveredByName).toBeTruthy()
  const list = async (filter: string) => (await call("get", "/api/sales/won-sales?" + filter, admin)).body.rows
  expect(await list("")).toHaveLength(2)
  expect(await list("type=NOT_SORTED")).toMatchObject([{ opportunityId: old.id }])
  expect(await list("type=PROJECT")).toEqual([])
  expect(await list("status=NOT_STARTED")).toEqual([])
  expect(await list("track=SOFTWARE_DEVELOPMENT")).toEqual([])
  for (const q of ["rising", "refresh", product.serial]) {
    expect(await list("type=PRODUCT&q=" + q)).toMatchObject([{
      opportunityId: product.id, wonOn: "2026-12-02", value: null, delivery: { delivered: 1, total: 1 },
    }])
  }
  expect((await patch({ delivered: false })).body).toMatchObject({
    deliveredOn: null, deliveredByName: null, warrantyEndsOn: "2030-01-01",
  })
  expect(await prisma.auditLog.count({ where: { entityId: line.id } })).toBe(2)
  await prisma.opportunity.update({ where: { id: product.id }, data: { saleType: null } })
  expect((await patch({ delivered: true })).status).toBe(409)
})

it("keeps the delivery day and person on conversion and protects the resulting work", async () => {
  const product = await opportunity({ status: "WON", saleType: "PRODUCT" })
  const line = await prisma.opportunityLine.create({ data: { opportunityId: product.id, product: "Switch" } })
  const delivery = `/api/sales/lines/${line.id}/delivery`
  const path = `/api/sales/opportunities/${product.id}`
  expect((await call("patch", delivery, admin, { deliveredOn: "2026-02-29" })).status).toBe(400)
  expect((await call("patch", delivery, admin, { deliveredOn: "2026-02-28" })).status).toBe(200)
  const start = await call("patch", path + "/sale-type", other, { saleType: "PROJECT" })
  expect(start.status).toBe(200)
  const projectId = start.body.project.id
  expect(await prisma.projectLineDone.findMany({ where: { projectId } })).toMatchObject([
    { opportunityLineId: line.id, doneBy: admin.userId, doneAt: new Date("2026-02-28") },
  ])
  expect((await call("post", path + "/correct-status", admin, { status: "ONGOING", reason: "Mistake" })).status).toBe(409)
})

it("goes back to products when the project holds only the copied deliveries", async () => {
  const product = await opportunity({ status: "WON", saleType: "PRODUCT" })
  const line = await prisma.opportunityLine.create({ data: { opportunityId: product.id, product: "Switch" } })
  const path = `/api/sales/opportunities/${product.id}`
  expect((await call("patch", `/api/sales/lines/${line.id}/delivery`, admin, { deliveredOn: "2026-02-28" })).status).toBe(200)
  const projectId = (await call("patch", path + "/sale-type", admin, { saleType: "PROJECT" })).body.project.id

  const back = await call("patch", path + "/sale-type", admin, { saleType: "PRODUCT" })
  expect(back.status).toBe(200)
  expect(back.body).toMatchObject({ saleType: "PRODUCT", project: null })
  expect(await prisma.project.findUnique({ where: { id: projectId } })).toBeNull()
  // The delivery stays on the product page.
  expect(await prisma.opportunityLine.findUniqueOrThrow({ where: { id: line.id } }))
    .toMatchObject({ deliveredOn: new Date("2026-02-28"), deliveredBy: admin.userId })
})

it("keeps the project when a line was ticked inside it", async () => {
  const product = await opportunity({ status: "WON", saleType: "PRODUCT" })
  const delivered = await prisma.opportunityLine.create({ data: { opportunityId: product.id, product: "Switch" } })
  const waiting = await prisma.opportunityLine.create({ data: { opportunityId: product.id, product: "Router" } })
  const path = `/api/sales/opportunities/${product.id}`
  await call("patch", `/api/sales/lines/${delivered.id}/delivery`, admin, { deliveredOn: "2026-02-28" })
  const projectId = (await call("patch", path + "/sale-type", admin, { saleType: "PROJECT" })).body.project.id
  expect((await call("put", `/api/sales/projects/${projectId}/lines/${waiting.id}/done`, admin)).status).toBe(200)

  expect((await call("patch", path + "/sale-type", admin, { saleType: "PRODUCT" })).status).toBe(409)
  expect(await prisma.projectLineDone.count({ where: { projectId } })).toBe(2)
})

it("records the sale type in History when a deal is Won or corrected", async () => {
  const opp = await opportunity()
  const path = `/api/sales/opportunities/${opp.id}`
  expect((await call("patch", path + "/status", admin, { status: "WON", saleType: "PRODUCT" })).status).toBe(200)
  expect((await call("post", path + "/correct-status", admin, { status: "LOST", reason: "Mistake" })).status).toBe(200)
  const rows = await prisma.auditLog.findMany({ where: { entity: "OPPORTUNITY", entityId: opp.id }, orderBy: { changedAt: "asc" } })
  const won = rows.find((r) => (r.after as Record<string, unknown>)?.status === "WON")
  const lost = rows.find((r) => (r.after as Record<string, unknown>)?.status === "LOST")
  expect(won).toMatchObject({ before: expect.objectContaining({ saleType: null }), after: expect.objectContaining({ saleType: "PRODUCT" }) })
  expect(lost).toMatchObject({ before: expect.objectContaining({ saleType: "PRODUCT" }), after: expect.objectContaining({ saleType: null }) })

  // A deal closed Lost has no type before or after, so History gets no empty line.
  const other = await opportunity()
  await call("patch", `/api/sales/opportunities/${other.id}/status`, admin, { status: "LOST", statusReason: "Price" })
  const closed = await prisma.auditLog.findFirstOrThrow({ where: { entity: "OPPORTUNITY", entityId: other.id } })
  expect(closed.after).toMatchObject({ status: "LOST" })
  expect(closed.after).not.toHaveProperty("saleType")
})

it("starts Application work for the owner and only removes a project before work begins", async () => {
  const opp = await opportunity({ track: "SOFTWARE_DEVELOPMENT" })
  const path = `/api/sales/opportunities/${opp.id}`
  const win = async () => {
    const res = await call("patch", path + "/status", other, { status: "WON" })
    expect(res.status).toBe(200)
    return res.body.project.id as string
  }
  const undo = () => call("post", path + "/correct-status", admin, { status: "ONGOING", reason: "Mistake" })
  const id = await win()
  expect(await prisma.project.findUnique({ where: { id } })).toMatchObject({ managerEmployeeId: admin.employeeId })
  expect(await prisma.projectMilestone.count({ where: { projectId: id } })).toBe(5)
  expect((await undo()).body).toMatchObject({ status: "ONGOING", saleType: null, project: null })
  expect(await prisma.project.findUnique({ where: { id } })).toBeNull()
  const second = await win()
  const changes = `/api/sales/projects/${second}/changes`
  const added = await call("post", changes, admin, { title: "Reports", askedOn: "2026-01-01", extraDays: 2 })
  expect(added.status).toBe(201)
  const agreed = await call("patch", `/api/sales/project-changes/${added.body.id}`, admin, { decision: "AGREED" })
  expect(agreed.body).toMatchObject({ decision: "AGREED", extraCost: null, extraDays: 2 })
  expect((await undo()).status).toBe(409)
})

// Before part 2, taking a Won back kept a cancelled project on the deal.
describe("a deal with an old cancelled project", () => {
  it("brings the project back when the deal is Won as a solution", async () => {
    const opp = await opportunity({ track: "SOFTWARE_DEVELOPMENT" })
    const project = await oldProject(opp.id, { status: "CANCELLED", statusReason: "Deal reopened" })
    const res = await call("patch", `/api/sales/opportunities/${opp.id}/status`, admin, { status: "WON" })
    expect(res.status).toBe(200)
    expect(res.body.project.id).toBe(project.id)
    expect(await prisma.project.findUniqueOrThrow({ where: { id: project.id } }))
      .toMatchObject({ status: "NOT_STARTED", statusReason: null })
  })

  it("removes an empty old project when the deal is Won as products", async () => {
    const opp = await opportunity()
    const project = await oldProject(opp.id, { status: "CANCELLED" })
    const res = await call("patch", `/api/sales/opportunities/${opp.id}/status`, admin, { status: "WON", saleType: "PRODUCT" })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ saleType: "PRODUCT", project: null })
    expect(await prisma.project.findUnique({ where: { id: project.id } })).toBeNull()
  })

  it("keeps an old project with work and says what to do", async () => {
    const opp = await opportunity()
    const project = await oldProject(opp.id, { status: "CANCELLED" })
    await prisma.projectChange.create({ data: { projectId: project.id, title: "Extra port", askedOn: new Date("2026-01-01"), createdBy: admin.userId } })
    const res = await call("patch", `/api/sales/opportunities/${opp.id}/status`, admin, { status: "WON", saleType: "PRODUCT" })
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("A solution")
    expect(await prisma.project.findUnique({ where: { id: project.id } })).not.toBeNull()
  })

  it("lets a Sales Admin correct a Lost deal and keeps the old project", async () => {
    const opp = await opportunity({ status: "LOST", statusReason: "Price" })
    const project = await oldProject(opp.id, { status: "CANCELLED" })
    const res = await call("post", `/api/sales/opportunities/${opp.id}/correct-status`, admin, { status: "ONGOING", reason: "Mistake" })
    expect(res.status).toBe(200)
    expect(await prisma.project.findUnique({ where: { id: project.id } })).not.toBeNull()
  })
})

it("shows a Sales User only the wins and products of their own accounts", async () => {
  const seller = await person("EMPLOYEE")
  await prisma.user.update({ where: { id: seller.userId }, data: { salesRole: "SALES_USER" } })
  seller.token = signAccessToken({ sub: seller.userId, role: "EMPLOYEE", email: seller.email, mustChangePassword: false, salesRole: "SALES_USER" })
  const mine = await prisma.salesAccount.create({ data: { name: "Seller Account", ownerEmployeeId: seller.employeeId } })
  const helped = await prisma.salesAccount.create({ data: { name: "Helped Account", ownerEmployeeId: admin.employeeId } })
  await prisma.salesAccountAssignment.create({ data: { salesAccountId: helped.id, employeeId: seller.employeeId } })
  const own = await opportunity({ status: "WON", saleType: "PRODUCT", salesAccountId: mine.id, ownerEmployeeId: seller.employeeId })
  const shared = await opportunity({ status: "WON", saleType: "PRODUCT", salesAccountId: helped.id })
  const other = await opportunity({ status: "WON", saleType: "PRODUCT" })
  const ownLine = await prisma.opportunityLine.create({ data: { opportunityId: shared.id, product: "Firewall" } })
  const otherLine = await prisma.opportunityLine.create({ data: { opportunityId: other.id, product: "Switch" } })

  const list = await call("get", "/api/sales/won-sales", seller)
  expect(list.status).toBe(200)
  expect(list.body.rows.map((row: { opportunityId: string }) => row.opportunityId).sort()).toEqual([own.id, shared.id].sort())

  expect((await call("patch", `/api/sales/lines/${otherLine.id}/delivery`, seller, { delivered: true })).status).toBe(404)
  expect((await call("patch", `/api/sales/lines/${ownLine.id}/delivery`, seller, { delivered: true })).status).toBe(200)
  expect(await prisma.opportunityLine.findUniqueOrThrow({ where: { id: otherLine.id } })).toMatchObject({ deliveredOn: null })
})
