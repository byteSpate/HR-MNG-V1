import { describe, expect, it } from "vitest"

import { snapshotFrom } from "./kpi.snapshot"

describe("snapshotFrom", () => {
  it("still opens a score saved when only won deals were kept", () => {
    const snapshot = { lines: [], wins: [{ opportunityId: "o1", serial: "BS-OPP-1", wonOn: "2026-10-15" }] }
    expect(snapshotFrom({ snapshot })).toEqual({
      lines: [],
      evidence: { OPPORTUNITIES_WON: [{ id: "o1", serial: "BS-OPP-1", on: "2026-10-15", counted: true }] },
    })
  })
})
