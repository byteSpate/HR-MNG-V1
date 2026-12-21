import assert from "node:assert/strict"
import test from "node:test"
import { expiryLabel, officeDay, saleHref, wonRowHref } from "./product-delivery"

test("warranty warnings include today and day 30 across a year boundary", () => {
  const today = officeDay(new Date("2026-12-30T18:00:00Z"))
  assert.equal(today, "2026-12-31")
  assert.equal(expiryLabel(null, today), null)
  assert.equal(expiryLabel("2026-12-30", today), "Ended")
  assert.equal(expiryLabel(today, today), "Ends soon")
  assert.equal(expiryLabel("2027-01-30", today), "Ends soon")
  assert.equal(expiryLabel("2027-01-31", today), null)
})

test("Won rows open the project by project id or the product by opportunity id", () => {
  assert.equal(saleHref("opp", "PROJECT", { id: "work" }), "/sales/projects/work")
  assert.equal(saleHref("opp", "PRODUCT", null), "/sales/projects/product/opp")
  assert.equal(saleHref("opp", null, null), null)
  assert.equal(saleHref("opp", "PROJECT", null), null)
})

test("a Not sorted row on Won Projects opens the deal's Project tab", () => {
  assert.equal(wonRowHref("opp", null, null), "/sales/opportunities/opp?tab=project")
  assert.equal(wonRowHref("opp", "PRODUCT", null), "/sales/projects/product/opp")
  assert.equal(wonRowHref("opp", "PROJECT", { id: "work" }), "/sales/projects/work")
})
