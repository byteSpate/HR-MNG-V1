import { describe, expect, it, vi } from "vitest"

vi.mock("../../../config/env", () => ({ env: { APP_TIMEZONE: "Asia/Dhaka" } }))

import { composeFunnel, summariseLines } from "./funnel.rows"
import type { FunnelCloseChange, FunnelCommentInput, FunnelDealInput, FunnelLineInput } from "./funnel.types"

const day = (value: string) => new Date(`${value}T00:00:00.000Z`)

const line = (over: Partial<FunnelLineInput> = {}): FunnelLineInput => ({
  product: "Switch",
  oemBrand: "Cisco",
  model: "C9300",
  quantity: 4,
  order: 0,
  ...over,
})

const deal = (over: Partial<FunnelDealInput> = {}): FunnelDealInput => ({
  id: "opp-1",
  serial: "BS-OPP-00001",
  salesAccountId: "acc-1",
  accountName: "Example Bank",
  name: "Campus core refresh",
  useCase: "Campus core switching",
  offeredOn: day("2026-09-05"),
  amount: "35536.00",
  status: "ONGOING",
  stage: "BID_SUBMISSION",
  salesStage: null,
  expectedCloseDate: day("2026-10-15"),
  lostToPartner: null,
  lostToAmount: null,
  lostToProduct: null,
  nextStep: "Chase the CFO",
  lines: [line()],
  ownerName: "Rahim Uddin",
  quotes: [],
  ...over,
})

const SUMMARY = {
  quarterLabel: "Q4 2026", target: null, won: "0.00", gap: null, openQuoted: null,
  coverage: null, targetMet: false, quoteMissingCount: 0,
}

const GROUP = { count: 0, value: null, unpricedCount: 0 }
const FORECAST = { PIPELINE: GROUP, BEST_CASE: GROUP, COMMIT: GROUP, NOT_SET: GROUP }

const grid = (
  over: {
    deals?: FunnelDealInput[]
    comments?: FunnelCommentInput[]
    closeChanges?: FunnelCloseChange[]
  } = {}
) =>
  composeFunnel({
    employeeId: "emp-1",
    employeeName: "Rahim Uddin",
    deals: over.deals ?? [deal()],
    comments: over.comments ?? [],
    closeChanges: over.closeChanges ?? [],
    today: day("2026-10-13"),
    summary: SUMMARY,
    forecastTotals: FORECAST,
  })

describe("summariseLines", () => {
  it("shows the value when there is one line", () => {
    expect(summariseLines([line()], "oemBrand")).toBe("Cisco")
  })

  it("shows the first and a count when there are several", () => {
    const lines = [line(), line({ oemBrand: "Juniper", order: 1 }), line({ oemBrand: "HPE", order: 2 })]
    expect(summariseLines(lines, "oemBrand")).toBe("Cisco +2 more")
  })

  it("is empty when there are no lines at all", () => {
    // Not a dash and not "n/a": the sheet leaves the cell blank, so this does.
    expect(summariseLines([], "oemBrand")).toBe("")
  })

  it("is empty when the only line leaves the field blank", () => {
    expect(summariseLines([line({ oemBrand: null })], "oemBrand")).toBe("")
  })

  it("still counts the others when the first line's field is blank", () => {
    // The count is about how many lines exist, not how many carry a value.
    // Saying "+1 more" beside a blank first cell is honest; hiding it is not.
    const lines = [line({ oemBrand: null }), line({ oemBrand: "Juniper", order: 1 })]
    expect(summariseLines(lines, "oemBrand")).toBe("+1 more")
  })

  it("reads lines in their stored order, not the order they arrive", () => {
    const lines = [line({ oemBrand: "Juniper", order: 2 }), line({ oemBrand: "Cisco", order: 0 })]
    expect(summariseLines(lines, "oemBrand")).toBe("Cisco +1 more")
  })

  it("prints a quantity as a number and a missing one as blank", () => {
    expect(summariseLines([line({ quantity: 4 })], "quantity")).toBe("4")
    expect(summariseLines([line({ quantity: null })], "quantity")).toBe("")
  })
})

