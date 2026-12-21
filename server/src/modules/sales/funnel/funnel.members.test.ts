import { describe, expect, it } from "vitest"

import { dec } from "../../payroll/payroll.money"
import { funnelMembership, sharePerPerson } from "./funnel.members"

const group = (over: object = {}) => ({ salesAccountId: "a", ownerEmployeeId: "e1", count: 2, amount: dec("100"), ...over })

describe("whose Funnel an Opportunity is in (owner, 2026-12-20)", () => {
  it("is the Opportunity Owner's, the account Owner's and every collaborator's", () => {
    expect(funnelMembership("e2")).toEqual({
      OR: [
        { ownerEmployeeId: "e2" },
        { salesAccount: { OR: [{ ownerEmployeeId: "e2" }, { assignments: { some: { employeeId: "e2" } } }] } },
      ],
    })
  })
})

describe("the team list's figures for each person", () => {
  it("gives a shared Opportunity to each person once", () => {
    const shared = sharePerPerson([group()], [{ id: "a", ownerEmployeeId: "e1", assigneeIds: ["e2"] }])
    expect(shared.get("e1")).toEqual({ count: 2, amount: dec("100") })
    expect(shared.get("e2")).toEqual({ count: 2, amount: dec("100") })
    expect(shared.has("e3")).toBe(false)
  })

  it("adds up several accounts, and two owners on one account", () => {
    const shared = sharePerPerson(
      [group(), group({ ownerEmployeeId: "e2", count: 1, amount: dec("5") }), group({ salesAccountId: "b", count: 1, amount: null })],
      [{ id: "a", ownerEmployeeId: "e1", assigneeIds: ["e2"] }, { id: "b", ownerEmployeeId: "e1", assigneeIds: [] }],
    )
    expect(shared.get("e1")).toEqual({ count: 4, amount: dec("105") })
    expect(shared.get("e2")).toEqual({ count: 3, amount: dec("105") })
  })

  it("has a null amount when nothing is priced, not zero", () => {
    expect(sharePerPerson([group({ amount: null })], []).get("e1")).toEqual({ count: 2, amount: null })
  })
})
