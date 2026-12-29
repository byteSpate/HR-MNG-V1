import { afterAll, beforeEach, describe, expect, it } from "vitest"

import prisma from "../../config/prisma"
import { call, emptyDatabase, person, type Person } from "../../test/db.testkit"

let hr: Person
let staff: Person

beforeEach(async () => {
  await emptyDatabase()
  hr = await person("HR_ADMIN")
  staff = await person("EMPLOYEE")
})
afterAll(() => prisma.$disconnect())

const read = async (who = staff) => (await call("get", "/api/guides", who)).body
const mark = (guide: string, steps: string[], who = staff) => call("post", `/api/guides/${guide}/marks`, who, { steps })

describe("step guides", () => {
  it("starts empty, in English", async () => {
    expect(await read()).toEqual({ language: "EN", marks: {} })
  })

  it("remembers finished steps for this person only, and the same step twice is one step", async () => {
    expect((await mark("kpi-me", ["score"])).status).toBe(204)
    expect((await mark("kpi-me", ["score", "add"])).status).toBe(204)
    expect((await read()).marks["kpi-me"].sort()).toEqual(["add", "score"])
    expect((await read(hr)).marks).toEqual({})
  })

  it("keeps both when two tabs finish the same step at once", async () => {
    const [a, b] = await Promise.all([mark("kpi-me", ["score"]), mark("kpi-me", ["score", "proof"])])
    expect([a.status, b.status]).toEqual([204, 204])
    expect((await read()).marks["kpi-me"].sort()).toEqual(["proof", "score"])
  })

  it("remembers that a guide was put away", async () => {
    await mark("kpi-me", ["hidden"])
    expect((await read()).marks["kpi-me"]).toEqual(["hidden"])
  })

  it("saves a page guide as read, and a first list only as put away", async () => {
    expect((await mark("leave-me", ["look"])).status).toBe(204)
    expect((await mark("first-employee", ["hidden"])).status).toBe(204)
    expect((await mark("first-employee", ["look"])).status).toBe(400)
    expect((await read()).marks).toEqual({ "leave-me": ["look"], "first-employee": ["hidden"] })
  })

  it("remembers which news a person has seen", async () => {
    expect((await mark("whats-new", ["2026-12"])).status).toBe(204)
    expect((await mark("whats-new", ["2020-01"])).status).toBe(400)
    expect((await read()).marks).toEqual({ "whats-new": ["2026-12"] })
    expect((await read(hr)).marks).toEqual({})
  })

  it("remembers the language", async () => {
    expect((await call("put", "/api/guides/language", staff, { language: "BN" })).status).toBe(204)
    expect((await call("put", "/api/guides/language", staff, { language: "BN" })).status).toBe(204)
    expect((await read()).language).toBe("BN")
    expect((await read(hr)).language).toBe("EN")
  })

  it("refuses a guide, a step or a language that does not exist", async () => {
    expect((await mark("nothing", ["score"])).status).toBe(404)
    expect((await mark("kpi-me", ["nothing"])).status).toBe(400)
    expect((await mark("kpi-me", [])).status).toBe(400)
    expect((await call("put", "/api/guides/language", staff, { language: "FR" })).status).toBe(400)
    expect((await read()).marks).toEqual({})
  })
})
