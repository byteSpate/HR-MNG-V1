import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, race, type Person } from "../../test/db.testkit"

let hr: Person
let admin: Person
let manager: Person
let seller: Person
let accountId: string
let cardId: string
let line: Record<string, string>
let serial = 0

const LINES = [
  { title: "Wins", kind: "COUNT", unit: "wins", target: "4", marks: "40", metricKey: "OPPORTUNITIES_WON" },
  { title: "Visits", kind: "COUNT", unit: "visits", target: "10", marks: "60" },
]

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  admin = await person("SUPER_ADMIN")
  manager = await person("REPORTING_MANAGER")
  seller = await person("EMPLOYEE", { salesRole: "SALES_USER" })
  await prisma.employee.update({ where: { id: seller.employeeId }, data: { reportingManagerId: manager.employeeId } })
  accountId = (await prisma.salesAccount.create({ data: { name: "Example Ltd", ownerEmployeeId: seller.employeeId } })).id
  cardId = await startedCard(seller, "Two months", "2026-09-01", "2026-10-31")
  const lines = await prisma.kpiLine.findMany({ where: { scorecardId: cardId } })
  line = Object.fromEntries(lines.map((l) => [l.title, l.id]))
})
afterAll(() => prisma.$disconnect())

async function startedCard(who: Person, name: string, from: string, to: string, by = hr): Promise<string> {
  const periodId = (await call("post", "/api/kpi/periods", by, { name, from, to })).body.id
  const id = (await call("post", "/api/kpi/scorecards", by, { periodId, employeeId: who.employeeId })).body.id
  await call("put", `/api/kpi/scorecards/${id}/lines`, by, { revision: 1, lines: LINES })
  expect((await call("post", `/api/kpi/scorecards/${id}/start`, by, { revision: 2 })).status).toBe(200)
  return id
}

const win = (day: string) =>
  prisma.opportunity.create({
    data: {
      serial: `BS-OPP-R${++serial}`, salesAccountId: accountId, name: `Deal ${serial}`, track: "NETWORKING", stage: "ON_DECK",
      ownerEmployeeId: seller.employeeId, wonByEmployeeId: seller.employeeId, status: "WON", closedAt: new Date(`${day}T06:00:00Z`),
    },
  })
const addVisits = async (doneOn: string, quantity: string, accept = true) => {
  const res = await call("post", `/api/kpi/scorecards/${cardId}/entries`, seller, { lineId: line.Visits, doneOn, quantity, proofUrl: "https://example.test/p" })
  expect(res.status).toBe(201)
  if (accept) expect((await decide(res.body.id, "ACCEPTED")).status).toBe(200)
  return res.body.id as string
}
const decide = (id: string, to: string, over: object = {}) => call("post", `/api/kpi/entries/${id}/decision`, hr, { from: "WAITING", to, ...over })
const reviews = async (who = hr) => (await call("get", `/api/kpi/scorecards/${cardId}/reviews`, who)).body
const result = async (who = hr) => (await call("get", `/api/kpi/scorecards/${cardId}/result`, who)).body

/** Checks a month with the score that the page shows now. */
async function check(month: string, over: object = {}, who = hr) {
  const seen = (await reviews()).months.find((m: any) => m.month === month)?.score.earned
  return call("post", `/api/kpi/scorecards/${cardId}/reviews`, who, { month, seenScore: seen, ...over })
}
async function finalize(over: object = {}, who = hr) {
  const seen = (await reviews()).final.score.earned
  return call("post", `/api/kpi/scorecards/${cardId}/final`, who, { seenScore: seen, noResultLineIds: [], ...over })
}
const reopen = (who: Person, body: object = { reason: "A win was wrong" }) => call("post", `/api/kpi/scorecards/${cardId}/reopen`, who, body)

/** Sept: 1 win and 4 visits (10 + 24). Oct: 2 more wins and 5 more visits (20 + 30). */
async function twoMonths() {
  await win("2026-09-10")
  await win("2026-10-10")
  await win("2026-10-11")
  await addVisits("2026-09-05", "4")
  await addVisits("2026-10-05", "5")
}
async function finished() {
  await twoMonths()
  for (const month of ["2026-09", "2026-10"]) expect((await check(month)).status).toBe(201)
  const res = await finalize({ comment: "Good work" })
  expect({ status: res.status, error: res.body.error }).toEqual({ status: 201, error: undefined })
  return res.body
}

