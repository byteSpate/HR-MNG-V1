import assert from "node:assert/strict"
import test from "node:test"

import { dayOfMoment, dayText } from "./day"
import {
  afterMilestoneText, daysBetween, documentFamilies, moduleLinesText, openFirst, readDay, readModuleLines, readTaskLines, repeatedModule,
} from "./project-plan"

test("writes every day the same way, in the office's own day", () => {
  assert.equal(dayText("2026-12-25"), "25/12/2026")
  assert.equal(dayText(null), "Not set")
  // 01:00 in Dhaka on the 25th is still the 24th in London.
  assert.equal(dayOfMoment("2026-12-24T19:00:00.000Z"), "25/12/2026")
})

test("counts days across a month and a year, both ways", () => {
  assert.equal(daysBetween("2026-12-25", "2027-01-05"), 11)
  assert.equal(daysBetween("2027-01-05", "2026-12-25"), -11)
})

test("warns only when a task is due after its milestone", () => {
  assert.equal(afterMilestoneText("2026-12-26", { dueOn: "2026-12-25" }), "Due after its milestone (25/12/2026)")
  assert.equal(afterMilestoneText("2026-12-25", { dueOn: "2026-12-25" }), null)
  assert.equal(afterMilestoneText("2026-12-26", { dueOn: null }), null)
  assert.equal(afterMilestoneText("2026-12-26", undefined), null)
})

test("reads a day both ways, and refuses one that does not exist", () => {
  assert.equal(readDay("5/1/2027"), "2027-01-05")
  assert.equal(readDay("2027-01-05"), "2027-01-05")
  assert.equal(readDay("31/02/2027"), null)
  assert.equal(readDay("soon"), null)
})

test("reads a pasted task list, with its bullets, blank lines and Excel columns", () => {
  assert.deepEqual(readTaskLines("- Draw\n\n2. Test\n3D model\r\nShip\t25/12/2026\tRahim\n"), [
    { title: "Draw", day: "", person: "" }, { title: "Test", day: "", person: "" },
    { title: "3D model", day: "", person: "" }, { title: "Ship", day: "25/12/2026", person: "Rahim" },
  ])
})

test("reads modules, and writes them back the same", () => {
  const modules = [{ name: "Reports", description: "Monthly and yearly" }, { name: "Login", description: null }]
  assert.deepEqual(readModuleLines("1. Reports | Monthly and yearly\n\nLogin"), modules)
  assert.deepEqual(readModuleLines(moduleLinesText(modules)), modules)
  assert.equal(moduleLinesText([{ name: "A", description: "one\n two" }]), "A | one two")
})

test("finds a module that is there already, whatever its capital letters", () => {
  assert.equal(repeatedModule(["Reports", "login"], ["Login"]), "login")
  assert.equal(repeatedModule(["Reports", "REPORTS"], []), "REPORTS")
  assert.equal(repeatedModule(["Reports"], ["Login"]), null)
})

test("shows each document once, newest version first", () => {
  const docs = [{ familyId: "a", version: 1 }, { familyId: "b", version: 1 }, { familyId: "a", version: 2 }]
  assert.deepEqual(documentFamilies(docs), [
    { latest: { familyId: "a", version: 2 }, older: [{ familyId: "a", version: 1 }] },
    { latest: { familyId: "b", version: 1 }, older: [] },
  ])
})

test("puts open tasks first and cancelled ones last", () => {
  const tasks = (["CANCELLED", "PENDING", "DONE"] as const).map((status) => ({ status }))
  assert.deepEqual(openFirst(tasks).map((t) => t.status), ["PENDING", "DONE", "CANCELLED"])
})
