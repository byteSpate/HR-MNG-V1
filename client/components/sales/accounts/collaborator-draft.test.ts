import assert from "node:assert/strict"
import { test } from "node:test"

import { changesFor, savedMessage } from "./collaborator-draft"

const rahim = { id: "e2", fullName: "Rahim" }

test("a picked person who was not added still counts", () => {
  assert.deepEqual(changesFor({ add: [], remove: [] }, rahim), { add: ["e2"], remove: [] })
})

test("a person picked and added is sent once", () => {
  assert.deepEqual(changesFor({ add: [rahim], remove: [] }, rahim), { add: ["e2"], remove: [] })
})

test("people to remove are sent beside people to add", () => {
  assert.deepEqual(changesFor({ add: [rahim], remove: ["e3"] }, null), { add: ["e2"], remove: ["e3"] })
})

test("no change sends nothing", () => {
  assert.equal(changesFor({ add: [], remove: [] }, null), undefined)
})

test("the message says what happened, by name", () => {
  const none = { added: [], removed: [], requested: [] }
  assert.equal(savedMessage(none), "Saved.")
  assert.equal(savedMessage({ ...none, added: ["Rahim"] }), "Saved. Rahim was added.")
  assert.equal(savedMessage({ ...none, removed: ["Salma"] }), "Saved. Salma was removed.")
  assert.equal(savedMessage({ ...none, requested: ["Karim"] }), "Saved. We asked a Sales Admin to remove Karim.")
  assert.equal(
    savedMessage({ added: ["Rahim", "Salma"], removed: [], requested: ["Karim"] }),
    "Saved. Rahim and Salma were added. We asked a Sales Admin to remove Karim."
  )
  assert.equal(savedMessage({ ...none, added: ["Rahim", "Salma", "Nasir"] }), "Saved. Rahim, Salma and Nasir were added.")
})
