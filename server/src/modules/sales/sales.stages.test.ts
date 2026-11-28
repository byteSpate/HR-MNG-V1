import { describe, expect, it } from "vitest"
import {
  BEFORE_QUOTE_STAGES, firstStageFor, NETWORKING_STAGES, QUOTED_STAGES, SOFTWARE_STAGES, stageFitsTrack, stagesFor, quoteAskFor,
  NETWORKING_SALES_STAGES, SOFTWARE_SALES_STAGES, salesStagesFor, salesStageFitsTrack, lastSalesStageFor,
  salesStageFitsWork, PAIR_REFUSAL, WRONG_TRACK_SALES_STAGE,
} from "./sales.stages"
import type { OpportunityStage, SalesTrack } from "../../generated/prisma/client"

describe("stages per track", () => {
  it("gives Networking its seven Technical Stages in order", () => {
    expect(NETWORKING_STAGES).toEqual([
      "ON_DECK", "DISCOVERY_QUALIFICATION", "SOLUTIONING", "DEMO_POC",
      "BID_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
    ])
  })

  it("gives Software its seven Technical Stages in order", () => {
    expect(SOFTWARE_STAGES).toEqual([
      "ON_DECK", "REQUIREMENT_GATHERING", "BRD_SRS", "DEMO_POC",
      "PROPOSAL_SUBMISSION", "TECHNICAL_WIN", "TECHNICAL_LOSS",
    ])
    expect(stagesFor("SOFTWARE_DEVELOPMENT")).toBe(SOFTWARE_STAGES)
    expect(stagesFor("NETWORKING")).toBe(NETWORKING_STAGES)
  })

  it("starts both tracks at On Deck", () => {
    expect(firstStageFor("NETWORKING")).toBe("ON_DECK")
    expect(firstStageFor("SOFTWARE_DEVELOPMENT")).toBe("ON_DECK")
  })

  it("says which stage fits which track", () => {
    expect(stageFitsTrack("BRD_SRS", "NETWORKING")).toBe(false)
    expect(stageFitsTrack("SOLUTIONING", "SOFTWARE_DEVELOPMENT")).toBe(false)
    expect(stageFitsTrack("DEMO_POC", "SOFTWARE_DEVELOPMENT")).toBe(true)
    expect(stageFitsTrack("DEMO_POC", "NETWORKING")).toBe(true)
  })

  it("puts an Opportunity in the funnel from the submission stage or Technical Win", () => {
    expect([...QUOTED_STAGES].sort()).toEqual(["BID_SUBMISSION", "PROPOSAL_SUBMISSION", "TECHNICAL_WIN"])
  })
})

describe("when the stage change asks for a quote (owner, 2026-10-13)", () => {
  it("requires Quote 1 on the first move into a quote stage", () => {
    expect(quoteAskFor("BID_SUBMISSION", { offeredOn: null })).toBe("REQUIRED")
    expect(quoteAskFor("PROPOSAL_SUBMISSION", { offeredOn: null })).toBe("REQUIRED")
    expect(quoteAskFor("TECHNICAL_WIN", { offeredOn: null })).toBe("REQUIRED")
  })

  it("asks nothing before the quote stages, at Technical Loss, or once on the Funnel", () => {
    expect(quoteAskFor("DEMO_POC", { offeredOn: null })).toBeNull()
    expect(quoteAskFor("TECHNICAL_LOSS", { offeredOn: null })).toBeNull()
    expect(quoteAskFor("TECHNICAL_WIN", { offeredOn: new Date() })).toBeNull()
  })
})

