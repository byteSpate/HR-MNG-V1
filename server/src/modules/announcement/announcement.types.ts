import type { AnnouncementAudience, Role } from "../../generated/prisma/client"

export interface AnnouncementItem {
  id: string
  title: string
  body: string
  audience: AnnouncementAudience
  departmentId: string | null
  departmentName: string | null
  targetRole: Role | null
  publishedBy: string
  /**
   * Null means it is still a draft. A future instant means it is scheduled —
   * the row exists and is invisible to its audience until the clock passes
   * it, with no write in between.
   */
  publishedAt: string | null
  /** Opens in front of each reader, and goes to their email. */
  isImportant: boolean
  /** When its email went out. Null when it has not. */
  emailedAt: string | null
  createdAt: string
  updatedAt: string
}

/** An important announcement this person has not read yet. */
export interface AnnouncementPopup {
  id: string
  /** Marking this notification as read closes the pop-up for good. */
  notificationId: string
  title: string
  body: string
  publishedAt: string
}
