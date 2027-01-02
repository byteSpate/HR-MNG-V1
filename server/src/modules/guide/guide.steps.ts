/**
 * Every in-app guide and its steps. The words and the places on the page are in the
 * client (`client/lib/guides/`), and its steps must be the same as these.
 * `hidden` is not a step. A page that was open before 2026-12-30 still sends it, and old rows have it.
 */
export const HIDDEN = "hidden"

const HR_STEPS = ["period", "person", "kpis", "start", "check"]

/** Pages that explain themselves in one step, `look`. */
const PAGES = [
  "attendance-me", "attendance-approvals", "attendance-today", "attendance-monthly", "attendance-holidays",
  "attendance-reports", "leave-me", "leave-team", "leave-decide", "leave-read", "employees",
  "employees-read", "employee", "team", "directory", "profile", "account", "announcements",
  "announcements-read", "notifications", "payslips-me", "payroll-runs", "payroll-read", "payroll-adjust",
  "payroll-adjust-read", "salary-structures", "expenses-me", "expenses-download", "expenses-review",
  "expenses-read", "expenses-owed", "expenses-report", "settlements", "settlements-read", "costs",
  "costs-read", "costs-fixed", "costs-import", "assets-value", "depreciation", "depreciation-run",
  "assets-request", "assets-holding", "assets-owed", "assets-manager", "assets-team", "assets-approvals",
  "assets-list", "assets-requests", "assets-repairs", "assets-unacknowledged", "assets-recoveries",
  "assets-import", "assets-finance", "reports", "activity", "users", "emails", "settings", "acc-accounts",
  "acc-customers", "acc-suppliers", "acc-periods", "acc-opening", "posting-rules", "journals",
  "journal-write", "journal", "ledger", "cash-book", "bank-book", "trial-balance", "acc-deals", "acc-deal",
  "acc-approvals", "customer-ageing", "supplier-ageing", "vat-summary", "income-statement",
  "balance-sheet", "changes-in-equity", "cash-flow", "annexure-a", "statement-notes", "sales-summary",
  "sales-todo", "sales-targets", "sales-team", "sales-heatmap", "sales-payments", "sales-accounts",
  "sales-account", "sales-contacts", "sales-opportunities", "sales-opportunity", "sales-projects",
  "sales-project", "sales-delivery", "sales-meetings", "sales-minutes", "sales-minutes-write",
  "sales-tasks", "sales-funnel", "sales-weekly", "sales-settings",
]

/** The first pages for a new person. It has no steps: a page is ticked by its own guide. */
const FIRST_LISTS = ["first-employee", "first-manager", "first-hr", "first-finance", "first-admin", "first-sales"]

export const GUIDE_STEPS: Record<string, readonly string[]> = {
  "kpi-me": ["score", "proof", "add", "reply"],
  "kpi-hr": HR_STEPS,
  "kpi-admin": [...HR_STEPS, "again"],
  "kpi-team": ["team", "open"],
  ...Object.fromEntries(PAGES.map((page) => [page, ["look"]])),
  // Which "What is new" messages the person has seen.
  "whats-new": ["2026-12", "2027-01", "2027-02", "2027-03"],
  ...Object.fromEntries(FIRST_LISTS.map((list) => [list, []])),
}
