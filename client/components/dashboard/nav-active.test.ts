import assert from "node:assert/strict"
import test from "node:test"

import { isInside } from "./nav-active"

test("a page belongs to its own link and to the links above it", () => {
  assert.equal(isInside("/hr/attendance", "/hr/attendance", "/hr"), true)
  assert.equal(isInside("/hr/attendance/monthly", "/hr/attendance", "/hr"), true)
  assert.equal(isInside("/hr/attendance-old", "/hr/attendance", "/hr"), false)
})

test("the first page of a menu holds only itself, or it would hold every page", () => {
  assert.equal(isInside("/sales", "/sales", "/sales"), true)
  assert.equal(isInside("/sales/accounts", "/sales", "/sales"), false)
})
