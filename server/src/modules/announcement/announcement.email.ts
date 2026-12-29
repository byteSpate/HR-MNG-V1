/**
 * The email for an important announcement.
 *
 * It goes out when the announcement is live: straight after publishing, or
 * from the 5-minute job for one that was scheduled. `emailedAt` is set before
 * the first send and only by one caller, so nobody gets the same email twice.
 * A send that fails is in the email log with its error.
 */

import { env } from "../../config/env"
import prisma from "../../config/prisma"
import type { Announcement, Prisma, Role } from "../../generated/prisma/client"
import { renderEmail, serialFor } from "../../templates/email"
import { notify } from "../../utils/mailer"

const HOME: Record<Role, string> = {
  SUPER_ADMIN: "/admin",
  HR_ADMIN: "/hr",
  FINANCE_OFFICER: "/finance",
  REPORTING_MANAGER: "/manager",
  EMPLOYEE: "/employee",
}

type Audience = Pick<Announcement, "audience" | "departmentId" | "targetRole">

/** Null when the announcement has no readable audience, for example a department that was removed. */
function readersOf({ audience, departmentId, targetRole }: Audience): Prisma.UserWhereInput | null {
  if (audience === "ALL") return {}
  if (audience === "DEPARTMENT") return departmentId ? { employee: { departmentId } } : null
  return targetRole ? { role: targetRole } : null
}

async function sendOne(announcement: Announcement, to: { email: string; role: Role }): Promise<void> {
  const kind = "ANNOUNCEMENT" as const
  const { id, title, body } = announcement
  const link = `${env.CLIENT_ORIGIN}${HOME[to.role]}/announcements?open=${id}`
  const [intro = title, ...prose] = body.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  await notify({
    to: to.email,
    kind,
    subject: title,
    text: [body, "", `Open it in the app: ${link}`, "", env.COMPANY_NAME].join("\n"),
    html: renderEmail({
      serial: serialFor(kind, id),
      subject: title,
      stamp: { label: "Important", tone: "notice" },
      intro,
      prose,
      action: { label: "Open in the app", href: link },
      footer: `You get this email because this announcement is for you at ${env.COMPANY_NAME}.`,
    }),
    entity: "ANNOUNCEMENT",
    entityId: id,
  })
}

/** Sends every important announcement that is live and not emailed yet. Returns how many emails it tried. */
export async function sendImportantAnnouncements(now = new Date()): Promise<number> {
  const due = await prisma.announcement.findMany({
    where: { isImportant: true, emailedAt: null, publishedAt: { not: null, lte: now } },
  })
  let tried = 0
  for (const announcement of due) {
    const claimed = await prisma.announcement.updateMany({
      where: { id: announcement.id, emailedAt: null },
      data: { emailedAt: now },
    })
    const readers = readersOf(announcement)
    if (claimed.count === 0 || !readers) continue
    const people = await prisma.user.findMany({
      where: { AND: [readers, { isActive: true, id: { not: announcement.publishedBy } }] },
      select: { email: true, role: true },
    })
    for (const person of people) await sendOne(announcement, person)
    tried += people.length
  }
  return tried
}