describe("composeFunnel: the grid", () => {
  it("numbers rows by screen position, in the order the database chose", () => {
    const result = grid({
      deals: [
        deal({ id: "new", serial: "BS-OPP-00002", offeredOn: day("2026-09-05") }),
        deal({ id: "old", serial: "BS-OPP-00001", offeredOn: day("2026-08-01") }),
      ],
    })
    expect(result.rows.map((r) => r.opportunityId)).toEqual(["new", "old"])
    // S/N is position, so it reads 1 then 2 whatever the deals' own serials say.
    expect(result.rows.map((r) => r.serialNo)).toEqual([1, 2])
    expect(result.rows.map((r) => r.serial)).toEqual(["BS-OPP-00002", "BS-OPP-00001"])
  })

  it("never re-sorts what the database already ordered", () => {
    // Oldest offer first, which is what an ascending date sort asks for. The
    // composer used to put newest first regardless, which silently defeated
    // every sort the grid offers.
    const ascending = grid({
      deals: [
        deal({ id: "a", offeredOn: day("2026-08-01") }),
        deal({ id: "b", offeredOn: day("2026-08-15") }),
        deal({ id: "c", offeredOn: day("2026-09-05") }),
      ],
    })
    expect(ascending.rows.map((r) => r.opportunityId)).toEqual(["a", "b", "c"])
    expect(ascending.rows.map((r) => r.serialNo)).toEqual([1, 2, 3])

    // Sorted by amount, so the offer dates are in no order at all.
    const byAmount = grid({
      deals: [
        deal({ id: "low", amount: "10.00", offeredOn: day("2026-08-01") }),
        deal({ id: "high", amount: "90.00", offeredOn: day("2026-09-05") }),
        deal({ id: "mid", amount: "50.00", offeredOn: day("2026-07-01") }),
      ],
    })
    expect(byAmount.rows.map((r) => r.opportunityId)).toEqual(["low", "high", "mid"])
  })

  it("keeps the business heading but carries the real field", () => {
    expect(grid().rows[0].projectName).toBe("Campus core refresh")
  })

  it("prints a closing date as month and year, and keeps the raw value to edit", () => {
    const row = grid().rows[0]
    expect(row.closingDateLabel).toBe("Oct 2026")
    expect(row.closingDate).toBe("2026-10-15")
  })

  it("leaves the closing cell blank when there is no date", () => {
    const row = grid({ deals: [deal({ expectedCloseDate: null })] }).rows[0]
    expect(row.closingDateLabel).toBe("")
    expect(row.closingDate).toBeNull()
  })

  it("carries the lost-to block through as strings", () => {
    const row = grid({
      deals: [
        deal({
          status: "LOST",
          lostToPartner: "Example Partner Ltd",
          lostToAmount: "31000.00",
          lostToProduct: "Competitor model X",
        }),
      ],
    }).rows[0]
    expect(row.lostTo).toEqual({
      partner: "Example Partner Ltd",
      amount: "31000.00",
      product: "Competitor model X",
    })
  })

  it("leaves the lost-to block empty on a deal nobody lost", () => {
    expect(grid().rows[0].lostTo).toEqual({ partner: null, amount: null, product: null })
  })
})

describe("composeFunnel: the derived offer line", () => {
  it("names the product and the offer date", () => {
    expect(grid().rows[0].offerLine).toBe("We have offered Switch on Sep 5, 2026")
  })

  it("counts the other products rather than listing them all", () => {
    const row = grid({
      deals: [deal({ lines: [line(), line({ product: "Firewall", order: 1 })] })],
    }).rows[0]
    expect(row.offerLine).toBe("We have offered Switch +1 more on Sep 5, 2026")
  })

  it("says nothing when there is no offer date", () => {
    // A deal with no offer date is not in the funnel at all, but the composer
    // must not invent a sentence if one ever reaches it.
    expect(grid({ deals: [deal({ offeredOn: null })] }).rows[0].offerLine).toBeNull()
  })

  it("says nothing when there is no product to name", () => {
    expect(grid({ deals: [deal({ lines: [] })] }).rows[0].offerLine).toBeNull()
  })
})

