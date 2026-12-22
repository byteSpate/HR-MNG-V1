import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, race, type Person } from "../../test/db.testkit"

let hr: Person
let manager: Person
let worker: Person
let periodId: string
let cardId: string
/** Line ids by title. */
let line: Record<string, string>
let liveDate: string
let designDate: string

const PROOF = "https://example.test/proof"
const LINES = [
  { title: "Visits", kind: "COUNT", unit: "visits", target: "6", marks: "30" },
  { title: "On time", kind: "RATE", target: "90", marks: "20" },
  {
    title: "Website", kind: "DELIVERABLE", marks: "40",
    checkpoints: [{ label: "Design", dueOn: "2026-10-10", marks: "10" }, { label: "Live", dueOn: "2026-10-20", marks: "30" }],
  },
  { title: "Wins", kind: "COUNT", unit: "wins", target: "2", marks: "10", metricKey: "OPPORTUNITIES_WON" },
]

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  manager = await person("REPORTING_MANAGER")
  worker = await person("EMPLOYEE")
  await prisma.employee.update({ where: { id: worker.employeeId }, data: { reportingManagerId: manager.employeeId } })
  periodId = (await call("post", "/api/kpi/periods", hr, { name: "Past month", from: "2026-10-01", to: "2026-10-31" })).body.id
  cardId = await startedCard(worker)
  const lines = await prisma.kpiLine.findMany({ where: { scorecardId: cardId }, include: { checkpoints: { orderBy: { dueOn: "asc" } } } })
  line = Object.fromEntries(lines.map((l) => [l.title, l.id]))
  ;[designDate, liveDate] = lines.find((l) => l.title === "Website")!.checkpoints.map((c) => c.id)
})
afterAll(() => prisma.$disconnect())

async function startedCard(who: Person, by = hr): Promise<string> {
  const id = (await call("post", "/api/kpi/scorecards", by, { periodId, employeeId: who.employeeId })).body.id
  await call("put", `/api/kpi/scorecards/${id}/lines`, by, { revision: 1, lines: LINES })
  expect((await call("post", `/api/kpi/scorecards/${id}/start`, by, { revision: 2 })).status).toBe(200)
  return id
}

const visit = (over: object = {}) => ({ lineId: line.Visits, doneOn: "2026-10-05", quantity: "1", proofUrl: PROOF, ...over })
const live = (over: object = {}) => ({ lineId: line.Website, checkpointId: liveDate, doneOn: "2026-10-20", proofUrl: PROOF, ...over })
const add = (body: object, who = worker, card = cardId) => call("post", `/api/kpi/scorecards/${card}/entries`, who, body)
const decide = (id: string, to: string, over: object = {}, who = hr) =>
  call("post", `/api/kpi/entries/${id}/decision`, who, { from: "WAITING", to, ...over })
const listFor = (lineId: string, who = worker) => call("get", `/api/kpi/scorecards/${cardId}/lines/${lineId}/entries`, who)
const result = async (title: string, who = worker) => {
  const { body } = await call("get", `/api/kpi/scorecards/${cardId}/result`, who)
  return { ...body.lines.find((l: any) => l.title === title), score: body.score }
}
async function accepted(body: object) {
  const res = await add(body)
  expect(res.status).toBe(201)
  expect((await decide(res.body.id, "ACCEPTED")).status).toBe(200)
}

describe("adding a result", () => {
  it("waits for HR and does not count until HR accepts it", async () => {
    const res = await add(visit({ quantity: "3", note: "Two customers" }))
    expect(res.status).toBe(201)
    expect(res.body).toMatchObject({ status: "WAITING", doneOn: "2026-10-05", quantity: "3.00", proofUrl: PROOF, note: "Two customers" })
    expect((await result("Visits")).result).toMatchObject({ state: "NO_RESULT_YET", actual: null, earned: null, waitingCount: 1 })

    expect((await decide(res.body.id, "ACCEPTED")).status).toBe(200)
    expect((await result("Visits")).result).toMatchObject({
      state: "COUNTED", actual: "3.00", attainmentPercent: "50.00", earned: "15.00", evidenceCount: 1, waitingCount: 0,
    })
  })

  it("adds up accepted results and never gives more than the full marks", async () => {
    await accepted(visit({ quantity: "4" }))
    await accepted(visit({ quantity: "4.5" }))
    expect((await result("Visits")).result).toMatchObject({ actual: "8.50", attainmentPercent: "100.00", earned: "30.00" })
  })

  it("adds the parts and the wholes of a percentage, and does not average percentages", async () => {
    const rate = { lineId: line["On time"], doneOn: "2026-10-31", proofUrl: PROOF }
    await accepted({ ...rate, part: 1, whole: 2 })
    await accepted({ ...rate, part: 17, whole: 18 })
    // 18 of 20 is 90%, which reaches the 90% target. An average would be 72%.
    expect((await result("On time")).result).toMatchObject({ actual: "90.00", attainmentPercent: "100.00", earned: "20.00" })
  })

  it("is only for the person themselves", async () => {
    for (const other of [hr, manager, await person("EMPLOYEE")]) expect((await add(visit(), other)).status).toBe(403)
  })

  it.each([
    ["a day before the period", () => visit({ doneOn: "2026-09-30" }), "outside the KPI period"],
    ["a day after the period", () => visit({ doneOn: "2026-11-01" }), "outside the KPI period"],
    ["a day in the future", () => live({ doneOn: "2099-01-01" }), "in the future"],
    ["no amount", () => visit({ quantity: undefined }), "how many"],
    ["an amount of zero", () => visit({ quantity: "0" }), "more than 0"],
    ["a part bigger than the whole", () => ({ ...visit({ quantity: undefined, part: 3, whole: 2 }), lineId: line["On time"] }), "cannot be more than"],
    ["no due date chosen", () => live({ checkpointId: undefined }), "due date"],
    ["a KPI the app counts", () => visit({ lineId: line.Wins }), "counts this KPI"],
    ["a proof that is not a web address", () => visit({ proofUrl: "javascript:alert(1)" }), "https://"],
    ["no proof", () => visit({ proofUrl: "" }), "https://"],
  ])("refuses %s", async (_name, body, words) => {
    const res = await add(body())
    expect(res.status).toBe(400)
    expect(JSON.stringify(res.body)).toContain(words)
    expect(await prisma.kpiEntry.count()).toBe(0)
  })

  it("refuses a line of somebody else's scorecard", async () => {
    const other = await person("EMPLOYEE")
    const otherCard = await startedCard(other)
    expect((await add(visit(), other, otherCard)).status).toBe(404)
  })
})