describe("the stages before the first quote (owner, 2026-11-02)", () => {
  it("is the first four stages of each track, and never Technical Loss", () => {
    expect(BEFORE_QUOTE_STAGES.NETWORKING).toEqual(NETWORKING_STAGES.slice(0, 4))
    expect(BEFORE_QUOTE_STAGES.SOFTWARE_DEVELOPMENT).toEqual(SOFTWARE_STAGES.slice(0, 4))
  })

  it("never holds a stage where an offer has gone out", () => {
    for (const track of ["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const) {
      for (const stage of BEFORE_QUOTE_STAGES[track]) expect(QUOTED_STAGES.has(stage)).toBe(false)
    }
  })
})

describe("sales stages (the customer side)", () => {
  it("gives Networking management's ten names in order", () => {
    expect(NETWORKING_SALES_STAGES).toHaveLength(10)
    expect(NETWORKING_SALES_STAGES[0]).toBe("PENDING_INITIAL_MEETING")
    expect(NETWORKING_SALES_STAGES[4]).toBe("PROJECT_FUNDED_AND_KICKED_OFF")
    expect(NETWORKING_SALES_STAGES[9]).toBe("PURCHASE_ORDER_RECEIVED")
    expect(salesStagesFor("NETWORKING")).toBe(NETWORKING_SALES_STAGES)
  })

  it("gives Software its own ten, sharing only the first", () => {
    expect(SOFTWARE_SALES_STAGES).toHaveLength(10)
    expect(SOFTWARE_SALES_STAGES[0]).toBe("PENDING_INITIAL_MEETING")
    expect(SOFTWARE_SALES_STAGES[9]).toBe("WORK_ORDER_RECEIVED")
    expect(salesStagesFor("SOFTWARE_DEVELOPMENT")).toBe(SOFTWARE_SALES_STAGES)
    const shared = NETWORKING_SALES_STAGES.filter((s) => SOFTWARE_SALES_STAGES.includes(s))
    expect(shared).toEqual(["PENDING_INITIAL_MEETING"])
  })

  it("says which sales stage fits which track", () => {
    expect(salesStageFitsTrack("NEED_UNDERSTOOD", "NETWORKING")).toBe(false)
    expect(salesStageFitsTrack("AWARENESS", "SOFTWARE_DEVELOPMENT")).toBe(false)
    expect(salesStageFitsTrack("PENDING_INITIAL_MEETING", "SOFTWARE_DEVELOPMENT")).toBe(true)
    expect(salesStageFitsTrack("PENDING_INITIAL_MEETING", "NETWORKING")).toBe(true)
  })

  it("names the last stage of each track (used when an Opportunity is Won)", () => {
    expect(lastSalesStageFor("NETWORKING")).toBe("PURCHASE_ORDER_RECEIVED")
    expect(lastSalesStageFor("SOFTWARE_DEVELOPMENT")).toBe("WORK_ORDER_RECEIVED")
  })

  it("refuses with plain words and no em-dash", () => {
    expect(PAIR_REFUSAL).not.toContain("—")
    expect(PAIR_REFUSAL).toMatch(/do not fit/)
    expect(WRONG_TRACK_SALES_STAGE.NETWORKING).not.toContain("—")
    expect(WRONG_TRACK_SALES_STAGE.SOFTWARE_DEVELOPMENT).not.toContain("—")
  })
})

// The spec's rule table, written out again here on purpose: a typo in the
// source table fails against this copy.
const RULES: Record<SalesTrack, [OpportunityStage, number, number][]> = {
  NETWORKING: [
    ["ON_DECK", 1, 4], ["DISCOVERY_QUALIFICATION", 2, 5], ["SOLUTIONING", 2, 7], ["DEMO_POC", 2, 7],
    ["BID_SUBMISSION", 5, 9], ["TECHNICAL_WIN", 5, 10], ["TECHNICAL_LOSS", 1, 9],
  ],
  SOFTWARE_DEVELOPMENT: [
    ["ON_DECK", 1, 4], ["REQUIREMENT_GATHERING", 2, 4], ["BRD_SRS", 2, 7], ["DEMO_POC", 2, 7],
    ["PROPOSAL_SUBMISSION", 2, 9], ["TECHNICAL_WIN", 5, 10], ["TECHNICAL_LOSS", 1, 9],
  ],
}

describe("which sales stages a Technical Stage allows", () => {
  for (const track of ["NETWORKING", "SOFTWARE_DEVELOPMENT"] as const) {
    for (const [work, min, max] of RULES[track]) {
      it(`${track} ${work} allows sales stages ${min} to ${max} only`, () => {
        salesStagesFor(track).forEach((sales, index) => {
          const number = index + 1
          expect(salesStageFitsWork(track, work, sales), `${work} with sales stage ${number}`).toBe(number >= min && number <= max)
        })
      })
    }
  }

  it("refuses a sales stage of the other track", () => {
    expect(salesStageFitsWork("NETWORKING", "SOLUTIONING", "NEED_UNDERSTOOD")).toBe(false)
  })

  it("covers every Technical Stage of both tracks", () => {
    expect(RULES.NETWORKING.map((r) => r[0])).toEqual([...NETWORKING_STAGES])
    expect(RULES.SOFTWARE_DEVELOPMENT.map((r) => r[0])).toEqual([...SOFTWARE_STAGES])
  })
})
