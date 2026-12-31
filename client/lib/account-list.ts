import type { AccountListFacts, SalesAccountSummary } from "@/lib/api/types"

/**
 * The rules behind the account lists: which tab an account is in, what "Needs
 * you" means, and how a column sorts. The counts on the page and the rows under
 * them both come from here, so they cannot disagree.
 */

export const ACCOUNT_TABS = ["all", "active", "notActive", "needOwner"] as const
export type AccountTab = (typeof ACCOUNT_TABS)[number]

export const ACCOUNT_NEEDS = ["cold", "open", "noChampion", "unverified"] as const
export type AccountNeed = (typeof ACCOUNT_NEEDS)[number]

export const ACCOUNT_SORTS = ["name", "owner", "open", "won", "activity", "meeting", "status", "you"] as const
export type AccountSort = (typeof ACCOUNT_SORTS)[number]
export type SortDir = "asc" | "desc"

export type FactsById = Record<string, AccountListFacts | undefined>

/** Quiet for longer than this is worth a call. The Sales Hub's own number for "quiet". */
export const COLD_DAYS = 30
const DAY = 86_400_000

export function inAccountTab(account: SalesAccountSummary, tab: AccountTab): boolean {
  if (tab === "active") return account.status === "ACTIVE"
  if (tab === "notActive") return account.status !== "ACTIVE"
  if (tab === "needOwner") return !account.ownerActive
  return true
}

export function isCold(lastActivityAt: string | null, now: Date): boolean {
  return lastActivityAt === null || now.getTime() - new Date(lastActivityAt).getTime() > COLD_DAYS * DAY
}

export function matchesNeed(facts: AccountListFacts | undefined, need: AccountNeed, now: Date): boolean {
  if (!facts) return false
  if (need === "cold") return isCold(facts.lastActivityAt, now)
  if (need === "open") return facts.openDealCount > 0
  if (need === "noChampion") return !facts.hasChampion
  return facts.unverifiedContactCount > 0
}

/** What the reader is to this account: 0 the owner, 1 a collaborator, 2 neither. */
export function yourPart(account: SalesAccountSummary): 0 | 1 | 2 {
  return account.viewerIsOwner ? 0 : account.canManage ? 1 : 2
}

const amount = (value: string | null | undefined) => (value === null || value === undefined ? null : Number(value))
const moment = (value: string | null | undefined) => (value ? Date.parse(value) : null)

function valueOf(account: SalesAccountSummary, facts: AccountListFacts | undefined, sort: AccountSort): string | number | null {
  switch (sort) {
    case "name": return account.name
    case "owner": return account.ownerName
    case "open": return amount(facts?.openDealAmount)
    case "won": return amount(facts?.wonThisYearAmount)
    case "activity": return moment(facts?.lastActivityAt)
    case "meeting": return moment(facts?.nextMeetingAt)
    case "status": return account.status
    case "you": return yourPart(account)
  }
}

/** A row with nothing in the sorted column goes last in both directions. */
export function sortAccounts(accounts: SalesAccountSummary[], facts: FactsById, sort: AccountSort, dir: SortDir): SalesAccountSummary[] {
  const sign = dir === "asc" ? 1 : -1
  return accounts
    .map((account) => ({ account, value: valueOf(account, facts[account.id], sort) }))
    .sort((a, b) => {
      if (a.value === null || b.value === null) return a.value === b.value ? 0 : a.value === null ? 1 : -1
      const order = typeof a.value === "string" ? a.value.localeCompare(String(b.value), "en", { sensitivity: "base" }) : a.value - Number(b.value)
      return sign * order
    })
    .map((row) => row.account)
}