describe("checking a month", () => {
  it("saves the score as it was at the end of that month", async () => {
    await twoMonths()
    const res = await check("2026-09", { comment: "Good start" })
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ kind: "MONTHLY", month: "2026-09", version: 1, score: "34.00", measuredMarks: "100.00", rating: null, comment: "Good start" })
    expect((await check("2026-10")).body).toMatchObject({ score: "84.00" })
  })

  it("counts a win in the last minute of the month, and not one at midnight after it", async () => {
    const a = await win("2026-09-30")
    const b = await win("2026-10-01")
    await prisma.opportunity.update({ where: { id: a.id }, data: { closedAt: new Date("2026-09-30T17:59:59Z") } })
    await prisma.opportunity.update({ where: { id: b.id }, data: { closedAt: new Date("2026-09-30T18:00:00Z") } })
    expect((await reviews()).months[0].score.earned).toBe("10.00")
  })

  it("waits until HR has decided every result of that month", async () => {
    await addVisits("2026-10-05", "1", false)
    expect((await check("2026-09")).status).toBe(201)
    const waiting = await addVisits("2026-09-05", "1", false)
    const res = await check("2026-09", { reason: "Again" })
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("1 result")
    await decide(waiting, "ACCEPTED")
    expect((await check("2026-09", { reason: "Again" })).status).toBe(201)
  })

  it("is only for a finished month inside the period", async () => {
    expect((await check("2026-08")).status).toBe(400)
    const other = await person("EMPLOYEE")
    const future = await startedCard(other, "Far away", "2099-01-01", "2099-02-28")
    const res = await call("post", `/api/kpi/scorecards/${future}/reviews`, hr, { month: "2099-01", seenScore: "0.00" })
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("not finished")
  })

  it("refuses a page that shows an old score", async () => {
    await win("2026-09-10")
    expect((await check("2026-09", { seenScore: "0.00" })).status).toBe(409)
    expect(await prisma.kpiReview.count()).toBe(0)
  })

  it("can be done again with a reason, and keeps the first one", async () => {
    await win("2026-09-10")
    const first = (await check("2026-09")).body
    await win("2026-09-11")
    expect((await reviews()).months[0]).toMatchObject({ changed: true, latest: { id: first.id, version: 1 } })
    expect((await check("2026-09")).status).toBe(409)
    expect((await check("2026-09", { reason: "A win was added late" })).body).toMatchObject({ version: 2, score: "20.00" })
    expect((await reviews()).months[0]).toMatchObject({ changed: false, latest: { version: 2 } })
    expect((await call("get", `/api/kpi/reviews/${first.id}`, seller)).body.snapshot.score.earned).toBe("10.00")
  })

  it("is for HR and Super Admin, never for their own scorecard", async () => {
    expect((await check("2026-09", {}, manager)).status).toBe(403)
    expect((await check("2026-09", {}, seller)).status).toBe(403)
    cardId = await startedCard(hr, "HR months", "2026-07-01", "2026-08-31", admin)
    const own = await call("post", `/api/kpi/scorecards/${cardId}/reviews`, hr, { month: "2026-07", seenScore: "0.00" })
    expect(own.status).toBe(403)
  })
})

