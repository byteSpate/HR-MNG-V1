import assert from "node:assert/strict"
import test from "node:test"

import { navGroups } from "./nav-config"

const overview = (canTeam: boolean, isAdmin: boolean) =>
  navGroups({ canOwnAccounts: true, canTeam, isAdmin })[0].items[0].children!.map((child) => child.label)

test("the Overview menu shows only the pages a person can use", () => {
  assert.deepEqual(overview(false, false), ["Summary", "What needs doing", "Targets", "Heatmap"])
  assert.deepEqual(overview(true, false), ["Summary", "What needs doing", "Targets", "Team", "Heatmap"])
  assert.deepEqual(overview(true, true), ["Summary", "What needs doing", "Targets", "Team", "Heatmap", "Payments"])
})
