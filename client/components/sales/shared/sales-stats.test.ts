import assert from "node:assert/strict"
import test from "node:test"

import { taskStats } from "./sales-stats"

test("counts pending, overdue, due-today and Project tasks, and ignores done and cancelled ones", () => {
  const stats = taskStats(
    [
      { status: "PENDING", dueOn: "2026-09-29", overdue: false, origin: "SELF" },
      { status: "PENDING", dueOn: "2026-09-20", overdue: true, origin: "PROJECT" },
      { status: "PENDING", dueOn: "2026-10-05", overdue: false, origin: "PROJECT" },
      { status: "DONE", dueOn: "2026-09-29", overdue: false, origin: "PROJECT" },
      { status: "CANCELLED", dueOn: "2026-09-29", overdue: false, origin: "PROJECT" },
    ],
    "2026-09-29",
  )
  assert.deepEqual(stats, { pending: 3, overdue: 1, dueToday: 1, done: 1, fromProject: 2 })
})