describe("the final score", () => {
  it("is saved with its rating, and then nothing can change", async () => {
    const final = await finished()
    expect(final).toMatchObject({ kind: "FINAL", version: 1, score: "84.00", rating: "Exceeds", comment: "Good work" })
    const card = await result(seller)
    expect(card).toMatchObject({ final: { score: "84.00", rating: "Exceeds" }, canAdd: false, canDecide: false, sourceChanged: false })

    const entry = await prisma.kpiEntry.findFirstOrThrow()
    const add = await call("post", `/api/kpi/scorecards/${cardId}/entries`, seller, { lineId: line.Visits, doneOn: "2026-10-05", quantity: "1", proofUrl: "https://example.test/p" })
    const lines = (await call("get", `/api/kpi/scorecards/${cardId}`, hr)).body
    const save = await call("put", `/api/kpi/scorecards/${cardId}/lines`, hr, { revision: lines.revision, reason: "x", lines: lines.lines })
    const change = await decide(entry.id, "REFUSED", { from: "ACCEPTED", reason: "x" })
    for (const res of [add, save, change, await check("2026-10", { reason: "x" }), await finalize()]) {
      expect(res.status).toBe(409)
      expect(res.body.error).toContain("final")
    }
  })

  it("needs every month to be checked first", async () => {
    await twoMonths()
    await check("2026-10")
    const res = await finalize()
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("September 2026")
  })

  it("asks HR to confirm that a KPI without a result is really zero", async () => {
    await win("2026-09-10")
    await check("2026-09")
    await check("2026-10")
    expect((await reviews()).final.noResultLines).toEqual([{ id: line.Visits, title: "Visits", marks: "60.00" }])
    expect((await finalize()).status).toBe(409)
    expect((await finalize({ noResultLineIds: [line.Visits, line.Wins] })).status).toBe(409)
    const res = await finalize({ noResultLineIds: [line.Visits] })
    expect(res.body).toMatchObject({ score: "10.00", measuredMarks: "100.00", rating: "Unsatisfactory" })
    const visits = (await result()).lines.find((l: any) => l.title === "Visits")
    expect(visits.result).toMatchObject({ state: "NONE_CONFIRMED", earned: "0.00" })
  })

  it("is not possible before the period ends", async () => {
    cardId = await startedCard(await person("EMPLOYEE"), "Far away", "2099-01-01", "2099-02-28")
    const res = await call("post", `/api/kpi/scorecards/${cardId}/final`, hr, { seenScore: "0.00", noResultLineIds: [] })
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("28 February 2099")
  })

  it("is made once when two people press at the same time", async () => {
    await twoMonths()
    await check("2026-09")
    await check("2026-10")
    const { first, second } = await race("KpiScorecard", [cardId], () =>
      call("post", `/api/kpi/scorecards/${cardId}/final`, hr, { seenScore: "84.00", noResultLineIds: [] }), () =>
      call("post", `/api/kpi/scorecards/${cardId}/final`, admin, { seenScore: "84.00", noResultLineIds: [] }))
    expect([first.status, second.status]).toEqual([201, 409])
    expect(await prisma.kpiReview.count({ where: { kind: "FINAL" } })).toBe(1)
  })

  it("does not move when Sales, the manager or a name changes later, and says so", async () => {
    await finished()
    const deal = await prisma.opportunity.findFirstOrThrow({ orderBy: { closedAt: "asc" } })
    await prisma.opportunity.update({ where: { id: deal.id }, data: { status: "LOST" } })
    await prisma.employee.update({ where: { id: seller.employeeId }, data: { reportingManagerId: null } })

    const card = await result()
    expect(card).toMatchObject({ sourceChanged: true, score: { earned: "84.00" } })
    expect(card.lines.find((l: any) => l.title === "Wins").result.actual).toBe("3.00")
    const deals = (await call("get", `/api/kpi/scorecards/${cardId}/lines/${line.Wins}/evidence`, hr)).body
    expect(deals.total).toBe(3)
    expect(deals.items.map((d: any) => d.serial)).toContain(deal.serial)
    const { snapshot } = (await call("get", `/api/kpi/reviews/${card.final.id}`, hr)).body
    expect(snapshot.managerName).toMatch(/^Test Person/)
    const [row] = (await call("get", `/api/kpi/scorecards?periodId=${card.period.id}`, hr)).body
    expect(row).toMatchObject({ score: { earned: "84.00" }, rating: "Exceeds" })
  })
})

