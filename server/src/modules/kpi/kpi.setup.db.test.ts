import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, race, type Person } from "../../test/db.testkit"

let hr: Person
let superAdmin: Person
let staff: Person
let periodId: string

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  superAdmin = await person("SUPER_ADMIN")
  staff = await person("EMPLOYEE")
  periodId = (await newPeriod("December", "2026-12-01", "2026-12-31")).body.id
})
afterAll(() => prisma.$disconnect())

const newPeriod = (name: string, from: string, to: string, who = hr) => call("post", "/api/kpi/periods", who, { name, from, to })
const newCard = (over: object = {}, who = hr) =>
  call("post", "/api/kpi/scorecards", who, { periodId, employeeId: staff.employeeId, ...over })
const saveLines = (id: string, body: object, who = hr) => call("put", `/api/kpi/scorecards/${id}/lines`, who, body)
const start = (id: string, revision: number, who = hr) => call("post", `/api/kpi/scorecards/${id}/start`, who, { revision })

const wins = { title: "Opportunities won", kind: "COUNT", unit: "wins", target: "10", marks: "60", metricKey: "OPPORTUNITIES_WON", checkpoints: [] }
const site = {
  title: "New website", kind: "DELIVERABLE", marks: "40",
  checkpoints: [{ label: "Design", dueOn: "2026-12-10", marks: "15" }, { label: "Live", dueOn: "2026-12-31", marks: "25" }],
}

async function activeCard() {
  const card = (await newCard()).body
  const saved = (await saveLines(card.id, { revision: 1, lines: [wins, site] })).body
  return (await start(card.id, saved.revision)).body
}

describe("KPI setup by HR", () => {
  it("goes from an empty draft to a started scorecard of 100 marks", async () => {
    const card = await newCard()
    expect(card.status).toBe(201)
    expect(card.body).toMatchObject({ status: "DRAFT", revision: 1, totalMarks: "0.00", lines: [] })

    const saved = await saveLines(card.body.id, { revision: 1, lines: [wins, site] })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ revision: 2, totalMarks: "100.00" })
    expect(saved.body.lines[0]).toMatchObject({ title: "Opportunities won", target: "10.00", metricKey: "OPPORTUNITIES_WON", metricVersion: 2 })
    expect(saved.body.lines[1]).toMatchObject({ target: null, checkpoints: [{ label: "Design", dueOn: "2026-12-10", marks: "15.00" }, { label: "Live" }] })

    const started = await start(card.body.id, 2)
    expect(started.body).toMatchObject({ status: "ACTIVE", revision: 3 })
    expect(started.body.startedAt).toBeTruthy()
    const actions = await prisma.auditLog.findMany({ where: { entity: "KPI_SCORECARD", entityId: card.body.id }, orderBy: { changedAt: "asc" } })
    expect(actions.map((a) => a.action)).toEqual(["CREATE", "UPDATE", "START"])
  })

  it("does not start with 60 marks", async () => {
    const card = (await newCard()).body
    await saveLines(card.id, { revision: 1, lines: [wins] })
    const res = await start(card.id, 2)
    expect(res.status).toBe(400)
    expect(res.body.error).toContain("must add up to 100")
  })

  it("keeps the ids of lines and checkpoints that stay, and removes the rest", async () => {
    const card = (await newCard()).body
    const first = (await saveLines(card.id, { revision: 1, lines: [wins, site] })).body
    const kept = first.lines[1]
    const second = await saveLines(card.id, {
      revision: 2,
      lines: [{ ...site, id: kept.id, marks: "25", checkpoints: [{ ...site.checkpoints[1], id: kept.checkpoints[1].id }] }],
    })
    expect(second.status).toBe(200)
    expect(second.body.lines).toHaveLength(1)
    expect(second.body.lines[0]).toMatchObject({ id: kept.id, marks: "25.00", checkpoints: [{ id: kept.checkpoints[1].id }] })
    expect(await prisma.kpiCheckpoint.count()).toBe(1)
  })

  it("refuses a line that belongs to another scorecard", async () => {
    const active = await activeCard()
    const other = await person("EMPLOYEE")
    const card = (await newCard({ employeeId: other.employeeId })).body
    const res = await saveLines(card.id, { revision: 1, lines: [{ ...wins, id: active.lines[0].id }] })
    expect(res.status).toBe(400)
    expect((await prisma.kpiLine.findUniqueOrThrow({ where: { id: active.lines[0].id } })).scorecardId).toBe(active.id)
  })
})

