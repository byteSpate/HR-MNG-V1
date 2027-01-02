import assert from "node:assert/strict"
import test from "node:test"

import { contextFrom } from "./add-context"

const ID = "11111111-1111-4111-8111-111111111111"

test("the open page says what the work is about", () => {
  assert.deepEqual(contextFrom(`/sales/accounts/${ID}`), { accountId: ID })
  assert.deepEqual(contextFrom(`/sales/opportunities/${ID}`), { opportunityId: ID })
  assert.deepEqual(contextFrom(`/sales/opportunities/${ID}/anything`), { opportunityId: ID })
})

test("a list, or another page, fills in nothing", () => {
  for (const path of ["/sales/accounts", "/sales/my-accounts", "/sales/opportunities", "/sales/opportunities/before-quotation", `/sales/meetings/minutes/${ID}`, "/sales"]) {
    assert.deepEqual(contextFrom(path), {}, path)
  }
})