describe("composeFunnel: remarks are the deal's own comments", () => {
  const comment = (over: Partial<FunnelCommentInput> = {}): FunnelCommentInput => ({
    id: "c-1",
    entityId: "opp-1",
    kind: "GENERAL",
    body: "Customer asked for a revised price",
    authorName: "Rahim Uddin",
    createdAt: new Date("2026-09-08T10:00:00.000Z"),
    funnelMeetingId: null,
    ...over,
  })

  it("attaches a deal's comments to its own row, newest first", () => {
    const row = grid({
      comments: [
        comment({ id: "older", createdAt: new Date("2026-09-06T10:00:00.000Z") }),
        comment({ id: "newer", createdAt: new Date("2026-09-09T10:00:00.000Z") }),
      ],
    }).rows[0]
    expect(row.remarks.map((r) => r.id)).toEqual(["newer", "older"])
  })

  it("does not put one deal's comments on another deal's row", () => {
    const result = grid({
      deals: [deal({ id: "opp-1" }), deal({ id: "opp-2", serial: "BS-OPP-00002" })],
      comments: [comment({ entityId: "opp-2" })],
    })
    const byId = Object.fromEntries(result.rows.map((r) => [r.opportunityId, r]))
    expect(byId["opp-2"].remarks).toHaveLength(1)
    expect(byId["opp-1"].remarks).toHaveLength(0)
  })

  it("keeps which meeting a management note was written in", () => {
    const row = grid({
      comments: [comment({ kind: "MANAGEMENT_NOTE", funnelMeetingId: "fm-1" })],
    }).rows[0]
    expect(row.remarks[0].kind).toBe("MANAGEMENT_NOTE")
    expect(row.remarks[0].funnelMeetingId).toBe("fm-1")
  })
})

describe("composeFunnel: the slipped closing date", () => {
  const slip = (over: Partial<FunnelCloseChange> = {}): FunnelCloseChange => ({
    entityId: "opp-1",
    from: day("2026-09-30"),
    to: day("2026-10-15"),
    changedAt: new Date("2026-09-10T10:00:00.000Z"),
    ...over,
  })

  it("marks a deal whose closing date was pushed later", () => {
    const row = grid({ closeChanges: [slip()] }).rows[0]
    expect(row.closingDateSlipped).toBe(true)
    expect(row.previousClosingDate).toBe("2026-09-30")
  })

  it("does not mark a date that was brought forward", () => {
    // Closing early is good news. Marking it would teach people the mark
    // means nothing.
    const row = grid({
      closeChanges: [slip({ from: day("2026-11-30"), to: day("2026-10-15") })],
    }).rows[0]
    expect(row.closingDateSlipped).toBe(false)
  })

  it("does not mark the first time a date is set", () => {
    // Null to a date is filling a blank, not slipping.
    expect(grid({ closeChanges: [slip({ from: null })] }).rows[0].closingDateSlipped).toBe(false)
  })

  it("judges on the latest change, not the first", () => {
    const row = grid({
      closeChanges: [
        slip({ changedAt: new Date("2026-09-01T10:00:00.000Z") }),
        slip({
          from: day("2026-10-15"),
          to: day("2026-10-01"),
          changedAt: new Date("2026-09-12T10:00:00.000Z"),
        }),
      ],
    }).rows[0]
    // The most recent move brought it forward, so the row is not marked.
    expect(row.closingDateSlipped).toBe(false)
  })

  it("is quiet when the audit log says nothing about this deal", () => {
    const row = grid({ closeChanges: [slip({ entityId: "someone-else" })] }).rows[0]
    expect(row.closingDateSlipped).toBe(false)
    expect(row.previousClosingDate).toBeNull()
  })
})