describe("changing a started scorecard", () => {
  it("needs a reason and 100 marks, and keeps the old target in the history", async () => {
    const card = await activeCard()
    const lines = card.lines.map((l: any) => (l.kind === "COUNT" ? { ...l, target: "8" } : l))
    const noReason = await saveLines(card.id, { revision: 3, lines })
    expect(noReason.status).toBe(400)
    expect(noReason.body.error).toContain("reason")
    expect((await saveLines(card.id, { revision: 3, reason: "x y", lines: [lines[0]] })).status).toBe(400)

    const res = await saveLines(card.id, { revision: 3, reason: "Joined late", lines })
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ status: "ACTIVE", revision: 4 })
    const audit = await prisma.auditLog.findFirstOrThrow({ where: { entityId: card.id, note: "Joined late" } })
    expect(JSON.stringify(audit.before)).toContain('"target":"10.00"')
    expect(JSON.stringify(audit.after)).toContain('"target":"8.00"')
  })

  it("cannot be deleted, but a draft can", async () => {
    const card = await activeCard()
    expect((await call("delete", `/api/kpi/scorecards/${card.id}`, hr)).status).toBe(409)
    const other = await person("EMPLOYEE")
    const draft = (await newCard({ employeeId: other.employeeId })).body
    expect((await call("delete", `/api/kpi/scorecards/${draft.id}`, hr)).status).toBe(204)
  })

  it("lets only one of two saves from the same page win", async () => {
    const card = (await newCard()).body
    const save = (target: string) => () => saveLines(card.id, { revision: 1, lines: [{ ...wins, target }] })
    const result = await race("KpiScorecard", [card.id], save("5"), save("6"))
    expect(result.overlapped).toBe(2)
    expect([result.first.status, result.second.status]).toEqual([200, 409])
    expect((await prisma.kpiLine.findFirstOrThrow()).target?.toString()).toBe("5")
  })
})

describe("who may set targets", () => {
  it.each(["EMPLOYEE", "REPORTING_MANAGER", "FINANCE_OFFICER"] as const)("refuses %s", async (role) => {
    const who = await person(role)
    expect((await newCard({}, who)).status).toBe(403)
    expect((await call("get", `/api/kpi/scorecards?periodId=${periodId}`, who)).status).toBe(403)
    expect((await newPeriod("January", "2027-01-01", "2027-01-31", who)).status).toBe(403)
  })

  it("refuses the direct manager too", async () => {
    const manager = await person("REPORTING_MANAGER")
    await prisma.employee.update({ where: { id: staff.employeeId }, data: { reportingManagerId: manager.employeeId } })
    expect((await newCard({}, manager)).status).toBe(403)
  })

  it("does not let HR set or see their own draft, but the Super Admin can set it", async () => {
    expect((await newCard({ employeeId: hr.employeeId })).status).toBe(403)
    const card = await newCard({ employeeId: hr.employeeId }, superAdmin)
    expect(card.status).toBe(201)
    expect((await call("get", `/api/kpi/scorecards/${card.body.id}`, hr)).status).toBe(403)
    expect((await saveLines(card.body.id, { revision: 1, lines: [wins] })).status).toBe(403)
    expect((await start(card.body.id, 1)).status).toBe(403)
    expect((await call("delete", `/api/kpi/scorecards/${card.body.id}`, hr)).status).toBe(403)
    expect((await call("get", `/api/kpi/scorecards?periodId=${periodId}`, hr)).body).toEqual([])
    expect((await call("get", `/api/kpi/scorecards?periodId=${periodId}`, superAdmin)).body).toHaveLength(1)
  })
})

