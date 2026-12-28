/**
 * The shared change log.
 *
 * Polymorphic `entity` + `entityId` rather than one typed audit table per
 * module, because the read pattern is always "what happened to this thing"
 * or "what happened this month", and neither wants a join.
 *
 * Called inside the same transaction as the change it records — a write that
 * succeeds without its audit row is a bug, matching `attendance.audit.ts`.
 *
 * Distinct from the event log: this is one row per *record*, `emitEvent` is
 * one row per *user action*. Bulk-approving a fortnight for sixteen people is
 * 160 audit rows and one event.
 */

import type { Prisma } from "../generated/prisma/client"

export type AuditEntity =
  | "PAYROLL_RUN"
  | "PAYSLIP"
  | "SALARY_STRUCTURE"
  | "ADJUSTMENT"
  | "EXPENSE_CLAIM"
  | "SETTLEMENT"
  | "EXCHANGE_RATE"
  | "PAYROLL_SETTING"
  | "EMPLOYEE_EXIT"
  | "EMPLOYEE_SALARY_STRUCTURE"
  | "EMPLOYEE_DOCUMENT"
  | "EMPLOYEE_PROFILE"
  // The sign-in identity and its capabilities, changed by HR on somebody
  // else's behalf. Separate from EMPLOYEE_PROFILE because login addresses and
  // authorization grants belong to the account, not the person's HR record.
  | "USER_ACCOUNT"
  // Sales Hub. USER_ACCOUNT already covers granting and revoking salesRole,
  // so it is not repeated here.
  | "SALES_ACCOUNT"
  | "SALES_ACCOUNT_ASSIGNMENT"
  | "SALES_CONTACT"
  | "SALES_COMMUNICATION"
  | "OPPORTUNITY"
  | "OPPORTUNITY_LINE"
  | "SALES_COMMENT"
  | "SALES_TARGET"
  | "SALES_MEETING"
  | "SALES_TASK"
  | "SALES_MINUTES"
  // A Sales User's weekly report: submitting, reopening, and the lines they
  // type into it (revision §26).
  | "WEEKLY_REPORT"
  // The minutes template on Sales Settings: reference data edited from a
  // settings screen keeps a trail, as a department or a shift does.
  | "SALES_MINUTES_TEMPLATE"
  // A Permission switch on Sales Settings: who turned what on or off for
  // Sales Users, and when.
  | "SALES_PERMISSION"
  // The Heatmap list in Sales Settings (owner, 2026-10-13): a group, product
  // or part was added, renamed, moved, hidden, shown or deleted. `entityId`
  // is that row's id; `before`/`after` carry its level and title.
  | "HEATMAP_LIST"
  // An Owner's request to remove a collaborator from a Sales Account, and the
  // Sales Admin's answer.
  | "SALES_COLLABORATOR_REMOVAL"
  // The Saturday funnel review: opening it, completing it, reopening it
  // (revision §27.11). Edits made *during* a meeting are audited against the
  // deal they changed, not against this — the note on that row names the
  // meeting instead (§27.7).
  | "FUNNEL_MEETING"
  // The Project record and its document links (spec 2026-09-28 §1.5, §1.7).
  // The link is its own entity because one Opportunity has many links, so
  // "what did you change here" is answered per link, not per Opportunity.
  | "PROJECT"
  | "OPPORTUNITY_DOCUMENT_LINK"
  | "ASSET"
  | "ASSET_CATEGORY"
  | "ASSET_ASSIGNMENT"
  | "ASSET_REQUEST"
  | "ASSET_REPAIR"
  | "ASSET_RECOVERY"
  | "DEPRECIATION_RUN"
  | "COST"
  | "COST_COMMITMENT"
  | "COST_CATEGORY"
  // Accounting. The ledger's own change log; the journal lifecycle is the
  // main consumer, since a DRAFT edit must be recoverable after the fact.
  | "JOURNAL"
  | "ACCOUNT"
  | "FINANCIAL_YEAR"
  | "ACCOUNTING_PERIOD"
  | "STATEMENT_NOTE"
  | "POSTING_RULE"
  | "EXPENSE_CATEGORY"
  // Reference data. Editable from the Settings screens rather than the seed,
  // so a rename or a delete needs the same trail as a payroll change.
  | "DEPARTMENT"
  | "SHIFT"
  | "LEAVE_TYPE"
  // Receivables & payables master data.
  | "CUSTOMER"
  | "SUPPLIER"
  // Receivables & payables, Phase 2 (Buying).
  | "SUPPLIER_BILL"
  | "SUPPLIER_PAYMENT"
  | "SUPPLIER_CREDIT_NOTE"
  // Receivables & payables, Phase 3a (Selling).
  | "CUSTOMER_PO"
  | "INVOICE"
  | "RECEIPT"
  | "CUSTOMER_CREDIT_NOTE"
  // Reference data editable from Settings (Task 15): a rate change is
  // audited the same way DEPARTMENT or SHIFT already are.
  | "VAT_CODE"
  // A person took a list out of the system as a file. One row per export.
  | "DATA_EXPORT"
  // The holiday calendar, written by the bulk import.
  | "HOLIDAY"
  // KPI targets. A change to a target that a person can already see needs a
  // reason, and the reason is the note on the row.
  | "KPI_PERIOD"
  | "KPI_SCORECARD"
  | "KPI_ENTRY"
  | "KPI_REVIEW"

export type AuditAction =
  | "CREATE"
  | "PROCESS"
  | "SUBMIT"
  | "APPROVE"
  | "REJECT"
  | "DISBURSE"
  | "PAY"
  | "UPDATE"
  | "DELETE"
  | "CAPITALISE"
  | "ASSIGN"
  | "ACKNOWLEDGE"
  | "RETURN"
  | "SEND_REPAIR"
  | "RECEIVE_REPAIR"
  | "RETIRE"
  | "MARK_LOST"
  | "WAIVE"
  | "FULFIL"
  | "ORDER"
  | "IMPORT"
  | "CANCEL"
  | "POST"
  | "REVERSE"
  | "CLOSE"
  | "REOPEN"
  | "LOCK"
  // Meeting minutes downloaded for sending: the copy that went out is kept.
  | "SEND"
  // A list was downloaded as Excel, CSV or PDF.
  | "EXPORT"
  // A KPI scorecard was started, so the employee can see it.
  | "START"
  // HR saw that Sales changed its target, and left the KPI target as it is.
  | "KEEP_TARGET"

export interface AuditEntry {
  entity: AuditEntity
  entityId: string
  action: AuditAction
  changedBy?: string | null
  /** Only the fields that changed, not whole snapshots. */
  before?: Prisma.InputJsonValue
  after?: Prisma.InputJsonValue
  note?: string | null
}

export function writeAudit(tx: Prisma.TransactionClient, entry: AuditEntry) {
  return tx.auditLog.create({
    data: {
      entity: entry.entity,
      entityId: entry.entityId,
      action: entry.action,
      changedBy: entry.changedBy ?? null,
      before: entry.before,
      after: entry.after,
      note: entry.note ?? null,
    },
  })
}

export function listAudits(
  entity: AuditEntity,
  entityId: string,
  tx: Prisma.TransactionClient
) {
  return tx.auditLog.findMany({
    where: { entity, entityId },
    orderBy: { changedAt: "asc" },
  })
}