describe("work with due dates", () => {
  it("gives full marks on time, 70% when late, and nothing for a passed day with no result", async () => {
    await accepted(live({ doneOn: "2026-10-25" })) // 5 days late: 70% of 30
    const { result: r, checkpoints } = await result("Website")
    expect(checkpoints.map((c: any) => c.result)).toEqual([
      { state: "MISSING", daysLate: 0, earned: "0.00" },
      { state: "LATE", daysLate: 5, earned: "21.00" },
    ])
    expect(r).toMatchObject({ state: "COUNTED", earned: "21.00", attainmentPercent: "52.50" })
  })

  it("can be finished after the period ends", async () => {
    await accepted(live({ doneOn: "2026-11-10" })) // 21 days late: 40% of 30
    expect((await result("Website")).checkpoints[1].result).toEqual({ state: "LATE", daysLate: 21, earned: "12.00" })
  })

  it("does not count a due date as missed while its result waits for HR", async () => {
    await add(live())
    const { checkpoints, score } = await result("Website")
    expect(checkpoints[1].result).toEqual({ state: "WAITING", daysLate: 0, earned: null })
    expect(score).toMatchObject({ measuredMarks: "20.00", complete: false }) // Design 10 (missed) and Wins 10 (zero)
  })

  it("takes one result for each due date, and a new one after a refusal", async () => {
    const first = await add(live())
    expect((await add(live())).status).toBe(409)
    expect((await add(live({ checkpointId: designDate, doneOn: "2026-10-10" }))).status).toBe(201)
    await decide(first.body.id, "REFUSED", { reason: "The link does not open" })
    expect((await add(live())).status).toBe(201)
    // The refused one cannot come back while the new one is open.
    expect((await decide(first.body.id, "ACCEPTED", { from: "REFUSED", reason: "Opened now" })).status).toBe(409)
  })

  it("keeps one result when the button is pressed twice at once", async () => {
    const { first, second } = await race("KpiScorecard", [cardId], () => add(live()), () => add(live()))
    expect([first.status, second.status].sort()).toEqual([201, 409])
    expect(await prisma.kpiEntry.count()).toBe(1)
  })
})

describe("HR's decision", () => {
  it("is not for the manager, the person, or HR on their own result", async () => {
    const { id } = (await add(visit())).body
    expect((await decide(id, "ACCEPTED", {}, manager)).status).toBe(403)
    expect((await decide(id, "ACCEPTED", {}, worker)).status).toBe(403)

    const admin = await person("SUPER_ADMIN")
    const own = await startedCard(hr, admin)
    const ownLine = await prisma.kpiLine.findFirstOrThrow({ where: { scorecardId: own, title: "Visits" } })
    const mine = await add(visit({ lineId: ownLine.id }), hr, own)
    expect(mine.status).toBe(201)
    expect((await decide(mine.body.id, "ACCEPTED", {}, hr)).status).toBe(403)
    expect((await decide(mine.body.id, "ACCEPTED", {}, admin)).status).toBe(200)
  })

  it("needs a reason to refuse, and the person can read it", async () => {
    const { id } = (await add(visit())).body
    expect((await decide(id, "REFUSED")).status).toBe(400)
    expect((await decide(id, "REFUSED", { reason: "Wrong month" })).status).toBe(200)
    const { body } = await listFor(line.Visits)
    expect(body.entries).toMatchObject([{ status: "REFUSED", decisionReason: "Wrong month" }])
    expect((await result("Visits")).result).toMatchObject({ state: "NO_RESULT_YET", waitingCount: 0 })
  })

  it("can be changed later, with a reason, and the marks follow", async () => {
    const { id } = (await add(visit({ quantity: "6" }))).body
    await decide(id, "ACCEPTED")
    expect((await decide(id, "REFUSED", { from: "ACCEPTED" })).status).toBe(400)
    expect((await decide(id, "REFUSED", { from: "ACCEPTED", reason: "Added twice" })).status).toBe(200)
    expect((await result("Visits")).result.earned).toBeNull()
    const audit = await prisma.auditLog.findMany({ where: { entity: "KPI_ENTRY", entityId: id } })
    expect(audit).toHaveLength(3)
  })

  it("lets only the first of two people decide", async () => {
    const { id } = (await add(visit())).body
    const admin = await person("SUPER_ADMIN")
    const { first, second } = await race(
      "KpiScorecard", [cardId],
      () => decide(id, "ACCEPTED"),
      () => decide(id, "REFUSED", { reason: "No" }, admin)
    )
    expect([first.status, second.status]).toEqual([200, 409])
    expect((await prisma.kpiEntry.findUniqueOrThrow({ where: { id } })).status).toBe("ACCEPTED")
  })
})