describe("composeFunnel: two totals, both labelled", () => {
  it("counts every row in Quoted and only the live ones in Still open", () => {
    const result = grid({
      deals: [
        deal({ id: "a", amount: "100.00", status: "ONGOING" }),
        deal({ id: "b", amount: "50.00", status: "WON" }),
        deal({ id: "c", amount: "25.00", status: "LOST" }),
        deal({ id: "d", amount: "10.00", status: "CANCELLED" }),
      ],
    })
    expect(result.totals.quoted).toBe("185.00")
    expect(result.totals.quotedCount).toBe(4)
    // Only Lost and Cancelled drop out of Still open.
    expect(result.totals.stillOpen).toBe("150.00")
    expect(result.totals.stillOpenCount).toBe(2)
  })

  it("says how many deals carry no price rather than treating them as zero", () => {
    const result = grid({
      deals: [deal({ id: "a", amount: "100.00" }), deal({ id: "b", amount: null })],
    })
    expect(result.totals.quoted).toBe("100.00")
    expect(result.totals.unpricedCount).toBe(1)
  })

  it("gives no figure, not zero, for a view with nothing priced in it", () => {
    const empty = grid({ deals: [] })
    expect(empty.totals.quoted).toBeNull()
    expect(empty.totals.stillOpen).toBeNull()
    expect(empty.totals.quotedCount).toBe(0)
    expect(empty.rows).toEqual([])

    const unpriced = grid({ deals: [deal({ amount: null })] })
    expect(unpriced.totals.quoted).toBeNull()
    expect(unpriced.totals.quotedCount).toBe(1)
    expect(unpriced.totals.unpricedCount).toBe(1)
  })

  it("uses the totals it is handed when the rows are only the first page of the view", () => {
    const totals = {
      quoted: "9000.00",
      quotedCount: 300,
      stillOpen: "7000.00",
      stillOpenCount: 250,
      unpricedCount: 4,
    }
    const result = composeFunnel({
      employeeId: "emp-1",
      employeeName: "Rahim Uddin",
      deals: [deal()],
      comments: [],
      closeChanges: [],
      today: day("2026-10-13"),
      summary: SUMMARY,
      forecastTotals: FORECAST,
      totals,
      truncated: true,
    })
    expect(result.totals).toEqual(totals)
    expect(result.truncated).toBe(true)
    expect(grid().truncated).toBe(false)
  })

  it("carries every product line for the row detail, in stored order", () => {
    const result = grid({
      deals: [
        deal({
          lines: [
            line({ product: "Firewall", oemBrand: "Fortinet", model: "FG-100F", quantity: 2, order: 1 }),
            line({ product: "Switch", oemBrand: "Cisco", model: "C9300", quantity: 4, order: 0 }),
          ],
        }),
      ],
    })
    expect(result.rows[0].lines).toEqual([
      { product: "Switch", brand: "Cisco", model: "C9300", quantity: 4 },
      { product: "Firewall", brand: "Fortinet", model: "FG-100F", quantity: 2 },
    ])
    expect(result.rows[0].lineCount).toBe(2)
  })

  it("carries the person the grid belongs to", () => {
    const result = grid()
    expect(result.employeeId).toBe("emp-1")
    expect(result.employeeName).toBe("Rahim Uddin")
  })
})

describe("quotes, quarter and days on a row (owner, 2026-10-13)", () => {
  const q = (id: string, amount: string, on: string) => ({
    id, amount, quotedOn: day(on), reference: id === "q-2" ? "BS-Q-0012" : null, note: null, stage: "BID_SUBMISSION" as const,
  })

  it("shows the latest quote, every quote, and how many times the quote changed", () => {
    const row = grid({ deals: [deal({ quotes: [q("q-2", "1150000.00", "2026-10-08"), q("q-1", "1200000.00", "2026-10-03")] })] }).rows[0]
    expect(row.latestQuote).toEqual({ amount: "1150000.00", quotedOn: "2026-10-08", reference: "BS-Q-0012" })
    expect(row.quotes.map((x) => x.id)).toEqual(["q-2", "q-1"])
    expect(row).toMatchObject({ quoteCount: 2, quoteChanges: 1, quoteMissing: false })
  })

  it("marks a row with no quote as Quote missing", () => {
    expect(grid().rows[0]).toMatchObject({ latestQuote: null, quoteCount: 0, quoteChanges: 0, quoteMissing: true })
  })

  it("puts the row in the quarter of its closing date, and says how many days are left", () => {
    expect(grid().rows[0]).toMatchObject({ quarterLabel: "Q4 2026", daysLeft: 2 })
    expect(grid({ deals: [deal({ expectedCloseDate: day("2026-10-08") })] }).rows[0].daysLeft).toBe(-5)
    expect(grid({ deals: [deal({ expectedCloseDate: null })] }).rows[0]).toMatchObject({ quarterLabel: null, daysLeft: null })
  })

  it("counts days since the latest quote, or since the Funnel date when there is none", () => {
    expect(grid({ deals: [deal({ quotes: [q("q-1", "5.00", "2026-10-03")] })] }).rows[0].daysSinceQuoted).toBe(10)
    expect(grid().rows[0].daysSinceQuoted).toBe(38)
  })

  it("names the owner and passes the strip through", () => {
    const g = grid()
    expect(g.rows[0].ownerName).toBe("Rahim Uddin")
    expect(g.summary).toEqual(SUMMARY)
  })
})

describe("composeFunnel: the sales stage", () => {
  it("carries the customer-side stage next to the Technical Stage", () => {
    const row = grid({ deals: [deal({ salesStage: "SOLUTION_FRONT_RUNNER" })] }).rows[0]
    expect(row.stage).toBe("BID_SUBMISSION")
    expect(row.salesStage).toBe("SOLUTION_FRONT_RUNNER")
  })

  it("keeps null for an Opportunity that has none, and never invents one", () => {
    expect(grid().rows[0].salesStage).toBeNull()
  })
})
