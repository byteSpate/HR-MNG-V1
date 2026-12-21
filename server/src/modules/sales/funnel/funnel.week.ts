/**
 * One person's take-outs for the Saturday review (owner, 2026-11-02): the open
 * ones, and the ones done in the week under review.
 *
 * It looks back at the week that has just finished, the same week the team list
 * reviews (`weekReviewedBy`), with the Saturday before it and the Friday after.
 * The person's daily log used to be here too. It is on Tasks and Logs only now
 * (owner, 2026-12-20).
 */

import { addDays, formatDateOnly, parseDateOnly } from "../../../utils/dates"
import { officeDateOf } from "../../attendance/attendance.time"
import type { AccessTokenPayload } from "../../auth/auth.types"
import { employeeIdFor } from "../sales.access"
import type { PersonWeek } from "../sales.types"
import { saturdayBefore } from "../sales.week"
import { weekReviewedBy } from "./funnel.dates"
import { subjectOf } from "./funnel.service"
import { readTakeOuts } from "./funnel.takeouts"

const FRIDAY_AFTER_SUNDAY = 5

export async function getPersonWeek(
  query: { employeeId?: string; week?: string },
  actor: AccessTokenPayload,
  now: Date = new Date()
): Promise<PersonWeek> {
  const subject = await subjectOf(query, actor)
  const own = await employeeIdFor(actor)
  const weekStart = query.week ? parseDateOnly(query.week) : weekReviewedBy(officeDateOf(now))

  const [open, doneThisWeek] = await Promise.all([
    readTakeOuts(subject.employeeId, { status: "PENDING" }, own, now),
    readTakeOuts(
      subject.employeeId,
      {
        status: "DONE",
        from: formatDateOnly(saturdayBefore(weekStart)),
        to: formatDateOnly(addDays(weekStart, FRIDAY_AFTER_SUNDAY)),
      },
      own,
      now
    ),
  ])

  return {
    weekStart: formatDateOnly(weekStart),
    employee: { id: subject.employeeId, fullName: subject.employeeName },
    takeOuts: { open, doneThisWeek },
  }
}
