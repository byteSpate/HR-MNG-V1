import { describe, expect, it } from "vitest"

import { dec } from "../../payroll/payroll.money"
import { sharePerPerson } from "./funnel.members"

const NO_TEAMS = new Map<string, null>()
const group = (over: object = {}) => ({ salesAccountId: "a", ownerEmployeeId: "e1", track: "NETWORKING" as const, count: 2, amount: dec("100"), ...over })

describe("the team list's figures for each person", () => {
  it("gives a shared Opportunity to each person once", () => {
    const shared = sharePerPerson([group()], [{ id: "a", ownerEmployeeId: "e1", assigneeIds: ["e2"] }], NO_TEAMS)
    expect(shared.get("e1")).toEqual({ count: 2, amount: dec("100") })
    expect(shared.get("e2")).toEqual({ count: 2, amount: dec("100") })
    expect(shared.has("e3")).toBe(false)
  })

  it("adds up several accounts, and two owners on one account", () => {
    const shared = sharePerPerson(
      [group(), group({ ownerEmployeeId: "e2", count: 1, amount: dec("5") }), group({ salesAccountId: "b", count: 1, amount: null })],
      [{ id: "a", ownerEmployeeId: "e1", assigneeIds: ["e2"] }, { id: "b", ownerEmployeeId: "e1", assigneeIds: [] }],
      NO_TEAMS,
    )
    expect(shared.get("e1")).toEqual({ count: 4, amount: dec("105") })
    expect(shared.get("e2")).toEqual({ count: 3, amount: dec("105") })
  })

  it("has a null amount when nothing is priced, not zero", () => {
    expect(sharePerPerson([group({ amount: null })], [], NO_TEAMS).get("e1")).toEqual({ count: 2, amount: null })
  })

  it("keeps the other team's deals off a person's row, except their own (owner, 2026-12-31)", () => {
    const accounts = [{ id: "a", ownerEmployeeId: "e1", assigneeIds: ["e2", "e3"] }]
    const teams = new Map([["e1", "SOFTWARE_DEVELOPMENT"], ["e2", "NETWORKING"], ["e3", "SOFTWARE_DEVELOPMENT"]] as const)
    const shared = sharePerPerson([group()], accounts, teams)
    expect([...shared.keys()].sort()).toEqual(["e1", "e2"])
  })
})
