import assert from "node:assert/strict"
import { test } from "node:test"

import type { HeatmapOverviewProduct, PaymentRow, SalesActionRow } from "./api/types"
import { byGroup, daysLate, gapText, lakh, lateBuckets, shareOf, workToDo } from "./sales-overview"

test("money reads in lakh, and a small amount in full", () => {
  assert.equal(lakh("15000000.00"), "৳150 lakh")
  assert.equal(lakh("1234567.00"), "৳12.35 lakh")
  assert.equal(lakh("1234567.00", 5), "৳12.34567 lakh")
  assert.equal(lakh("85000.00"), "৳85,000")
  assert.equal(lakh("0.00"), "৳0")
})

test("the gap says over, to go or on target", () => {
  assert.equal(gapText("8000000", "5000000"), "৳30 lakh over")
  assert.equal(gapText("5000000", "8000000"), "৳30 lakh to go")
  assert.equal(gapText("5000000", "5000000"), "on target")
})

test("a share never leaves the bar and never divides by nothing", () => {
  assert.equal(shareOf(5, 10), 50)
  assert.equal(shareOf(15, 10), 100)
  assert.equal(shareOf(5, 0), 0)
})

test("the work to do is most urgent first, and lines with nothing are apart", () => {
  const row = (key: string, count: number, tone = "yellow") => ({ key, count, tone }) as SalesActionRow
  const { todo, clear } = workToDo([
    row("meetings", 4, "neutral"), row("tasks", 2), row("minutes", 0, "green"), row("funnel", 3), row("closing", 8), row("new-line", 1),
    // Information only: an empty funnel is not good news.
    row("empty-funnel", 0, "neutral"),
  ])
  assert.deepEqual(todo.map((r) => r.key), ["closing", "tasks", "funnel", "new-line", "meetings"])
  assert.deepEqual(clear.map((r) => r.key), ["minutes"])
})

test("late money is counted from the due day, and the due day itself is not late", () => {
  const invoice = (dueDate: string, balance: string) => ({ dueDate, balance }) as PaymentRow
  assert.equal(daysLate("2026-12-27", "2026-12-27"), 0)
  assert.equal(daysLate("2026-12-26", "2026-12-27"), 1)
  const buckets = lateBuckets(
    [invoice("2026-12-27", "100"), invoice("2026-11-27", "10"), invoice("2026-11-26", "20"), invoice("2026-10-27", "1.50"), invoice("2026-01-01", "2.25")],
    "2026-12-27",
  )
  assert.deepEqual(buckets.map((b) => [b.rows.length, b.balance]), [[1, 100], [1, 10], [1, 20], [2, 3.75]])
})

test("products keep their order inside their group, and the group adds them up", () => {
  const product = (id: string, groupTitle: string, green: number, red: number, notChecked: number) =>
    ({ id, groupTitle, green, red, notChecked }) as HeatmapOverviewProduct
  const groups = byGroup([product("a", "Network", 1, 2, 0), product("b", "Servers", 0, 0, 3), product("c", "Network", 2, 0, 1)])
  assert.deepEqual(groups.map((g) => [g.title, g.green, g.red, g.notChecked, g.products.map((p) => p.id).join()]), [
    ["Network", 3, 2, 1, "a,c"], ["Servers", 0, 0, 3, "b"],
  ])
})
