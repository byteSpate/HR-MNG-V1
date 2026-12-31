/**
 * The weekly funnel report, emailed every Thursday evening to every Super
 * Admin and Sales Admin (owner, 2026-12-31).
 *
 * Safe to run twice: somebody who already has this week's email is skipped, and
 * one that failed is tried again.
 */

import { env } from "../config/env"
import prisma from "../config/prisma"
import { formatBdt } from "../modules/accounting/accounting.utils"
import { employmentAllowsSales } from "../modules/sales/sales.eligibility"
import { getWeeklyFunnelReport, weekInWords } from "../modules/sales/funnel/funnel.report"
import { renderEmail, serialFor } from "../templates/email"
import { formatShortDate, parseDateOnly } from "../utils/dates"
import { notify } from "../utils/mailer"

const KIND = "SALES_WEEKLY_FUNNEL"

export async function runWeeklyFunnelEmail(now: Date = new Date()): Promise<number> {
  const report = await getWeeklyFunnelReport(undefined, now)
  if (report.people.length === 0) return 0

  const [admins, sent] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true, OR: [{ role: "SUPER_ADMIN" }, { salesRole: "SALES_ADMIN" }] },
      select: { email: true, employee: { select: { employmentStatus: true, lastWorkingDay: true } } },
    }),
    prisma.emailDispatch.findMany({ where: { kind: KIND, entityId: report.weekStart, error: null }, select: { to: true } }),
  ])
  const done = new Set(sent.map((row) => row.to))
  const todo = admins.filter(
    ({ email, employee }) => !done.has(email) && employmentAllowsSales(employee?.employmentStatus ?? null, employee?.lastWorkingDay ?? null, now)
  )

  const week = `${formatShortDate(parseDateOnly(report.weekStart))} to ${formatShortDate(parseDateOnly(report.weekEnd))}`
  const subject = `Funnel report: ${week}`
  const intro = "Here is what each person in Sales did this week, from Sunday to Thursday."
  const facts = report.people.map((person) => ({
    label: person.employeeName, value: weekInWords(person, (amount) => `৳${formatBdt(amount)}`),
  }))
  const link = `${env.CLIENT_ORIGIN}/sales/funnel/weekly?week=${report.weekStart}`

  for (const { email } of todo) {
    await notify({
      to: email,
      kind: KIND,
      subject,
      text: [intro, "", ...facts.map((f) => `${f.label}: ${f.value}`), "", `See each deal: ${link}`].join("\n"),
      html: renderEmail({
        preheader: week,
        serial: serialFor(KIND, report.weekStart),
        subject,
        stamp: { label: "Weekly", tone: "issued" },
        intro,
        facts,
        action: { label: "See each deal", href: link },
        footer: "You are receiving this because you are an admin of the Sales Hub. It comes every Thursday at 20:00.",
      }),
      entity: "SALES_FUNNEL_WEEK",
      entityId: report.weekStart,
    })
  }
  return todo.length
}