describe("opening a final score again", () => {
  it("is only for a Super Admin, with a reason, and keeps the first version", async () => {
    const first = await finished()
    expect((await reopen(hr)).status).toBe(403)
    expect((await reopen(admin, {})).status).toBe(400)
    const deal = await prisma.opportunity.findFirstOrThrow({ orderBy: { closedAt: "asc" } })
    await prisma.opportunity.update({ where: { id: deal.id }, data: { status: "LOST" } })
    expect((await reopen(admin)).status).toBe(200)
    expect((await reopen(admin)).status).toBe(409)
    expect(await result()).toMatchObject({ final: null, score: { earned: "74.00" } })

    expect((await finalize()).body).toMatchObject({ version: 2, score: "74.00", rating: "Meets" })
    expect((await call("get", `/api/kpi/reviews/${first.id}`, hr)).body).toMatchObject({ score: "84.00", reopenReason: "A win was wrong", snapshot: { score: { earned: "84.00" } } })
    expect((await reviews()).history.map((r: any) => [r.kind, r.version])).toEqual(expect.arrayContaining([["FINAL", 1], ["FINAL", 2]]))
  })

  it("is not possible for the Super Admin's own score", async () => {
    cardId = await startedCard(admin, "Admin months", "2026-07-01", "2026-07-31")
    await check("2026-07")
    const lines = (await reviews()).final.noResultLines.map((l: any) => l.id)
    expect((await finalize({ noResultLineIds: lines })).status).toBe(201)
    expect((await reopen(admin)).status).toBe(403)
  })
})

describe("the person's answer", () => {
  const reply = (id: string, who: Person, body: object = { agreed: true }) => call("post", `/api/kpi/reviews/${id}/reply`, who, body)

  it("is given once, by the person only", async () => {
    const { id } = await finished()
    for (const other of [hr, manager]) expect((await reply(id, other)).status).toBe(403)
    expect((await reply(id, seller, { agreed: false })).status).toBe(400)
    expect((await reply(id, seller, { agreed: false, reply: "One visit is missing" })).body).toMatchObject({ agreed: false, reply: "One visit is missing" })
    expect((await reply(id, seller)).status).toBe(409)
    expect((await result()).final).toMatchObject({ agreed: false })
  })

  it("is not for an old version", async () => {
    const old = (await check("2026-09")).body
    await check("2026-09", { reason: "Again" })
    expect((await reply(old.id, seller)).status).toBe(409)
  })
})

describe("who reads the checks", () => {
  it("shows them to the person, their manager and HR only", async () => {
    const { id } = (await check("2026-09")).body
    const stranger = await person("EMPLOYEE")
    for (const who of [seller, manager, hr]) {
      expect((await reviews(who)).months).toHaveLength(2)
      expect((await call("get", `/api/kpi/reviews/${id}`, who)).status).toBe(200)
    }
    expect((await call("get", `/api/kpi/scorecards/${cardId}/reviews`, stranger)).status).toBe(403)
    expect((await call("get", `/api/kpi/reviews/${id}`, stranger)).status).toBe(403)
  })

  it("tells the person about a check, a final score and a reopening", async () => {
    await finished()
    await reopen(admin)
    const told = await prisma.notification.findMany({ where: { user: { employee: { id: seller.employeeId } }, kind: { startsWith: "kpi." } }, orderBy: { createdAt: "asc" } })
    expect(told.map((n) => n.kind).filter((k) => !k.includes("result"))).toEqual(["kpi.month.checked", "kpi.month.checked", "kpi.final.saved", "kpi.final.reopened"])
    const { periodId } = await prisma.kpiScorecard.findUniqueOrThrow({ where: { id: cardId } })
    expect(told.filter((n) => n.href !== `/kpi?period=${periodId}` && n.kind !== "kpi.result.accepted")).toEqual([])
    expect(told.every((n) => n.tab === "PRIMARY")).toBe(true)
  })

  it("opens the scorecard itself for a person in HR, because /kpi is everybody's list there", async () => {
    cardId = await startedCard(hr, "HR months", "2026-07-01", "2026-07-31", admin)
    expect((await call("post", `/api/kpi/scorecards/${cardId}/reviews`, admin, { month: "2026-07", seenScore: "0.00" })).status).toBe(201)
    const told = await prisma.notification.findFirstOrThrow({ where: { kind: "kpi.month.checked" } })
    expect(told.href).toBe(`/kpi/${cardId}`)
  })
})
