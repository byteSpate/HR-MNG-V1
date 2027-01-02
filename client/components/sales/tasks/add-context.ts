const PAGE = /^\/sales\/(accounts|opportunities)\/([0-9a-f]{8}-[0-9a-f-]{27})(?:\/|$)/i

/** The account or Opportunity of the page a person is on, so "I did this" starts with it filled in. */
export function contextFrom(pathname: string): { accountId?: string; opportunityId?: string } {
  const [, page, id] = PAGE.exec(pathname) ?? []
  if (!id) return {}
  return page === "accounts" ? { accountId: id } : { opportunityId: id }
}