describe("taking a result back", () => {
  it("works for the person while it waits, and not after HR decides", async () => {
    const one = (await add(visit())).body.id
    const two = (await add(visit())).body.id
    const remove = (id: string, who = worker) => call("delete", `/api/kpi/entries/${id}`, who)
    expect((await remove(one, manager)).status).toBe(403)
    expect((await remove(one)).status).toBe(204)
    await decide(two, "ACCEPTED")
    expect((await remove(two)).status).toBe(409)
  })
})

describe("who reads what", () => {
  it("shows the list to the person, their manager and HR, and to nobody else", async () => {
    await add(visit())
    for (const reader of [worker, manager, hr]) expect((await listFor(line.Visits, reader)).body.entries).toHaveLength(1)
    expect((await listFor(line.Visits, await person("EMPLOYEE"))).status).toBe(403)
  })

  it("says who can add and who can decide", async () => {
    const rights = async (who: Person) => {
      const { canAdd, canDecide } = (await call("get", `/api/kpi/scorecards/${cardId}/result`, who)).body
      return { canAdd, canDecide }
    }
    expect(await rights(worker)).toEqual({ canAdd: true, canDecide: false })
    expect(await rights(manager)).toEqual({ canAdd: false, canDecide: false })
    expect(await rights(hr)).toEqual({ canAdd: false, canDecide: true })
  })

  it("shows HR how many results wait on each scorecard", async () => {
    await add(visit())
    await add(live())
    const [row] = (await call("get", `/api/kpi/scorecards?periodId=${periodId}`, hr)).body
    expect(row.waitingCount).toBe(2)
  })
})

describe("notices", () => {
  const notices = (who: Person) =>
    prisma.notification.findMany({ where: { user: { employee: { id: who.employeeId } } }, orderBy: { createdAt: "asc" } })

  it("tells HR about a new result, then tells the person what HR decided", async () => {
    const { id } = (await add(visit())).body
    expect(await notices(hr)).toMatchObject([{ tab: "IMPORTANT", href: `/kpi/${cardId}` }])
    expect(await notices(manager)).toEqual([])
    await decide(id, "REFUSED", { reason: "Wrong month" })
    const [told] = await notices(worker)
    const { periodId } = await prisma.kpiScorecard.findUniqueOrThrow({ where: { id: cardId } })
    expect(told).toMatchObject({ tab: "PRIMARY", href: `/kpi?period=${periodId}` })
  })
})

describe("changing targets when results exist", () => {
  const save = (change: (lines: any[]) => any[]) =>
    call("get", `/api/kpi/scorecards/${cardId}`, hr).then(({ body }) =>
      call("put", `/api/kpi/scorecards/${cardId}/lines`, hr, { revision: body.revision, reason: "Test", lines: change(body.lines) }))

  it("keeps the results when the target changes", async () => {
    await accepted(visit({ quantity: "3" }))
    expect((await save((ls) => ls.map((l) => (l.title === "Visits" ? { ...l, target: "3" } : l)))).status).toBe(200)
    expect((await result("Visits")).result).toMatchObject({ actual: "3.00", earned: "30.00" })
  })

  it("does not remove a KPI, change its type or remove a due date that has results", async () => {
    await add(visit())
    await add(live())
    const wins = (ls: any[]) => ls.find((l) => l.title === "Wins")
    const removed = await save((ls) => ls.filter((l) => l.title !== "Visits").map((l) => (l === wins(ls) ? { ...l, marks: "40" } : l)))
    expect(removed.status).toBe(409)
    expect(removed.body.error).toContain("Visits")
    expect((await save((ls) => ls.map((l) => (l.title === "Visits" ? { ...l, kind: "RATE" } : l)))).status).toBe(409)
    expect((await save((ls) => ls.map((l) => (l.title === "Visits" ? { ...l, metricKey: "OPPORTUNITIES_WON" } : l)))).status).toBe(409)
    expect((await save((ls) => ls.map((l) => (l.title === "Website" ? { ...l, checkpoints: [{ ...l.checkpoints[0], marks: "40" }] } : l)))).status).toBe(409)
  })
})