describe("one scorecard at a time", () => {
  it("refuses a second period that overlaps, and accepts the next month", async () => {
    await newCard()
    const overlap = (await newPeriod("Winter", "2026-12-31", "2027-02-28")).body.id
    const next = (await newPeriod("January", "2027-01-01", "2027-01-31")).body.id
    const res = await newCard({ periodId: overlap })
    expect(res.status).toBe(409)
    expect(res.body.error).toContain("December")
    expect((await newCard({ periodId: next })).status).toBe(201)
  })

  it("lets only one of two HR people create it", async () => {
    const result = await race("Employee", [staff.employeeId], () => newCard(), () => newCard({}, superAdmin))
    expect(result.overlapped).toBe(2)
    expect([result.first.status, result.second.status]).toEqual([201, 409])
  })

  it("refuses a person who left before the period", async () => {
    const left = await person("EMPLOYEE", { lastWorkingDay: new Date("2026-11-30") })
    expect((await newCard({ employeeId: left.employeeId })).status).toBe(400)
    const leavesLater = await person("EMPLOYEE", { lastWorkingDay: new Date("2026-12-10") })
    expect((await newCard({ employeeId: leavesLater.employeeId })).status).toBe(201)
  })
})

describe("KPI periods", () => {
  it("lists them, newest first, with both days as written", async () => {
    await newPeriod("January", "2027-01-01", "2027-01-31")
    const res = await call("get", "/api/kpi/periods", hr)
    expect(res.body).toMatchObject([{ name: "January" }, { name: "December", from: "2026-12-01", to: "2026-12-31", scorecardCount: 0 }])
  })

  it("refuses a used name and reversed dates", async () => {
    const same = await newPeriod("December", "2027-01-01", "2027-01-31")
    expect(same.status).toBe(409)
    expect(same.body.error).toContain("December")
    expect((await newPeriod("Bad", "2027-01-31", "2027-01-01")).status).toBe(400)
  })

  it("keeps its dates once a scorecard uses it, but can be renamed", async () => {
    const path = `/api/kpi/periods/${periodId}`
    expect((await call("patch", path, hr, { name: "December", from: "2026-12-02", to: "2026-12-31" })).status).toBe(200)
    await newCard()
    expect((await call("patch", path, hr, { name: "December", from: "2026-12-01", to: "2026-12-31" })).status).toBe(409)
    expect((await call("patch", path, hr, { name: "Dec 2026", from: "2026-12-02", to: "2026-12-31" })).status).toBe(200)
    expect((await call("delete", path, hr)).status).toBe(409)
  })

  it("can be deleted while it is empty", async () => {
    expect((await call("delete", `/api/kpi/periods/${periodId}`, hr)).status).toBe(204)
  })
})

it("lists the KPIs that the app can count", async () => {
  const res = await call("get", "/api/kpi/metrics", hr)
  expect(res.body[0]).toEqual({ key: "OPPORTUNITIES_WON", version: 2, title: "Opportunities won", kind: "COUNT", unit: "wins", description: expect.any(String) })
  expect(res.body.map((m: any) => [m.key, m.kind])).toEqual([
    ["OPPORTUNITIES_WON", "COUNT"], ["VALUE_OF_DEALS_WON", "COUNT"], ["OPPORTUNITIES_OPENED", "COUNT"], ["ACCOUNTS_VISITED", "COUNT"], ["CUSTOMER_VISITS", "COUNT"], ["CUSTOMER_MEETINGS", "COUNT"], ["FOLLOW_UPS_ON_TIME", "RATE"],
  ])
})
