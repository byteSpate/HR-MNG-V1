import { expect, it } from "vitest"

import { nextBrief, presentBrief } from "./brief"

const NONE = presentBrief(null)

it("keeps what was not sent, and answers null when nothing changed", () => {
  const first = nextBrief("NETWORKING", NONE, { replaceKind: "REPLACING", brandWanted: "Dell" })!
  expect(first).toMatchObject({ replaceKind: "REPLACING", brandWanted: "Dell", mustInstall: null })
  expect(nextBrief("NETWORKING", first, { mustInstall: false })).toMatchObject({ replaceKind: "REPLACING", mustInstall: false })
  expect(nextBrief("NETWORKING", first, { brandWanted: "Dell" })).toBeNull()
  expect(nextBrief("NETWORKING", first, { brandWanted: "" })?.brandWanted).toBeNull()
})

it("refuses an answer that belongs to the other type", () => {
  expect(() => nextBrief("NETWORKING", NONE, { userCount: 25 })).toThrow(/Software/)
  expect(() => nextBrief("SOFTWARE_DEVELOPMENT", NONE, { mustInstall: true })).toThrow(/Networking/)
  // An empty answer of the other type is what a form sends after the type was switched.
  expect(nextBrief("SOFTWARE_DEVELOPMENT", NONE, { mustInstall: null, platform: "WEB" })?.platform).toBe("WEB")
})

it("keeps the other system's name only while it must connect", () => {
  const yes = nextBrief("SOFTWARE_DEVELOPMENT", NONE, { mustConnect: true, connectTo: "Tally" })!
  expect(nextBrief("SOFTWARE_DEVELOPMENT", yes, { mustConnect: false })).toMatchObject({ mustConnect: false, connectTo: null })
  expect(() => nextBrief("SOFTWARE_DEVELOPMENT", NONE, { connectTo: "Tally" })).toThrow(/Say Yes/)
})
