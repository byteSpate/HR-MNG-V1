import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../../test/db.testkit"
import { addDays, formatDateOnly } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"

const day = (offset: number) => formatDateOnly(addDays(officeDateOf(new Date()), offset))

let seller: Person
let stranger: Person
let accountId: string
let contactId: string

beforeEach(async () => {
  await emptyDatabase()
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  stranger = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  accountId = (await prisma.salesAccount.create({ data: { name: "Delta Freight", ownerEmployeeId: seller.employeeId } })).id
  contactId = (await prisma.salesContact.create({ data: { salesAccountId: accountId, name: "Contact One", isChampion: true } })).id
})
afterAll(() => prisma.$disconnect())

const body = (over: object = {}) => ({
  salesAccountId: accountId, name: "Mail servers", track: "NETWORKING",
  need: { text: "Mail goes down every week" }, nextStep: "Visit them", nextStepDueOn: day(1), ...over,
})
const create = (over: object = {}, who = seller) => call("post", "/api/sales/opportunities", who, body(over))
const read = async (id: string) => (await call("get", `/api/sales/opportunities/${id}`, seller)).body
const challenges = async () => (await call("get", `/api/sales/accounts/${accountId}/challenges`, seller)).body

describe("a new Opportunity", () => {
  it("saves the need, answers, people, products and next step together", async () => {
    const made = await create({
      brief: { replaceKind: "REPLACING", mustInstall: true, brandWanted: "Dell" }, contactIds: [contactId],
      items: [{ name: "Rack server", quantity: 2 }, { name: "3 year support" }],
    })
    expect(made.status).toBe(201)
    const deal = await read(made.body.id)
    expect(deal).toMatchObject({
      need: { text: "Mail goes down every week" }, nextStep: "Visit them", nextStepDueOn: day(1),
      brief: { replaceKind: "REPLACING", mustInstall: true, brandWanted: "Dell", userCount: null },
      contacts: [{ id: contactId, name: "Contact One", isChampion: true }],
    })
    expect(deal.lines.map((l: any) => [l.product, l.quantity])).toEqual([["Rack server", 2], ["3 year support", 1]])
    expect(await challenges()).toMatchObject([{ id: deal.need.challengeId, text: "Mail goes down every week", opportunity: { id: made.body.id } }])
    expect(await prisma.salesTask.count()).toBe(1)
  })

  it("saves nothing when one part is refused", async () => {
    for (const over of [
      { contactIds: ["11111111-1111-4111-8111-111111111111"] },
      { brief: { userCount: 25 } },
      { track: "SOFTWARE_DEVELOPMENT", items: [{ name: "Payroll" }, { name: "payroll" }] },
    ]) expect((await create(over)).status).toBe(400)
    expect(await prisma.opportunity.count()).toBe(0)
    expect(await prisma.salesChallenge.count()).toBe(0)
    expect(await prisma.salesTask.count()).toBe(0)
  })

  it("needs a need, a next step and its day", async () => {
    for (const over of [{ need: undefined }, { need: { text: "" } }, { nextStep: undefined }, { nextStepDueOn: undefined }]) {
      expect((await create(over)).status).toBe(400)
    }
  })
})

describe("what the customer needs is one fact", () => {
  const need = (id: string, input: object, who = seller) => call("patch", `/api/sales/opportunities/${id}/need`, who, input)

  it("changes its words on both sides, from either side", async () => {
    const { id } = (await create()).body
    const challengeId = (await read(id)).need.challengeId
    await need(id, { text: "Mail is slow" })
    expect((await challenges())[0]).toMatchObject({ id: challengeId, text: "Mail is slow" })
    await call("patch", `/api/sales/challenges/${challengeId}`, seller, { text: "Mail stops" })
    expect((await read(id)).need).toEqual({ text: "Mail stops", challengeId })
    expect((await need(id, { text: "Anything" }, stranger)).status).toBe(404)
  })

  it("moves to another challenge, and refuses one that another Opportunity has", async () => {
    const first = (await create()).body.id
    const second = (await create({ name: "Backup", need: { text: "No backup" } })).body.id
    const free = (await call("post", `/api/sales/accounts/${accountId}/challenges`, seller, { text: "No spare power" })).body.id
    const taken = (await read(second)).need.challengeId
    const refused = await need(first, { challengeId: taken })
    expect([refused.status, refused.body.error]).toEqual([409, "This challenge is already linked to Backup. Choose another one, or write a new one."])

    await need(first, { challengeId: free })
    expect((await read(first)).need).toEqual({ text: "No spare power", challengeId: free })
    const old = (await challenges()).find((c: any) => c.text === "Mail goes down every week")
    expect(old.opportunity).toBeNull()
  })

  it("keeps the words when the challenge is deleted or taken off", async () => {
    const { id } = (await create()).body
    const { challengeId } = (await read(id)).need
    await call("delete", `/api/sales/challenges/${challengeId}`, seller)
    expect((await read(id)).need).toEqual({ text: "Mail goes down every week", challengeId: null })
  })

  it("changes old words with no challenge on their own, and takes a challenge only when it is empty", async () => {
    const deal = await prisma.opportunity.create({
      data: { serial: "T-9", salesAccountId: accountId, name: "Old one", ownerEmployeeId: seller.employeeId, stage: "ON_DECK", useCase: "Old words" },
    })
    await need(deal.id, { text: "Better words" })
    expect(await prisma.salesChallenge.count()).toBe(0)
    const made = (await call("post", `/api/sales/accounts/${accountId}/challenges`, seller, { text: "No backup", opportunityId: deal.id })).body
    expect(await read(deal.id)).toMatchObject({ need: { text: "Better words", challengeId: null }, alsoFor: [{ id: made.id, text: "No backup" }] })

    await need(deal.id, { clear: true })
    await call("post", `/api/sales/accounts/${accountId}/challenges`, seller, { text: "No spare power", opportunityId: deal.id })
    expect((await read(deal.id)).need.text).toBe("No spare power")
  })
})

describe("editing an Opportunity", () => {
  it("saves every part in one go, and keeps the answers out when the type changes", async () => {
    const { id } = (await create({ brief: { brandWanted: "Dell" } })).body
    const edit = (input: object) => call("patch", `/api/sales/opportunities/${id}`, seller, input)
    expect((await edit({ need: { text: "Mail is slow" }, nextStep: "Call them", nextStepDueOn: day(2), contactIds: [contactId], brief: { mustInstall: false } })).status).toBe(200)
    expect(await read(id)).toMatchObject({
      need: { text: "Mail is slow" }, nextStep: "Call them", contacts: [{ id: contactId }], brief: { brandWanted: "Dell", mustInstall: false },
    })
    expect(await prisma.salesTask.count()).toBe(1)

    await edit({ track: "SOFTWARE_DEVELOPMENT", brief: { platform: "WEB" } })
    expect((await read(id)).brief).toMatchObject({ brandWanted: null, platform: "WEB" })
    const history = JSON.stringify((await call("get", `/api/sales/opportunities/${id}/history`, seller)).body)
    for (const words of ["Needed for", "Who we are talking to", "Where they will use it"]) expect(history).toContain(words)
  })
})
