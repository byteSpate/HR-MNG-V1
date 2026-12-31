import assert from "node:assert/strict"
import { mock, test } from "node:test"

import { createIntent } from "./intent"

test("a short rest on a row loads it once, and passing over it does not", () => {
  mock.timers.enable({ apis: ["setTimeout"] })
  const seen: string[] = []
  const intent = createIntent((id) => seen.push(id), 80)
  intent.enter("a")
  mock.timers.tick(40)
  intent.leave()
  mock.timers.tick(200)
  assert.deepEqual(seen, [])
  intent.enter("a")
  intent.enter("b")
  mock.timers.tick(80)
  assert.deepEqual(seen, ["b"])
  mock.timers.reset()
})

test("focus from the keyboard loads at once", () => {
  const seen: string[] = []
  createIntent((id) => seen.push(id), 80).now("a")
  assert.deepEqual(seen, ["a"])
})
