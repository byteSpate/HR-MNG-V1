import { resolveNames } from "../accounts/history.present"
import { dec, sum, toMoneyString, type Money } from "../../payroll/payroll.money"
import { forecastOf } from "../sales.forecast"
import { linesMargin, marginAmount } from "../sales.margin"
import type { OpportunityLineSummary, OpportunitySummary } from "../sales.types"

const moneyOrNull = (value: Money | null) => (value === null ? null : toMoneyString(value))

export function deliveryNames(lines: { deliveredBy: string | null }[]) {
  return resolveNames(lines.filter((line) => line.deliveredBy).map(({ deliveredBy }) => ({
    before: null, after: null, changedBy: deliveredBy,
  })))
}

export function presentLine(row: any, names?: Map<string, string>): OpportunityLineSummary {
  return {
    deliveredOn: row.deliveredOn?.toISOString().slice(0, 10) ?? null,
    deliveredByName: names?.get(row.deliveredBy) ?? null,
    warrantyEndsOn: row.warrantyEndsOn?.toISOString().slice(0, 10) ?? null,
    id: row.id, opportunityId: row.opportunityId, product: row.product,
    oemBrand: row.oemBrand ?? null, model: row.model ?? null, partNo: row.partNo ?? null, quantity: row.quantity ?? null,
    unitValue: row.unitValue == null ? null : toMoneyString(dec(row.unitValue)),
    lineValue: row.lineValue == null ? null : toMoneyString(dec(row.lineValue)),
    marginPercent: row.marginPercent == null ? null : dec(row.marginPercent).toFixed(2),
    // Worked out here, never stored, so it follows the Total price. Null when
    // the price or the percentage is missing: "no margin yet", never ৳0.
    marginAmount: moneyOrNull(marginAmount(row.lineValue, row.marginPercent)),
    description: row.description ?? null, order: row.order,
    supplier: row.supplier ? { id: row.supplier.id, name: row.supplier.name } : null,
    createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  }
}

export function presentOpportunity(row: any, canManage = true, names?: Map<string, string>): OpportunitySummary {
  const rows = row.lines ?? []
  const priced = rows.filter((line: any) => line.lineValue != null)
  const total = sum(priced.map((line: any) => dec(line.lineValue)))
  const amount = row.amount == null ? null : dec(row.amount)
  const margin = linesMargin(rows)
  return {
    id: row.id, serial: row.serial, salesAccountId: row.salesAccountId,
    salesAccountName: row.salesAccount?.name ?? "", name: row.name, track: row.track,
    amount: amount ? toMoneyString(amount) : null, currency: row.currency,
    // The deal's margin is its products' margins, worked out here and never
    // stored. Null when no product carries one: "no margin yet", never ৳0.
    marginAmount: margin.value,
    unmarginedLineCount: margin.missing,
    expectedCloseDate: row.expectedCloseDate?.toISOString().slice(0, 10) ?? null,
    expectedQuoteOn: row.expectedQuoteOn?.toISOString().slice(0, 10) ?? null,
    // Set once the quotation or proposal goes out: the Opportunity is then in the funnel.
    offeredOn: row.offeredOn?.toISOString().slice(0, 10) ?? null,
    oemAccountManager: row.oemAccountManager ?? null, status: row.status, saleType: row.saleType ?? null,
    statusReason: row.statusReason ?? null, closedAt: row.closedAt?.toISOString() ?? null,
    stage: row.stage, stageChangedAt: row.stageChangedAt.toISOString(),
    // Where the customer is in buying. Null until somebody sets it (spec 2026-11-05).
    salesStage: row.salesStage ?? null,
    forecast: forecastOf(row.salesStage ?? null, row.status),
    nextStep: row.nextStep ?? null,
    nextStepDueOn: row.nextStepDueOn?.toISOString().slice(0, 10) ?? null,
    // What the customer needs. Null challenge: words with no challenge on the account behind them.
    need: row.useCase ? { text: row.useCase, challengeId: row.needChallengeId ?? null } : null,
    // Null for a step saved before it was a task, and when there is no step.
    nextStepTask: row.nextStep && row.nextStepTask?.status === "PENDING" && !row.nextStepTask.deletedAt
      ? { id: row.nextStepTask.id, personName: row.nextStepTask.assignedTo?.fullName ?? "" } : null,
    // The weekly report Application column, answered on the deal (§26.9).
    softwareNeeded: row.softwareNeeded ?? null,
    ownerEmployeeId: row.ownerEmployeeId, ownerName: row.owner?.fullName ?? "",
    wonByEmployeeId: row.wonByEmployeeId ?? null,
    lastActivityAt: row.lastActivityAt.toISOString(), createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(), lines: rows.map((line: unknown) => presentLine(line, names)),
    // The Project started from this Opportunity, or null. Its money stays on
    // the Opportunity, so this is a link and nothing more.
    project: row.project ? { id: row.project.id, serial: row.project.serial, name: row.project.name, status: row.project.status } : null,
    // The Hand-over link (spec §2.5). One side is always null: a pair cannot
    // be handed over twice, and the index says so.
    handedOverFrom: row.handedOverFrom ?? null,
    handedOverTo: row.handedOverTo ?? null,
    // Every price we sent, newest first (owner, 2026-10-13). Once there is
    // one, `amount` above is the first one's amount.
    quotes: (row.quotes ?? []).map((q: any) => ({
      id: q.id, amount: toMoneyString(dec(q.amount)), quotedOn: q.quotedOn.toISOString().slice(0, 10),
      reference: q.reference ?? null, note: q.note ?? null, stage: q.stage,
    })),
    lineTotal: toMoneyString(total), unpricedLineCount: rows.length - priced.length,
    // `priced.length`, not `rows.length`. Lines nobody has costed are not
    // summed as zero, so when none of them carries a value there is no line
    // total to differ from. Comparing anyway reports a difference on every
    // uncosted deal — and the one remedy offered for that is "set deal value
    // to line total", which is zero, so pressing it would wipe a real number
    // in the name of tidying up.
    amountDiffersFromLines: amount !== null && priced.length > 0 && !amount.equals(total),
    // Decided by the caller, which knows the actor. Defaults to true because
    // every other call site is a write the actor just made.
    canManage,
    // Edit or Delete the latest quote. The owner and the collaborators have the
    // same power over an Opportunity (owner, 2026-12-20), so this is canManage.
    canEditQuotes: canManage,
  }
}
