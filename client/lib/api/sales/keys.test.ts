import assert from "node:assert/strict"
import { test } from "node:test"

import { QueryClient } from "@tanstack/react-query"

import { opportunityWriteKeys, salesKeys } from "./keys"

test("a change to one Opportunity makes the lists and numbers around it stale", async () => {
  const client = new QueryClient()
  const keys = [
    salesKeys.opportunityPages({ status: "ONGOING" }),
    salesKeys.opportunitySummary({ status: "ONGOING" }),
    salesKeys.opportunities({ salesAccountId: "a1" }),
    salesKeys.opportunityOverview("o1"),
    salesKeys.stageDates("o1"),
    salesKeys.accountOverview("a1"),
    salesKeys.accountFacts("all"),
  ]
  for (const key of keys) client.setQueryData(key, {})
  for (const key of opportunityWriteKeys()) await client.invalidateQueries({ queryKey: key })
  for (const key of keys) assert.equal(client.getQueryState(key)?.isInvalidated, true, JSON.stringify(key))
})
