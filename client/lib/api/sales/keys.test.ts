import assert from "node:assert/strict"
import { test } from "node:test"

import { QueryClient } from "@tanstack/react-query"

import { funnelKeys } from "./funnel-keys"
import { invalidateOpportunity, opportunityWriteKeys, planWriteKeys, salesKeys } from "./keys"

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

test("one change on an Opportunity, or to a task, refreshes every page that shows it", async () => {
  const shown = [
    salesKeys.opportunity("o1"),
    salesKeys.opportunityPages({}),
    salesKeys.opportunitySummary({}),
    salesKeys.tasks({ mine: true }),
    salesKeys.accountChallenges("a1"),
    salesKeys.accountTimeline("a1"),
    salesKeys.dashboard("actions"),
    funnelKeys.grid({}),
    funnelKeys.team(),
    funnelKeys.takeOuts("e1", "o1"),
  ]
  const ways: ((client: QueryClient) => unknown)[] = [
    invalidateOpportunity,
    (client) => Promise.all(planWriteKeys().map((queryKey) => client.invalidateQueries({ queryKey }))),
  ]
  for (const change of ways) {
    const client = new QueryClient()
    for (const key of shown) client.setQueryData(key, {})
    await change(client)
    for (const key of shown) assert.equal(client.getQueryState(key)?.isInvalidated, true, JSON.stringify(key))
  }
})
