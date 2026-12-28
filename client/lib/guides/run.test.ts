import assert from "node:assert/strict"
import test from "node:test"
import { pathToFileURL } from "node:url"
import { resolve } from "node:path"

import { GUIDES, UI } from "./guides"
import { digits, firstStop, moveOn, placeBox, stepRows, type Stop } from "./run"

const w = (en: string) => ({ en, bn: en })
const stops: Stop[] = [
  { at: "row", say: w("one"), press: w("Press a name") },
  { at: "button", say: w("two"), press: w("Press it") },
  { at: "window", say: w("three") },
]
const on = (...places: string[]) => (at: string) => places.includes(at)

test("a step starts at the first place that is on this page", () => {
  assert.equal(firstStop(stops, on("row")), 0)
  assert.equal(firstStop(stops, on("button")), 1)
  assert.equal(firstStop(stops, on()), -1)
})

test("after a press, the guide goes on when the next place opens", () => {
  assert.equal(moveOn(stops, 1, on("button"), 0), 1)
  assert.equal(moveOn(stops, 1, on("button", "window"), 0), 2)
})

test("a stop that only explains waits for Next, even when the next place is there", () => {
  const explain: Stop[] = [{ at: "a", say: w("a") }, { at: "b", say: w("b") }]
  assert.equal(moveOn(explain, 0, on("a", "b"), 0), 0)
})

test("a page that is still loading gets time", () => {
  assert.equal(moveOn(stops, 1, on(), 3000), 1)
  assert.equal(moveOn(stops, 1, on(), 20000), "end")
})

test("a window that was closed takes the person back to its button", () => {
  assert.equal(moveOn(stops, 2, on("button"), 100), 2)
  assert.equal(moveOn(stops, 2, on("button"), 800), 1)
})

const screen = { width: 1000, height: 800 }
const size = { width: 300, height: 150 }

test("the box never covers the place it explains, when there is room", () => {
  const places = [
    { x: 100, y: 100, width: 200, height: 40 },
    { x: 800, y: 740, width: 150, height: 40 },
    { x: 0, y: 200, width: 500, height: 560 },
  ]
  for (const place of places) {
    const box = placeBox(place, size, screen)
    assert.equal(box.docked, false)
    const apart =
      box.x >= place.x + place.width || box.x + size.width <= place.x || box.y >= place.y + place.height || box.y + size.height <= place.y
    assert.ok(apart, JSON.stringify(box))
    assert.ok(box.x >= 0 && box.x + size.width <= screen.width && box.y >= 0 && box.y + size.height <= screen.height)
  }
})

test("the box goes to the top when the place fills the screen", () => {
  assert.deepEqual(placeBox({ x: 0, y: 0, width: 1000, height: 1600 }, size, screen), { x: 688, y: 12, docked: true })
})

test("steps: finished, next, and not possible yet", () => {
  const steps = GUIDES["kpi-me"].steps
  const rows = stepRows(steps, ["score"], { proof: UI.nothingCounted, add: "hide" })
  assert.deepEqual(
    rows.map((r) => [r.step.id, r.done, r.isNext, r.wait]),
    [["score", true, false, null], ["proof", false, false, UI.nothingCounted], ["reply", false, true, null]]
  )
})

test("a finished step stays in the list, even when it no longer fits", () => {
  const rows = stepRows(GUIDES["kpi-me"].steps, ["add"], { add: "hide" })
  assert.ok(rows.some((r) => r.step.id === "add" && r.done))
})

test("numbers in Bangla", () => {
  assert.equal(digits(10, "BN"), "১০")
  assert.equal(digits(10, "EN"), "10")
})

test("the server knows the same guides and steps", async () => {
  const file = pathToFileURL(resolve(process.cwd(), "../server/src/modules/guide/guide.steps.ts")).href
  const { GUIDE_STEPS } = await import(file)
  assert.deepEqual(Object.fromEntries(Object.entries(GUIDES).map(([id, g]) => [id, g.steps.map((s) => s.id)])), GUIDE_STEPS)
})

test("every guide is written in both languages, in short sentences", () => {
  for (const guide of Object.values(GUIDES)) {
    for (const step of guide.steps) {
      const texts = [step.name, step.about, ...step.stops.flatMap((s) => (s.press ? [s.say, s.press] : [s.say]))]
      for (const text of texts) {
        assert.ok(text.en && /[\u0980-\u09ff]/.test(text.bn), text.en)
        assert.ok(!/[—–]/.test(text.en + text.bn), text.en)
        for (const sentence of text.en.split(/[.?!] /)) assert.ok(sentence.split(" ").length <= 20, sentence)
      }
    }
  }
})
