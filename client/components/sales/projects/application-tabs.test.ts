import assert from "node:assert/strict"
import test from "node:test"
import { applicationTab } from "./application-tabs"

test("Application links keep old destinations reachable", () => {
  assert.equal(applicationTab("products"), "scope")
  assert.equal(applicationTab("tasks"), "plan")
  assert.equal(applicationTab("status"), "overview")
  assert.equal(applicationTab("details"), "overview")
  for (const tab of ["daily-log", "support", "changes", "plan", "scope", "overview"]) {
    assert.equal(applicationTab(tab), tab)
  }
})
