import { apiFetch, apiFetchBlob } from "./client"
import type {
  Currency,
  ExpenseCategory,
  ExpenseClaim,
  ExpenseClaimInput,
  ExpenseReceipt,
  ExpenseReport,
  ExpenseStatus,
  OutstandingExpenseReimbursements,
} from "./types"

export function listExpenseCategories(accessToken: string): Promise<ExpenseCategory[]> {
  return apiFetch<ExpenseCategory[]>("/api/expenses/categories", { accessToken })
}

export function createExpenseClaim(
  accessToken: string,
  input: ExpenseClaimInput
): Promise<ExpenseClaim> {
  return apiFetch<ExpenseClaim>("/api/expenses", {
    method: "POST",
    accessToken,
    body: JSON.stringify(input),
  })
}

export function getMyExpenseClaims(accessToken: string): Promise<ExpenseClaim[]> {
  return apiFetch<ExpenseClaim[]>("/api/expenses/me", { accessToken })
}

export function listExpenseClaims(
  accessToken: string,
  query: { status?: ExpenseStatus; employeeId?: string } = {}
): Promise<ExpenseClaim[]> {
  const params = new URLSearchParams()
  if (query.status) params.set("status", query.status)
  if (query.employeeId) params.set("employeeId", query.employeeId)
  const qs = params.toString()
  return apiFetch<ExpenseClaim[]>(`/api/expenses${qs ? `?${qs}` : ""}`, { accessToken })
}

export function approveExpenseClaim(
  accessToken: string,
  id: string,
  version: string | undefined,
  note?: string
): Promise<ExpenseClaim> {
  return apiFetch<ExpenseClaim>(`/api/expenses/${id}/approve`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify({ note, version }),
  })
}

/** What a sweep did. Some claims can be refused while others commit. */
export interface BatchApproveResult {
  approved: string[]
  /** Named, so the screen can say which were left and why. */
  failed: Array<{ id: string; reason: string }>
}

/**
 * Approve many claims at once.
 *
 * One request, not a loop of single approvals — the grouping into one email
 * per employee happens on the server, and a client-side loop would send one
 * email per claim, which is the whole defect this exists to fix.
 *
 * Resolves rather than throws when some claims were refused: a sweep that
 * approved eleven of twelve did not fail. Read `failed` to see what was left.
 *
 * There is deliberately no batch reject — a reject reason is written for one
 * specific claim. See `docs/adr/0004`.
 */
export function batchApproveExpenseClaims(
  accessToken: string,
  claims: Array<Pick<ExpenseClaim, "id" | "version">>
): Promise<BatchApproveResult> {
  return apiFetch<BatchApproveResult>("/api/expenses/batch-approve", {
    method: "POST",
    accessToken,
    body: JSON.stringify({
      claimIds: claims.map((c) => c.id),
      versions: Object.fromEntries(claims.map((c) => [c.id, c.version])),
    }),
  })
}

export function rejectExpenseClaim(
  accessToken: string,
  id: string,
  version: string | undefined,
  note: string
): Promise<ExpenseClaim> {
  return apiFetch<ExpenseClaim>(`/api/expenses/${id}/reject`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify({ note, version }),
  })
}

// ── Receipts ──────────────────────────────────

/**
 * Uploaded after the claim exists, never before: the file is stored under the
 * claim's own folder and the server checks ownership against it, so there is
 * nothing to attach to until the claim has an id.
 */
export function uploadClaimReceipt(
  accessToken: string,
  claimId: string,
  file: File
): Promise<ExpenseReceipt> {
  const body = new FormData()
  body.append("file", file)
  // No Content-Type header: apiFetch detects FormData and lets the browser
  // set the multipart boundary itself.
  return apiFetch<ExpenseReceipt>(`/api/expenses/${claimId}/receipts`, {
    method: "POST",
    accessToken,
    body,
  })
}

export function listClaimReceipts(
  accessToken: string,
  claimId: string
): Promise<ExpenseReceipt[]> {
  return apiFetch<ExpenseReceipt[]>(`/api/expenses/${claimId}/receipts`, { accessToken })
}

/** Signed and short-lived — fetch it when the user clicks, never store it. */
export function getClaimReceiptUrl(
  accessToken: string,
  receiptId: string
): Promise<{ url: string; expiresAt: string }> {
  return apiFetch<{ url: string; expiresAt: string }>(
    `/api/expenses/receipts/${receiptId}/url`,
    { accessToken }
  )
}

export function deleteClaimReceipt(accessToken: string, receiptId: string): Promise<void> {
  return apiFetch<void>(`/api/expenses/receipts/${receiptId}`, {
    method: "DELETE",
    accessToken,
  })
}

// ── Reports ───────────────────────────────────

export interface ExpenseReportQuery {
  from: string
  to: string
  employeeId?: string
  status?: ExpenseStatus
}

function reportParams(query: ExpenseReportQuery, format?: "csv" | "pdf"): string {
  const params = new URLSearchParams({ from: query.from, to: query.to })
  if (query.employeeId) params.set("employeeId", query.employeeId)
  if (query.status) params.set("status", query.status)
  if (format) params.set("format", format)
  return params.toString()
}

export function getExpenseReport(
  accessToken: string,
  query: ExpenseReportQuery
): Promise<ExpenseReport> {
  return apiFetch<ExpenseReport>(`/api/expenses/report?${reportParams(query)}`, { accessToken })
}

export function getOutstandingExpenseReimbursements(
  accessToken: string
): Promise<OutstandingExpenseReimbursements> {
  return apiFetch<OutstandingExpenseReimbursements>(
    "/api/expenses/outstanding-reimbursements",
    { accessToken }
  )
}

/**
 * The same report as a file. The server builds both, so a downloaded document
 * cannot carry a figure the screen does not show.
 */
export async function downloadExpenseReport(
  accessToken: string,
  query: ExpenseReportQuery,
  format: "csv" | "pdf" = "pdf"
): Promise<Blob> {
  const { blob } = await apiFetchBlob(`/api/expenses/report?${reportParams(query, format)}`, {
    accessToken,
  })
  return blob
}

/**
 * What a PATCH may carry.
 *
 * Spelled out rather than `Partial<ExpenseClaimInput> & { … }`: intersecting
 * two optional `description` properties narrows to their overlap, so `null` —
 * the only way to *clear* a note, since an omitted key means "leave it" —
 * becomes unassignable. The nullable fields are exactly the ones that can be
 * emptied.
 */
export interface ExpenseClaimUpdate {
  name?: string
  amount?: number
  categoryId?: string
  currency?: Currency
  expenseDate?: string
  description?: string | null
  travelFrom?: string | null
  travelTo?: string | null
}

/**
 * Amending a claim you filed. Owner-and-PENDING-only, enforced server-side —
 * the UI hides the control on decided claims, but the rule lives there.
 */
export function updateExpenseClaim(
  accessToken: string,
  id: string,
  input: ExpenseClaimUpdate
): Promise<ExpenseClaim> {
  return apiFetch<ExpenseClaim>(`/api/expenses/${id}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(input),
  })
}

/** Withdrawing one. A hard delete; its receipts go with it. */
export function deleteExpenseClaim(accessToken: string, id: string): Promise<void> {
  return apiFetch<void>(`/api/expenses/${id}`, { method: "DELETE", accessToken })
}
