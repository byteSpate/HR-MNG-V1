import { apiFetch } from "../client"
import type {
  AccountHistory,
  AccountProfile,
  CreateSalesAccountBody,
  CreateSalesContactBody,
  LogCommunicationBody,
  SalesAccountSummary,
  SavedSalesAccount,
  SalesCommunicationSummary,
  SalesContactSummary,
  SalesEligibleEmployee,
  SetContactStatusBody,
  SalesAccountMargin,
  UpdateSalesAccountBody,
  AccountListFacts,
  AccountOverview,
  SalesChallenge,
  UpdateSalesContactBody,
  UpdateAccountProfileBody,
  TimelineItem,
} from "../types"

/** "My Accounts" — owner, assignee, or admin. */
export function listSalesAccounts(accessToken: string, unverified = false): Promise<SalesAccountSummary[]> {
  return apiFetch<SalesAccountSummary[]>(`/api/sales/accounts${unverified ? "?unverified=true" : ""}`, { accessToken })
}

/** "All Accounts" — the shared, read-only directory: every account, to every
    Sales Hub member, with `canManage` telling the client which ones the
    viewer can actually work rather than merely see. */
export function listAllSalesAccounts(accessToken: string, unverified = false, ownerEmployeeId?: string): Promise<SalesAccountSummary[]> {
  const search = new URLSearchParams({ scope: "all" })
  if (unverified) search.set("unverified", "true")
  if (ownerEmployeeId) search.set("ownerEmployeeId", ownerEmployeeId)
  return apiFetch<SalesAccountSummary[]>(`/api/sales/accounts?${search.toString()}`, { accessToken })
}

/** Sales Admin only — the same people the create-account form's owner and
    collaborator pickers may offer. */
export function listSalesEligibleEmployees(accessToken: string): Promise<SalesEligibleEmployee[]> {
  return apiFetch<SalesEligibleEmployee[]>("/api/sales/employees", { accessToken })
}

/** The list numbers for My Accounts, or for every account (Sales Managers and Sales Admins). */
export function getAccountListFacts(accessToken: string, scope: "mine" | "all"): Promise<Record<string, AccountListFacts>> {
  return apiFetch<Record<string, AccountListFacts>>(`/api/sales/accounts/facts${scope === "all" ? "?scope=all" : ""}`, { accessToken })
}

export function getAccountOverview(accessToken: string, id: string): Promise<AccountOverview> {
  return apiFetch<AccountOverview>(`/api/sales/accounts/${id}/overview`, { accessToken })
}

export function listChallenges(accessToken: string, accountId: string): Promise<SalesChallenge[]> {
  return apiFetch<SalesChallenge[]>(`/api/sales/accounts/${accountId}/challenges`, { accessToken })
}

export function addChallenge(accessToken: string, accountId: string, body: { text: string; opportunityId: string | null }): Promise<SalesChallenge> {
  return apiFetch<SalesChallenge>(`/api/sales/accounts/${accountId}/challenges`, { method: "POST", accessToken, body: JSON.stringify(body) })
}

export function updateChallenge(accessToken: string, id: string, body: { text?: string; opportunityId?: string | null; solved?: boolean }): Promise<SalesChallenge> {
  return apiFetch<SalesChallenge>(`/api/sales/challenges/${id}`, { method: "PATCH", accessToken, body: JSON.stringify(body) })
}

export function deleteChallenge(accessToken: string, id: string): Promise<void> {
  return apiFetch<void>(`/api/sales/challenges/${id}`, { method: "DELETE", accessToken })
}

export function getSalesAccount(accessToken: string, id: string): Promise<SalesAccountSummary> {
  return apiFetch<SalesAccountSummary>(`/api/sales/accounts/${id}`, { accessToken })
}

/** The margin won on an account. Only for the people who work it; anybody else gets a 404. */
export function getAccountMargin(accessToken: string, id: string): Promise<SalesAccountMargin> {
  return apiFetch<SalesAccountMargin>(`/api/sales/accounts/${id}/margin`, { accessToken })
}

