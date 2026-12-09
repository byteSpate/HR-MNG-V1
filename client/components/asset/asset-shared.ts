import type {
  Asset,
  AssetComputedStatus,
  AssetCondition,
  AssetRecoveryKind,
  AssetRecoveryStatus,
  AssetRequestStage,
  AssetRequestStatus,
  Role,
} from "@/lib/api/types"

/**
 * Status tone, labels and the role predicates every asset component branches
 * on — kept in one place so no component re-derives them.
 */
export const STATUS_TONE: Record<AssetComputedStatus, string> = {
  AVAILABLE: "bg-success-soft text-success",
  ASSIGNED: "bg-info-tint text-info-ink",
  IN_REPAIR: "bg-warning-soft text-warning",
  LOST: "bg-danger-soft text-danger",
  RETIRED: "bg-neutral-soft text-ink-soft",
}

export const STATUS_LABEL: Record<AssetComputedStatus, string> = {
  AVAILABLE: "Available",
  ASSIGNED: "Assigned",
  IN_REPAIR: "In repair",
  LOST: "Lost",
  RETIRED: "Retired",
}

export const CONDITION_LABEL: Record<AssetCondition, string> = {
  NEW: "New",
  GOOD: "Good",
  FAIR: "Fair",
  DAMAGED: "Damaged",
}

export const REQUEST_STATUS_TONE: Record<AssetRequestStatus, string> = {
  PENDING: "bg-warning-soft text-warning",
  APPROVED: "bg-success-soft text-success",
  ORDERED: "bg-progress-soft text-progress",
  REJECTED: "bg-danger-soft text-danger",
  CANCELLED: "bg-neutral-soft text-ink-soft",
  FULFILLED: "bg-info-tint text-info-ink",
}

export const REQUEST_STATUS_LABEL: Record<AssetRequestStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Approved",
  ORDERED: "Ordered",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  FULFILLED: "Fulfilled",
}

/**
 * The stage a request has reached, which is what a reader actually wants.
 *
 * Preferred over `REQUEST_STATUS_LABEL` everywhere a person reads a row:
 * `status` is the stored column and says "Approved" for a laptop nobody has
 * bought, a machine at the repairer, and a monitor waiting to be collected.
 * `stage` is derived server-side (`asset.stage.ts`) and tells those apart.
 */
export const REQUEST_STAGE_LABEL: Record<AssetRequestStage, string> = {
  AWAITING_APPROVAL: "Awaiting approval",
  APPROVED: "Approved",
  ORDERED: "Ordered",
  IN_REPAIR: "At the repairer",
  AWAITING_COLLECTION: "Awaiting collection",
  DONE: "Done",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
}

export const REQUEST_STAGE_TONE: Record<AssetRequestStage, string> = {
  AWAITING_APPROVAL: "bg-warning-soft text-warning",
  APPROVED: "bg-success-soft text-success",
  ORDERED: "bg-progress-soft text-progress",
  IN_REPAIR: "bg-warning-soft text-warning",
  AWAITING_COLLECTION: "bg-progress-soft text-progress",
  DONE: "bg-info-tint text-info-ink",
  REJECTED: "bg-danger-soft text-danger",
  CANCELLED: "bg-neutral-soft text-ink-soft",
}

/**
 * Still waiting on somebody. Drives the tab counts and the employee list's
 * split, so a count means "needs attention" rather than "rows in this tab" —
 * a number that includes closed rows only ever grows, and then nobody reads it.
 */
export function isRequestOpen(stage: AssetRequestStage): boolean {
  return stage !== "DONE" && stage !== "REJECTED" && stage !== "CANCELLED"
}

/** How many units of a category are free to hand over right now. */
export function availableOf(assets: Asset[], categoryId: string | null | undefined): number {
  if (!categoryId) return 0
  return assets.filter((a) => a.status === "AVAILABLE" && a.category?.id === categoryId).length
}

/**
 * Where an asset has got to on the ledger: on the balance sheet yet, and paid
 * for yet. Three states, because those are the only three a person acts on —
 * Capitalise, then Pay, then nothing.
 *
 * A function rather than two booleans at the call site, because the two facts
 * were read wrong once and nothing caught it: `capitalisedAt !== undefined` is
 * true of the null the server actually sends, so every asset read as
 * capitalised, the Capitalise button was never rendered and Pay 409'd. Neither
 * `tsc` nor this project's ESLint config flags that comparison — no type-aware
 * rules are enabled — and there is no client test runner. Reading the field in
 * exactly one place is the guard.
 *
 * `capitalisedAt` is nullable-and-present; `paid` is genuinely absent for roles
 * that cannot see costs. Two different shapes, hence two different tests.
 */
export type LedgerState = "NOT_CAPITALISED" | "CAPITALISED_UNPAID" | "PAID"

export function ledgerStateOf(asset: Asset): LedgerState {
  if (asset.capitalisedAt == null) return "NOT_CAPITALISED"
  return asset.paid === true ? "PAID" : "CAPITALISED_UNPAID"
}

export const LEDGER_STATE_LABEL: Record<LedgerState, string> = {
  NOT_CAPITALISED: "Not capitalised",
  CAPITALISED_UNPAID: "Capitalised, unpaid",
  PAID: "Paid",
}

export const LEDGER_STATE_TONE: Record<LedgerState, string> = {
  NOT_CAPITALISED: "bg-surface-hover text-ink-muted",
  CAPITALISED_UNPAID: "bg-warning-tint text-warning",
  PAID: "bg-success-tint text-success",
}

export const canManageAssets = (role: Role) => role === "HR_ADMIN" || role === "SUPER_ADMIN"
export const canDispose = (role: Role) =>
  role === "HR_ADMIN" || role === "SUPER_ADMIN" || role === "FINANCE_OFFICER"
export const isStaff = (role: Role) => role === "EMPLOYEE" || role === "REPORTING_MANAGER"

export const RECOVERY_KIND_LABEL: Record<AssetRecoveryKind, string> = {
  NOT_RETURNED: "Not returned",
  DAMAGED: "Damaged",
  LOST: "Lost",
}

export const RECOVERY_STATUS_LABEL: Record<AssetRecoveryStatus, string> = {
  PENDING: "Pending",
  RECOVERED: "Recovered",
  WAIVED: "Waived",
}

export const RECOVERY_STATUS_TONE: Record<AssetRecoveryStatus, string> = {
  PENDING: "bg-warning-soft text-warning",
  RECOVERED: "bg-success-soft text-success",
  WAIVED: "bg-neutral-soft text-ink-soft",
}

/** "Aug 10, 2026". A table cell needs the year; leave's SHORT_DATE does not. */
export function formatAssetDate(iso: string | null): string {
  // "Not set" rather than a dash. This lands in a warranty-expiry field and
  // an expected-back column, where the absence is itself the answer: no
  // warranty on record, no date promised by the vendor.
  if (!iso) return "Not set"
  return new Date(iso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}
