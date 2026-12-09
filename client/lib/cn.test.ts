import { test } from "node:test"
import assert from "node:assert/strict"

import { cn } from "./utils"
import { BIG_SCALE, TYPE_SCALE } from "./design/tokens"

test("cn keeps a named text size next to a text colour", () => {
  assert.equal(cn("text-caption text-on-dark"), "text-caption text-on-dark")
  assert.equal(cn("text-on-dark/60", "text-body-sm"), "text-on-dark/60 text-body-sm")
  assert.equal(cn("text-title-sm font-bold text-ink-muted"), "text-title-sm font-bold text-ink-muted")
})

test("cn knows every named size, so two sizes still replace each other", () => {
  for (const name of [...Object.keys(TYPE_SCALE), ...Object.keys(BIG_SCALE)]) {
    assert.equal(cn(`text-${name} text-ink`), `text-${name} text-ink`, name)
    assert.equal(cn(`text-${name}`, "text-caption"), "text-caption", name)
  }
})

test("two colours still replace each other", () => {
  assert.equal(cn("text-ink text-danger"), "text-danger")
})