export function createSalesAccount(
  accessToken: string,
  body: CreateSalesAccountBody
): Promise<SalesAccountSummary> {
  return apiFetch<SalesAccountSummary>("/api/sales/accounts", {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function listContacts(accessToken: string, accountId: string): Promise<SalesContactSummary[]> {
  return apiFetch<SalesContactSummary[]>(`/api/sales/accounts/${accountId}/contacts`, { accessToken })
}

export function addContact(
  accessToken: string,
  accountId: string,
  body: CreateSalesContactBody
): Promise<SalesContactSummary> {
  return apiFetch<SalesContactSummary>(`/api/sales/accounts/${accountId}/contacts`, {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function updateContact(
  accessToken: string,
  contactId: string,
  body: UpdateSalesContactBody
): Promise<SalesContactSummary> {
  return apiFetch<SalesContactSummary>(`/api/sales/contacts/${contactId}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function deleteContact(accessToken: string, contactId: string): Promise<void> {
  return apiFetch<void>(`/api/sales/contacts/${contactId}`, { method: "DELETE", accessToken })
}

export function setPrimaryContact(accessToken: string, contactId: string): Promise<SalesContactSummary> {
  return apiFetch<SalesContactSummary>(`/api/sales/contacts/${contactId}/primary`, {
    method: "PATCH",
    accessToken,
  })
}

export function setContactStatus(
  accessToken: string,
  contactId: string,
  body: SetContactStatusBody
): Promise<SalesContactSummary> {
  return apiFetch<SalesContactSummary>(`/api/sales/contacts/${contactId}/status`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function getAccountTimeline(
  accessToken: string,
  accountId: string
): Promise<{ items: TimelineItem[] }> {
  return apiFetch<{ items: TimelineItem[] }>(`/api/sales/accounts/${accountId}/timeline`, { accessToken })
}

export function logCommunication(
  accessToken: string,
  accountId: string,
  body: LogCommunicationBody
): Promise<SalesCommunicationSummary> {
  return apiFetch<SalesCommunicationSummary>(`/api/sales/accounts/${accountId}/communications`, {
    method: "POST",
    accessToken,
    body: JSON.stringify(body),
  })
}

export function getAccountHistory(
  accessToken: string,
  accountId: string
): Promise<AccountHistory> {
  return apiFetch<AccountHistory>(`/api/sales/accounts/${accountId}/history`, { accessToken })
}

// ── Phase 2 ───────────────────────────────────────────────────────────────

export function updateSalesAccount(
  accessToken: string,
  id: string,
  body: UpdateSalesAccountBody
): Promise<SavedSalesAccount> {
  return apiFetch<SavedSalesAccount>(`/api/sales/accounts/${id}`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}

/**
 * Sets or replaces an account's visiting card. A picture goes as a file, not
 * as JSON, so this is its own call and not a field of the create body.
 */
export function setVisitingCard(accessToken: string, id: string, file: File): Promise<{ visitingCardUrl: string | null }> {
  const body = new FormData()
  body.append("file", file)
  // No Content-Type header: apiFetch lets the browser set the multipart boundary.
  return apiFetch<{ visitingCardUrl: string | null }>(`/api/sales/accounts/${id}/visiting-card`, {
    method: "PUT",
    accessToken,
    body,
  })
}

export function removeVisitingCard(accessToken: string, id: string): Promise<{ visitingCardUrl: null }> {
  return apiFetch<{ visitingCardUrl: null }>(`/api/sales/accounts/${id}/visiting-card`, {
    method: "DELETE",
    accessToken,
  })
}

/** The Company profile: the ready-made questions with their answers, and the account's own. */
export function getAccountProfile(accessToken: string, id: string): Promise<AccountProfile> {
  return apiFetch<AccountProfile>(`/api/sales/accounts/${id}/profile`, { accessToken })
}

/** Saves only what changed and returns the whole profile. */
export function updateAccountProfile(
  accessToken: string,
  id: string,
  body: UpdateAccountProfileBody
): Promise<AccountProfile> {
  return apiFetch<AccountProfile>(`/api/sales/accounts/${id}/profile`, {
    method: "PATCH",
    accessToken,
    body: JSON.stringify(body),
  })
}
