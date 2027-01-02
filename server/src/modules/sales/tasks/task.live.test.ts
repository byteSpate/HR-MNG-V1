import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { expect, it } from "vitest"

import { taskDeleteRule } from "./task.delete"

const SRC = join(__dirname, "../../..")

/** Reads that need no `liveTask`, with the reason. */
const ALLOWED: Record<string, string> = {
  "modules/sales/projects/project.access.ts": "Project Tasks are removed for real, never marked deleted",
  "modules/sales/projects/project.service.ts": "Project Tasks are removed for real, never marked deleted",
  "modules/sales/projects/project.task.service.ts": "Project Tasks are removed for real, never marked deleted",
  "modules/sales/projects/project.activity.ts": "Project Tasks are removed for real, never marked deleted",
  "modules/sales/projects/project.make.ts": "asks whether a Project has any task at all",
  "modules/sales/tasks/task.delete.ts": "deletes and restores, so it must find deleted ones",
}

/** The text of a call or an object, from its opening bracket to the matching one. */
function balanced(text: string, from: number): string {
  let depth = 0
  for (let i = from; i < text.length; i++) {
    if ("({[".includes(text[i])) depth++
    else if (")}]".includes(text[i]) && --depth === 0) return text.slice(from, i + 1)
  }
  return text.slice(from)
}

const files = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && !f.endsWith(".testkit.ts") && !f.startsWith("generated"))

it("every read of tasks leaves deleted ones out", () => {
  const missed: string[] = []
  for (const file of files) {
    const name = relative(SRC, join(SRC, file))
    if (ALLOWED[name]) continue
    const text = readFileSync(join(SRC, file), "utf8")
    const reads = [
      ...text.matchAll(/salesTask\s*\.(?:findMany|findFirst|findUnique|findFirstOrThrow|findUniqueOrThrow|count|groupBy|aggregate)\(/g),
      // A task list or a task count inside another record.
      ...text.matchAll(/\btasks: (?:\{ (?:select|where|some|none|every|orderBy|take|include)|true)/g),
    ]
    for (const match of reads) {
      const call = match[0].endsWith("true") ? match[0] : balanced(text, match.index + match[0].search(/[({]/))
      if (!call.includes("liveTask")) missed.push(`${name}:${text.slice(0, match.index).split("\n").length}`)
    }
  }
  expect(missed).toEqual([])
})

const TODAY = new Date("2027-01-10T00:00:00.000Z")
const day = (d: number) => new Date(Date.UTC(2027, 0, d))
const task = (over: object = {}) => ({
  origin: "SELF", status: "PENDING", loggedDone: false, firstDueOn: day(10), dueOn: day(10), ...over,
}) as Parameters<typeof taskDeleteRule>[0]

it("lets a person delete their own log at any time", () => {
  expect(taskDeleteRule(task({ loggedDone: true, status: "DONE", firstDueOn: day(1), dueOn: day(1) }), TODAY)).toEqual({ can: true })
})

it("lets a person delete their own task until its first day has passed, even if they moved it", () => {
  expect(taskDeleteRule(task(), TODAY)).toEqual({ can: true })
  const late = { can: false, why: "This task is late, so it cannot be deleted. Finish it, or cancel it and say why." }
  expect(taskDeleteRule(task({ firstDueOn: day(9) }), TODAY)).toEqual(late)
  expect(taskDeleteRule(task({ firstDueOn: day(9), dueOn: day(20) }), TODAY)).toEqual(late)
  // An old task never kept its first day, so its day today is used.
  expect(taskDeleteRule(task({ firstDueOn: null, dueOn: day(9) }), TODAY)).toEqual(late)
})

it("keeps a finished task, and work somebody else gave", () => {
  expect(taskDeleteRule(task({ status: "DONE" }), TODAY)).toEqual({
    can: false, why: "This task is finished, so it stays in your log. You can still edit it.",
  })
  for (const origin of ["TAKE_OUT", "FUNNEL_MEETING"]) {
    expect(taskDeleteRule(task({ origin }), TODAY)).toEqual({
      can: false, why: "A manager gave you this, so you cannot delete it. Finish it, or cancel it and say why.",
    })
  }
  expect(taskDeleteRule(task({ origin: "PROJECT" }), TODAY)).toEqual({
    can: false, why: "This task belongs to a Project. Ask the Project Manager to delete it there.",
  })
})
