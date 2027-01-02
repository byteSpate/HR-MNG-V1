import type { Prisma } from "../../../generated/prisma/client"
import { AppError } from "../../../middleware/errorHandler"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { isSalesLead } from "../sales.access"

export const MEETING_NOT_OPEN = "That funnel meeting is not open"
export const MEETING_ADMIN_ONLY = "Only a Sales Manager or a Sales Admin can make a change on behalf of a funnel meeting"

/**
 * The History note for a change made during a Saturday meeting, or null. A
 * meeting named on a change must exist and still be open, and only the people
 * who run it may name it, so the note is never a false record (§27.11).
 */
export async function funnelMeetingNote(
  tx: Prisma.TransactionClient, funnelMeetingId: string | null | undefined, actor: AccessTokenPayload
): Promise<string | null> {
  if (!funnelMeetingId) return null
  if (!isSalesLead(actor)) throw new AppError(403, MEETING_ADMIN_ONLY)
  const meeting = await tx.funnelMeeting.findUnique({
    where: { id: funnelMeetingId },
    select: { id: true, status: true, heldOn: true },
  })
  if (!meeting || meeting.status !== "SCHEDULED") throw new AppError(409, MEETING_NOT_OPEN)
  return `Changed in the funnel meeting of ${meeting.heldOn.toISOString().slice(0, 10)}`
}
