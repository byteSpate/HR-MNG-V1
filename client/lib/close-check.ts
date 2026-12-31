import type { OpportunityOverview, OpportunitySummary, SalesTargetQuarter } from "@/lib/api/types"

export interface CloseCheck {
  key: "quote" | "supplier" | "margin" | "people"
  ready: boolean
  /** What it says when ready, and when not. */
  text: string
  /** Where to fix it. */
  fix?: { label: string; tab?: "products"; account?: true }
}

/**
 * "Before you close": what a person usually wants in place before an
 * Opportunity is marked Won (owner, 2026-12-31). Every line is read from the
 * Opportunity itself. It is a reminder; the server decides what is refused.
 */
export function closeChecks(deal: OpportunitySummary, people: OpportunityOverview["people"] | undefined): CloseCheck[] {
  const checks: CloseCheck[] = []
  const quoted = deal.quotes.length > 0
  checks.push({ key: "quote", ready: quoted, text: quoted ? "A quote is saved" : "No quote yet", ...(quoted ? {} : { fix: { label: "Open Products", tab: "products" as const } }) })
  // A Software Opportunity's modules are our own work: nothing is bought, so there is no supplier.
  if (deal.track === "NETWORKING") {
    const without = deal.lines.filter((line) => !line.supplier).length
    const supplied = deal.lines.length > 0 && without === 0
    checks.push({
      key: "supplier",
      ready: supplied,
      text: supplied ? "Every product has a supplier" : deal.lines.length === 0 ? "No products added yet" : `${without} ${without === 1 ? "product has" : "products have"} no supplier`,
      ...(supplied ? {} : { fix: { label: "Open Products", tab: "products" as const } }),
    })
    const margined = deal.lines.length > 0 && deal.unmarginedLineCount === 0
    checks.push({ key: "margin", ready: margined, text: margined ? "Every product has a margin" : "Margin is not set on every product", ...(margined ? {} : { fix: { label: "Open Products", tab: "products" as const } }) })
  }
  if (people) {
    const gaps = [people.champion ? null : "Champion", people.economicBuyer ? null : "Economic Buyer"].filter(Boolean)
    checks.push({ key: "people", ready: gaps.length === 0, text: gaps.length === 0 ? "The Champion and the Economic Buyer are known" : `No ${gaps.join(" or ")} marked on the account`, ...(gaps.length === 0 ? {} : { fix: { label: "Open contacts", account: true as const } }) })
  }
  return checks
}

/** The quarter's target in whole percent, before and after this win. Null when there is nothing honest to draw. */
export function targetEffect(quarter: Pick<SalesTargetQuarter, "target" | "valueWon">, amount: string | null): { now: number; after: number } | null {
  const target = Number(quarter.target ?? 0)
  if (!(target > 0) || amount === null) return null
  const won = Number(quarter.valueWon)
  const percent = (value: number) => Math.round((value * 100) / target)
  return { now: percent(won), after: percent(won + Number(amount)) }
}
