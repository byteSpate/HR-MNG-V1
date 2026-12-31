/**
 * The funnel's fetch layer (revision §27).
 *
 * Its own file rather than more lines in `lib/api/sales.ts`, which is already
 * 681 lines and carries every phase. The same reasoning as the server side
 * (§27.18).
 */

import { apiFetch } from "../client"
import type {
  FunnelActionBody,
  FunnelCellEdit,
  FunnelGrid,
  FunnelMeetingDetail,
  FunnelQueryOptions,
  FunnelTeam,
  PersonWeek,
  SalesTaskSummary,
  TakeOutQuery,
  WeeklyFunnelReport,
} from "../types"

/**
 * Only the filters actually set reach the query string.
 *
 * Sending `status=undefined` would arrive as the literal string and be
 * refused, and sending every key with a blank value makes two identical
 * requests look different to the query cache.
 */
function toQuery(options: FunnelQueryOptions): string {
  const params = new URLSearchParams()
  if (options.employeeId) params.set("employeeId", options.employeeId)
  if (options.q) params.set("q", options.q)
  if (options.track) params.set("track", options.track)
  if (options.salesAccountId) params.set("salesAccountId", options.salesAccountId)
  if (options.changedLastWeek) params.set("changedLastWeek", "true")
  if (options.sort) params.set("sort", options.sort)
  if (options.direction) params.set("direction", options.direction)
  if (options.quarter) params.set("quarter", options.quarter)
  if (options.forecast) params.set("forecast", options.forecast)
  if (options.owned) params.set("owned", "true")
  const query = params.toString()
  return query ? `?${query}` : ""
}

export function getFunnel(options: FunnelQueryOptions, accessToken: string): Promise<FunnelGrid> {
  return apiFetch<FunnelGrid>(`/api/sales/funnel${toQuery(options)}`, { accessToken })
}

/** `quarter` is "2026-Q4"; absent means this quarter. */
export function getFunnelTeam(accessToken: string, quarter?: string): Promise<FunnelTeam> {
  const query = quarter ? `?quarter=${encodeURIComponent(quarter)}` : ""
  return apiFetch<FunnelTeam>(`/api/sales/funnel/team${query}`, { accessToken })
}

/** What everybody did in a week. `week` is its Sunday; absent means this week. */
export function getWeeklyFunnelReport(accessToken: string, week?: string): Promise<WeeklyFunnelReport> {
  return apiFetch<WeeklyFunnelReport>(`/api/sales/funnel/weekly-report${week ? `?week=${encodeURIComponent(week)}` : ""}`, { accessToken })
}

export function editFunnelCell(
  body: { opportunityId: string; edit: FunnelCellEdit; funnelMeetingId?: string | null },
  accessToken: string
): Promise<{ opportunityId: string; field: string; value: string | null }> {
  return apiFetch("/api/sales/funnel/cell", {
    method: "PATCH",
    body: JSON.stringify(body),
    accessToken,
  })
}

// ── the meeting ──

export function getFunnelMeeting(
  weekStart: string | undefined,
  accessToken: string
): Promise<FunnelMeetingDetail | null> {
  const query = weekStart ? `?weekStart=${encodeURIComponent(weekStart)}` : ""
  return apiFetch<FunnelMeetingDetail | null>(`/api/sales/funnel/meeting${query}`, { accessToken })
}

export function openFunnelMeeting(
  body: { weekStart?: string; heldOn?: string },
  accessToken: string
): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>("/api/sales/funnel/meeting", {
    method: "POST",
    body: JSON.stringify(body),
    accessToken,
  })
}

export function setMeetingAttendees(
  id: string,
  employeeIds: string[],
  accessToken: string
): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>(`/api/sales/funnel/meeting/${id}/attendees`, {
    method: "PUT",
    body: JSON.stringify({ employeeIds }),
    accessToken,
  })
}

export function setPersonReviewed(
  id: string,
  body: { employeeId: string; reviewed: boolean },
  accessToken: string
): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>(`/api/sales/funnel/meeting/${id}/reviewed`, {
    method: "PUT",
    body: JSON.stringify(body),
    accessToken,
  })
}

export function setMeetingNote(
  id: string,
  note: string | null,
  accessToken: string
): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>(`/api/sales/funnel/meeting/${id}/note`, {
    method: "PUT",
    body: JSON.stringify({ note }),
    accessToken,
  })
}

export function completeFunnelMeeting(
  id: string,
  accessToken: string
): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>(`/api/sales/funnel/meeting/${id}/complete`, {
    method: "POST",
    accessToken,
  })
}

export function reopenFunnelMeeting(id: string, accessToken: string): Promise<FunnelMeetingDetail> {
  return apiFetch<FunnelMeetingDetail>(`/api/sales/funnel/meeting/${id}/reopen`, {
    method: "POST",
    accessToken,
  })
}

/** A management note on a deal, written during the review (§27.8). */
export function addManagementNote(
  id: string,
  body: { opportunityId: string; body: string },
  accessToken: string
): Promise<{ id: string; createdAt: string }> {
  return apiFetch(`/api/sales/funnel/meeting/${id}/notes`, {
    method: "POST",
    body: JSON.stringify(body),
    accessToken,
  })
}

// ── action items (§27.13) ──

export function listMeetingActions(
  id: string,
  accessToken: string
): Promise<{ items: SalesTaskSummary[] }> {
  return apiFetch(`/api/sales/funnel/meeting/${id}/actions`, { accessToken })
}

export function createFunnelAction(
  id: string,
  body: FunnelActionBody,
  accessToken: string
): Promise<SalesTaskSummary> {
  return apiFetch(`/api/sales/funnel/meeting/${id}/actions`, {
    method: "POST",
    body: JSON.stringify(body),
    accessToken,
  })
}

// ── the Saturday page and take-outs (owner, 2026-11-02) ──

/** One person's week: what they did and planned, by type, with their take-outs. */
export function getPersonWeek(
  options: { employeeId?: string; week?: string },
  accessToken: string
): Promise<PersonWeek> {
  const params = new URLSearchParams()
  if (options.employeeId) params.set("employeeId", options.employeeId)
  if (options.week) params.set("week", options.week)
  const query = params.toString()
  return apiFetch(`/api/sales/funnel/week${query ? `?${query}` : ""}`, { accessToken })
}

/** A take-out has the same body as a meeting action item. A Sales Admin writes it, any day. */
export function createTakeOut(body: FunnelActionBody, accessToken: string): Promise<SalesTaskSummary> {
  return apiFetch("/api/sales/funnel/take-outs", {
    method: "POST",
    body: JSON.stringify(body),
    accessToken,
  })
}

export function listTakeOuts(query: TakeOutQuery, accessToken: string): Promise<{ items: SalesTaskSummary[] }> {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, String(value))
  const qs = params.toString()
  return apiFetch(`/api/sales/funnel/take-outs${qs ? `?${qs}` : ""}`, { accessToken })
}
