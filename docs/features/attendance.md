# Attendance

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.

---

## Overview

The Attendance module records **when people actually worked**, turns that raw record into a **reviewed, signed-off day-by-day picture**, and hands that picture to Payroll as the authoritative input for how much each person is paid.

It covers five things end to end:

1. **Punching** — employees check in and check out from the web app. The server, not the browser, owns the clock.
2. **Deriving the day** — for every employee and every calendar date the system computes a status (`PRESENT`, `ABSENT`, `ON_LEAVE`, `HOLIDAY`, `WEEKLY_OFF`, `NOT_CHECKED_IN`, `NOT_TRACKED`) from punches, approved leave, the holiday calendar and the shift roster.
3. **Amending** — an employee can fix their own recent day ("regularise"); HR can correct anyone's record or create one from scratch.
4. **Approving** — every closed day is signed off by a **named human** (the reporting manager, or HR). There is no auto-approval path anywhere in the code.
5. **Rolling up** — daily, weekly and monthly summaries, of which the monthly summary is the formal contract Payroll and Settlement consume.

The single most important architectural fact: **attendance status is derived on read, never stored.** A row in the `Attendance` table exists only when something happened (a punch, or an HR entry). Absence, leave, holidays and weekly offs are computed at query time by [attendance.grid.ts](../../server/src/modules/attendance/attendance.grid.ts). The payoff is that retroactive changes correct themselves: HR approving last Tuesday's sick leave silently re-labels that day `ON_LEAVE` instead of `ABSENT`, with no backfill job and no window in which payroll would deduct for a day that was granted.

---

## Business Objective

**The problem.** Monthly salary in this system is pro-rated by loss-of-pay days (`lopDays = absent + onUnpaidLeave`, see [payroll.calc.ts:85](../../server/src/modules/payroll/payroll.calc.ts#L85)). That means an attendance number that is wrong by one day is a payslip that is wrong by real money. At the same time, a web punch is cheap to fake — anyone can tap "check in" from home — so raw punch data cannot be trusted as a payroll input on its own.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| Salary must be pro-rated by real attendance | `getMonthlySummary` is the single source of truth Payroll and Settlement import, rather than each re-deriving from raw rows |
| A web punch proves identity and server time, not presence | Every record is `PENDING` until a **named** manager or HR decides it; no `AUTO_APPROVED` state exists (it was removed in migration `20260729162449_remove_auto_approval`) |
| Payroll must not run on unreviewed data | Unapproved attendance is **Blocker 2** in the payroll preflight, and blocks a leaver's settlement too |
| Forgotten check-outs are the commonest failure of any web attendance system | Employees may self-amend the last 14 days; a nightly job emails anyone whose previous day is still open |
| Bangladeshi holidays move (moon sighting, mid-year gazette amendments) | HR owns a live holiday calendar with four holiday types, including `WORKING_DAY`, which *cancels* a weekly off |
| Ramadan / shortened hours without reassigning every employee | A dated `Shift` acts as a company-wide window override; the narrowest window wins |
| "I did check in and someone changed it" disputes | Every mutation appends an immutable `AttendanceAudit` row inside the same transaction as the change |
| An approval queue nobody works is worse than no queue | Bulk decisions are first-class, rows are labelled with *why* they need a look, and a daily digest emails approvers who have something pending |

---

## Functional Requirements

Discovered from the implementation. Each requirement names the file that carries it.

### Punching

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | An employee with an Employee profile can check in once per business day | `attendance.punch.ts` · `checkIn` |
| FR-2 | Neither check-in nor check-out accepts a request body; the server supplies the timestamp | `attendance.routes.ts:44-47`, `attendance.controller.ts:70` |
| FR-3 | The business day of a punch is derived from `APP_TIMEZONE` (default `Asia/Dhaka`), never from server locale or client clock | `attendance.time.ts` · `officeDateOf` |
| FR-4 | A second check-in on the same day is rejected with `409` | DB unique index `(employeeId, date)` + `P2002` handling |
| FR-5 | Check-out closes the most recent **open** record, not necessarily today's, so work past midnight closes the right day | `attendance.punch.ts` · `checkOut` |
| FR-6 | Check-out is refused if the open check-in is more than 18 hours old (`MAX_OPEN_SHIFT_HOURS`) | `attendance.time.ts:27`, `attendance.punch.ts:196` |
| FR-7 | Lateness is `officeTime(checkIn) > shift.startTime + graceMinutes`; earliness is `officeTime(checkOut) < shift.endTime - graceMinutes` | `computeIsLate` / `computeIsEarlyOut` |
| FR-8 | Early-out is not flagged when the check-out lands on a different office day than the record (worked past midnight) | `computeIsEarlyOut` |
| FR-9 | A check-in is **never blocked** by a holiday, a weekly off, or approved leave; the response reports the conflict instead | `describe()` in `attendance.punch.ts`, `DailySummary.conflicts` |
| FR-10 | Checking out never approves the day — the record stays `PENDING` | `attendance.punch.ts:242` |
| FR-11 | `GET /today` returns `serverTime` so the client clock can be anchored to the server's | `attendance.service.ts` · `getToday`, `use-server-clock.ts` |

### Derived day grid

| # | Requirement | Source |
| --- | --- | --- |
| FR-12 | Status is computed per employee per date with fixed precedence: `NOT_TRACKED` → `PRESENT` → `ON_LEAVE` → `HOLIDAY` → `WEEKLY_OFF` → `ABSENT` (past) / `NOT_CHECKED_IN` (today or later) | `attendance.grid.ts:330-357` |
| FR-13 | A `REJECTED` record counts as no attendance at all — it falls through to `ABSENT` | `attendance.grid.ts:339` |
| FR-14 | Nothing is derived before `ATTENDANCE_GO_LIVE`, before the employee's `joiningDate`, or after a leaver's `lastWorkingDay` | `goLiveDate()`, `beforeTracking`, `afterLeaving` |
| FR-15 | A leaver with no recorded `lastWorkingDay` is clipped at today instead | `attendance.grid.ts:300` |
| FR-16 | Two holidays may share one date; their names are joined with ` · ` | `indexHolidays`, `Holiday @@unique([date, name])` |
| FR-17 | A `WORKING_DAY` holiday row cancels the weekly off for that date | `attendance.grid.ts:318-319` |
| FR-18 | A half-day leave narrows the expected shift window to the half actually worked, which flows into lateness, early-out, `expectedHours` and shortfall | `effectiveShift`, `shiftMidpoint` |
| FR-19 | The grid loads its sources in a **fixed number of queries regardless of headcount** | `loadGridSources` (4 parallel queries) |

### Amendments

| # | Requirement | Source |
| --- | --- | --- |
| FR-20 | An employee may amend only their **own** record, only within `MAX_REGULARISE_DAYS` (14), and only while it is not `APPROVED` | `regulariseAttendance` |
| FR-21 | A regularisation always forces the record back to `PENDING` and clears `approvedBy`/`approvedAt` | `attendance.corrections.ts:132-134` |
| FR-22 | HR correcting a record **settles it as `APPROVED`** immediately, with HR as approver | `correctAttendance` |
| FR-23 | HR may create a record for a day that has none; it is stored `source: MANUAL`, `approval: APPROVED` | `createManualAttendance` |
| FR-24 | Amended times are supplied as office-local `HH:mm` and converted to instants against the record's own date | `officeInstantOf` |
| FR-25 | Every amendment requires a free-text note (1–500 chars) | `attendance.validators.ts` |
| FR-26 | Derived fields (`workedHours`, `isLate`, `isEarlyOut`) are recomputed against the shift in force **on that date** | `applyTimes`, `shiftForDate` |

### Approval

| # | Requirement | Source |
| --- | --- | --- |
| FR-27 | The approver is the employee's `reportingManagerId`; when that is null, the record falls to HR / Super Admin | `assertCanDecide` |
| FR-28 | Nobody may approve their own record, including HR | `assertCanDecide:112` |
| FR-29 | HR and Super Admin can override any approver, so a record is never stuck behind an absent manager | `assertCanDecide:119` |
| FR-30 | A record already decided cannot be decided again (`409`) | `decideOne:310` |
| FR-31 | A day still running (checked in, not out, date ≥ today) cannot be decided (`409`) | `decideOne:313` |
| FR-32 | Rejecting requires a note; approving does not | `rejectSchema` / `approveSchema` |
| FR-33 | Bulk decisions accept 1–500 ids and return a **per-id result**, so one bad id does not void the batch | `bulkDecide`, `bulkDecisionSchema` |
| FR-34 | The approval queue labels each row with `ExceptionCode`s — labels only; they never filter the queue | `exceptionsFor` |
| FR-35 | Queue rows carry `agingDays` and a `stalled` flag (> `AGING_WARN_DAYS` = 3) and are ordered oldest first | `listApprovals`, `toApprovalItem` |
| FR-36 | A manager sees only their direct reports' records; HR/Super Admin see all | `listApprovals:196-201` |

### Holiday calendar

| # | Requirement | Source |
| --- | --- | --- |
| FR-37 | Any authenticated user can read the holiday calendar; only HR/Super Admin can write it | `attendance.routes.ts:90-93` |
| FR-37a | Correcting a day, adding a day, amending your own day and **rejecting** a day are refused (`409`) when that month's payroll is `APPROVED` or `DISBURSED`. A mistake found later is settled with an adjustment in the next payroll. **Approving** an old waiting day is still allowed, because a waiting day already counts as present and no pay changes | `holdForChange`, `decideOne` |
| FR-38 | Holiday writes are refused when the affected month's payroll is `APPROVED` or `DISBURSED` | `assertMonthNotLocked` |
| FR-39 | Moving a holiday checks the month lock on **both** the old and new date | `updateHoliday:116-117` |
| FR-40 | Any write touching a date ≤ today returns an **impact block** naming affected employee count, dates and months | `impactOf` |
| FR-41 | The same name cannot appear twice on one date (`409`), but two differently named holidays on one date are allowed | `Holiday @@unique([date, name])` |

### Rollups & notifications

| # | Requirement | Source |
| --- | --- | --- |
| FR-42 | The daily summary reports per-status totals, a per-employee row list, and a `conflicts` list of people who punched while on whole-day approved leave | `getDailySummary` |
| FR-43 | The monthly summary satisfies the identity `present + absent + onLeave + notCheckedIn === workingDays`, over fractions | `summariseDays` + `attendance.summary.test.ts` |
| FR-44 | `onLeave` is split into `onPaidLeave` / `onUnpaidLeave`; an unknown paid flag counts as **paid** (never deduct on missing data) | `summariseDays:358` |
| FR-45 | A missing check-out is counted (`missingCheckOut`) and its hours are **never guessed** from the shift end | `summariseDays:412-415` |
| FR-46 | The weekly summary rolls a ≤ 31-day range into per-day counts with a `kind` of `WORKING` / `WEEKLY_OFF` / `HOLIDAY` | `getWeeklySummary` |
| FR-47 | A daily 09:00 (office time) cron emails each approver who has something pending — never those with an empty queue | `jobs/index.ts`, `runApprovalsDigest` |
| FR-48 | A daily 09:30 cron emails employees whose *previous* day has a check-in but no check-out | `runMissingCheckOutNudge` |
| FR-49 | Approving or reverting a leave request re-judges the affected days' stored punch flags | `recomputePunchFlags`, called from `leave.service.ts:710,841` |

---

## User Flow

### A. Employee — an ordinary day

1. Signs in and opens **Attendance** (`/employee/attendance`).
2. The **punch card** shows a live clock ticking off the *server's* time, today's shift span ("9:00 AM – 6:00 PM (incl. 1h break)"), and a **Check in** button.
3. Taps **Check in** → the record is created server-side at the server's instant. The card flips to **Check out** and starts an elapsed counter ("1h 04m 12s").
4. If they arrived after 09:15 (start + grace), the card reads **"Late by 14 min"**.
5. At the end of the day they tap **Check out**. Hours are computed; a tag appears reading **"Awaiting review"**. Checking out does *not* approve the day.
6. Below, the **Attendance log** table (or **calendar** view) shows the month: date, check-in, check-out, hours, status, approval, and a **Fix this day** link where applicable. Four mini-stats show attendance %, late count, average hours/day, and a "Needs attention" tile that appears only when something needs action.

### B. Employee — a forgotten check-out

1. Next morning at 09:30 an email arrives: *"You didn't check out yesterday."*
2. They open Attendance; the affected row offers **Fix this day**.
3. A dialog asks for a check-in and/or check-out time (office local `HH:mm`) plus a mandatory **Reason**.
4. Copy states plainly: *"This goes to your manager for review. It cannot approve itself, because you are supplying a time nobody else recorded."*
5. On save the record returns to `PENDING`, flagged **REGULARISED**, and the manager is notified via the event feed.
6. Beyond 14 days, or once the record is approved, the link is unavailable and the server refuses with a message telling them to ask HR.

### C. Reporting Manager — working the queue

1. Opens `/manager/attendance`. Below their own punch card sits **Approvals for my team**, polling every 60 seconds.
2. Three tabs: **Needs review** / **Approved** / **Rejected**.
3. Each row leads with **why** it is there — "Late · No check-out", "Employee amended", "Worked an off day" — then employee, date, in–out, hours, and how long it has been waiting (rows over 3 days show a red "5d waiting" tag).
4. They tick rows (or **Select all**) and press **Approve**, or **Reject** — which opens a dialog demanding a reason.
5. Results come back per id: *"2 of 14 could not be decided: This record has already been decided."*
6. Each morning at 09:00 they get a digest email listing pending counts broken down by exception type, with the oldest ageing called out.

### D. HR Admin / Super Admin

1. Opens `/hr/attendance` or `/admin/attendance`. Sees everything a manager sees, org-wide, plus:
2. **Today** — a live board refreshed every minute: Present / Absent / On leave / Not in yet, a per-employee table, and an amber banner when someone checked in while on approved leave.
3. **Monthly summary** — the exact figures payroll will consume: present/working days, absent, leave, late, hours vs. expected, shortfall, and approval state per employee.
4. **Correct a record** — paste an attendance record id, then either **Log correction** (opens the same time dialog; settles the record as approved with HR's name on it) or **View history** (the full audit trail, oldest first).
5. **Holiday calendar** — add or delete holidays for the year. Adding a backdated holiday returns an amber banner: *"This affected 42 employees across 2026-07. Their attendance totals have changed."* A write into an already-paid month is refused with a `409` explaining why.

### E. Finance Officer

1. Opens `/finance/attendance`. Sees **no punch card, no queue, no correction tools** — Finance neither punches nor decides.
2. Sees the **monthly summary** (the payroll input) and, when anything is unapproved, a red block: *"N attendance records across the org are still awaiting review. Payroll cannot run for August 2026 until they are decided."*

---

## System Flow

### Check-in

```text
POST /api/attendance/check-in   (no body)
  → requireAuth  → requireRole(EMPLOYEE, REPORTING_MANAGER)
  → requireEmployeeForUser(userId)              403 if no Employee profile
  → now  = new Date()
    date = officeDateOf(now)                    APP_TIMEZONE, via Intl
  → shift    = resolveShift(employee, date, allShifts)
    expected = expectedWindowFor(...)           narrowed if a half-day leave is APPROVED
  → TRANSACTION
      INSERT Attendance { date, checkIn: now, isLate: computeIsLate(now, expected),
                          source: WEB, approval: PENDING }
      INSERT AttendanceAudit { action: CHECK_IN, changedBy: userId, after: {...} }
    COMMIT                                      P2002 → 409 "already checked in today"
  → describe(row, shift)                        adds holiday / weekly-off / leave context
  → 201 PunchResult
```

### Check-out

```text
POST /api/attendance/check-out  (no body)
  → find the most recent row with checkIn ≠ null AND checkOut = null   (order by date desc)
      none                        → 409 "You haven't checked in"
      elapsed > 18h               → 409 "…ask HR to correct it"
  → shift resolved for the RECORD's date (not today's)
  → expected window narrowed for any approved half-day leave on that date
  → TRANSACTION
      UPDATE Attendance { checkOut, workedHours, isEarlyOut }
      INSERT AttendanceAudit { action: CHECK_OUT, before, after }
    COMMIT
  → record stays PENDING
  → 200 PunchResult
```

### Reading a range (the derived grid)

```text
buildDayGrid(employees, from, to)
  → loadGridSources — 4 parallel queries, independent of headcount:
        Attendance   where employeeId IN (…) AND date BETWEEN from AND to
        LeaveRequest where status = APPROVED AND the range overlaps
        Holiday      where date BETWEEN from AND to
        Shift        (all)
  → resolveGrid (pure apart from officeToday()):
        index holidays by date  (names accumulate; WORKING_DAY sets an override flag)
        index leaves by employee|date  (boundary dates may be 0.5)
        for each employee × each date:
            shift = effectiveShift(resolveShift(...), leaveFraction, startSession)
            apply the precedence ladder → status
            emit an AttendanceDay
  → Map<employeeId, AttendanceDay[]>
```

### Decision (single or bulk)

```text
PATCH /api/attendance/:id/approve|reject   or   PATCH /api/attendance/approvals/bulk
  → requireRole(REPORTING_MANAGER, HR_ADMIN, SUPER_ADMIN)
  → per record:
        load record + employee.reportingManagerId
        assertCanDecide:
            actor is the subject                → 403 "cannot approve your own"
            actor is HR / SUPER_ADMIN           → allow
            actor.id === employee.reportingManagerId → allow
            otherwise                           → 403
        approval ≠ PENDING                      → 409 already decided
        open record dated today or later        → 409 day not finished
        TRANSACTION
            UPDATE Attendance { approval, approvedBy, approvedAt, approvalNote }
            INSERT AttendanceAudit { action: APPROVE|REJECT, before, after, note }
            emitEvent(attendance.decided)       — suppressed in bulk mode
        COMMIT
  → bulk only: ONE attendance.bulk_decided event covering only the ids that succeeded
  → 200  { id, approval }   |   [{ id, ok, error? }, …]
```

**Audit vs. event, deliberately different cardinalities:** bulk-approving a fortnight for 16 people writes **160 audit rows** (an audit trail must answer "who decided this specific day") and **exactly 1 event** (it was one thing a person did; 160 feed notifications would train everyone to ignore the feed). See the header comment in [attendance.events.ts](../../server/src/modules/attendance/attendance.events.ts).

### Leave-driven recompute

```text
Leave APPROVE or REVERT  (leave.service.ts)
  → inside the same transaction: recomputePunchFlags(tx, employeeId, startDate, endDate)
       load the employee's Attendance rows in range
       for each row: rebuild the expected window from leave APPROVED *at this moment*
                     re-derive isLate / isEarlyOut from the stored instants
                     write only if a flag actually changed
                     + AttendanceAudit { action: LEAVE_RECOMPUTE, changedBy: null }
```

Because the recompute always reads current approvals, **revert needs no inverse operation** — removing the approval and re-running re-judges against the full shift.

### Scheduled jobs

```text
cron 0  9 * * *  (APP_TIMEZONE)  runApprovalsDigest
    all PENDING records → bucket by approver email (reportingManager, else all active HR/Super Admin)
    per bucket: count, oldest ageing, exception breakdown → one email
    approvers with an empty queue are never emailed

cron 30 9 * * *  (APP_TIMEZONE)  runMissingCheckOutNudge
    yesterday's rows with checkIn ≠ null AND checkOut = null → one email each
```

Both are wrapped in `guard()`, which logs rather than throws — an unhandled rejection in a scheduled task would take the process down.

---

## Features

### 1. Web punch clock

No request body on either endpoint. A client-supplied timestamp is spoofable (change your laptop clock) and wrong the moment somebody opens the app from another timezone. The unique index on `(employeeId, date)` makes check-in a single atomic `INSERT` rather than a read-then-write race, so a double-tapped button hits a constraint instead of creating two rows.

`GET /today` returns `serverTime`, and the client's [use-server-clock.ts](../../client/components/attendance/use-server-clock.ts) computes an offset from it and ticks from there. Without this, a laptop three minutes fast shows "09:14, you're on time", the employee taps check in, the server records 09:17 and flags them late — and nothing in the logs explains the dispute. The offset is recomputed on every `/today` refetch (which happens on window focus), so it cannot drift in a tab left open all day. A separate `useOfficeDate` hook detects the day rolling over and triggers a refetch, so a dashboard left open overnight stops offering yesterday's check-out at 00:01.

The punch card is **never optimistic**: on a flaky connection an optimistic UI would tell somebody they are checked in when they are not, and they would find out on payday.

### 2. Derived day grid

The heart of the module. One `AttendanceDay` per employee per date, computed rather than stored. The precedence ladder is load-bearing at every position:

| Order | Condition | Status | Why this position |
| --- | --- | --- | --- |
| 1 | Before go-live / before joining / after exit | `NOT_TRACKED` | Nothing can be asserted about these days |
| 2 | An attendance row exists and is not `REJECTED` | `PRESENT` | A physical check-in beats a record — blocking a holiday check-in would leave someone who genuinely came in unable to log real work |
| 3 | Approved leave covers the date | `ON_LEAVE` | Leave outranks the weekly off so paid-leave accounting stays correct |
| 4 | A non-`WORKING_DAY` holiday exists | `HOLIDAY` | Names are joined when a date carries two |
| 5 | The date's weekday is in `shift.weeklyOffDays` and no `WORKING_DAY` override | `WEEKLY_OFF` | |
| 6 | Date is in the past | `ABSENT` | A rejected record lands here — it is not an attendance |
| 7 | Today or later | `NOT_CHECKED_IN` | Calling this `ABSENT` would report the whole company absent at 10 am |

Each day also carries `isWorkingDay`, `isOffDay`, `isHoliday`, `isWeeklyOff`, `expectedHours`, `leaveFraction`, `leaveIsPaid`, `unservedStatus`, `regularised`, `corrected` and `attendanceId` — enough for every consumer to reason without a second query.

**Query budget is a required characteristic, not an optimisation.** The naive per-employee-per-concern implementation would be over a thousand round trips for 500 people on one monthly summary, and that cost would get blamed on the derived design when it is really just the loop. `loadGridSources` issues four queries regardless of headcount, and a test asserts it.

### 3. Shifts and dated overrides

`Shift` holds `startTime`/`endTime` as `"HH:mm"` strings — a shift start is a time-of-day with no date and no timezone, and a `DateTime` would force both. `breakMinutes` sits **inside** the span: the 09:00–18:00 expectation is **9 elapsed hours** and nothing subtracts the break anywhere in the payroll path, so elapsed-vs-elapsed compares directly with no arithmetic.

`resolveShift` precedence:

1. Any shift with an `effectiveFrom`/`effectiveTo` window containing the date — **the narrowest window wins**, so a one-week override beats a one-month one. A dated shift is a *company-wide* override (this is exactly what Ramadan hours are, and it needs no per-employee reassignment).
2. The employee's assigned `shiftId`.
3. The shift named `General` (seeded: 09:00–18:00, 60 min break, 15 min grace, weekly off `[5]` = Friday). If it is missing, a legible error tells you to run the seed.

Per-employee dated assignment (a `ShiftAssignment` join table) is noted in the code as the upgrade path if departments ever diverge.

### 4. Half-day leave handling

`effectiveShift(shift, leaveFraction, startSession)` returns a **`Shift`-shaped value with one end moved to the midpoint**. Because it substitutes the input rather than adding a `leave` parameter to three functions, `shiftInfo`, `computeIsLate` and `computeIsEarlyOut` all come out right from one change — none of them learn about leave, they are simply handed a different window.

Consequences that fall out of this one substitution:

- Arriving at the midpoint on a first-half leave is **not late**.
- Leaving at the midpoint on a second-half leave is **not an early out**.
- `expectedHours` is 4.5 rather than 9, so 4.5 hours worked is a complete day, not a `SHORTFALL`.
- `leaveFraction` (0 / 0.5 / 1) is emitted on **every** day regardless of status — a half-day's whole problem is that the day is `PRESENT` *and* partly leave, and payroll has to see both.
- `unservedStatus` says what the unworked half counts as when nobody punched.

`shiftMidpoint` rounds rather than floors (09:00–17:45 is 525.5 minutes past start) and does **not** subtract `breakMinutes`, because lunch sits inside the span everywhere in this module.

### 5. Regularisation (employee self-service)

Overwhelmingly used for a forgotten check-out — the single most common failure of any web attendance system. Routing every one through HR buries them by the second week, and the person who actually knows when they left is the employee.

The trade is that they supply a time nobody witnessed, which is why:

- the record is forced back to `PENDING` with `approvedBy`/`approvedAt` cleared;
- `regularisedAt`/`regularisedNote` are set, surfacing a `REGULARISED` exception label to the approver;
- an `AttendanceAudit` row records who typed it, with the previous values;
- an `attendance.regularised` event fires at `WARNING` severity.

Bounded by `MAX_REGULARISE_DAYS = 14`, and blocked once the record is `APPROVED`.

### 6. HR correction and manual entry

`PATCH /api/attendance/:id` (correction) and `POST /api/attendance/manual` (create). Same machinery as regularisation, opposite trust level: **the employee is *requesting* a change to their own record and cannot grant it; HR is *making* one.**

Both settle the record as `APPROVED` with HR as the approver — HR outranks the manager in this chain, so a corrected record is settled rather than parked in a queue whose owner has already been overruled. Manual entries are stamped `source: MANUAL`, which surfaces a `MANUAL_ENTRY` exception label.

Both emit `attendance.corrected` with the employee as subject. Notifying the employee on a manual creation is deliberate and beyond the original plan: *an employee who is never told HR manufactured an attendance record for them is exactly the employee who should be able to query it.*

### 7. Approval queue

Documented at length in the header of [attendance.approval.ts](../../server/src/modules/attendance/attendance.approval.ts). Two design decisions are worth restating for stakeholders:

**No auto-approval, ever.** A web punch proves identity and server time, never that the person was at work. The only thing that makes the record trustworthy is a manager or HR who *saw* them confirming it.

**Anomaly-based filtering was tried and removed.** It fails in exactly the way that matters: a punch faked from home produces a flawless record — on time, full hours — and would sail through unseen, while an honest colleague who arrived seven minutes late got scrutinised. Anomaly-shaped filtering is inversely correlated with the risk it is meant to catch. `exceptionsFor` survives that removal but only *labels* rows; it never shortens the list.

The eight exception codes:

| Code | Meaning | UI label |
| --- | --- | --- |
| `LATE` | Arrived past start + grace | Late |
| `EARLY_OUT` | Left before end − grace | Left early |
| `MISSING_CHECKOUT` | Check-in with no check-out | No check-out |
| `SHORTFALL` | Closed day, hours < expected | Short hours |
| `LEAVE_CONFLICT` | Approved leave covers the date | On approved leave |
| `WORKED_OFF_DAY` | Holiday or weekly off | Worked an off day |
| `REGULARISED` | The employee supplied the time | Employee amended |
| `MANUAL_ENTRY` | HR created the record | Entered by HR |

`MISSING_CHECKOUT` and `SHORTFALL` are mutually exclusive by construction — a missing check-out is not double-reported as a shortfall.

**Bulk is first-class, not a convenience.** A manager with 20 reports faces hundreds of records a month; one-at-a-time approval gets abandoned within a week, and an abandoned approval step blocks payroll while providing no oversight at all. Hence per-id results (max 500 ids) so one already-decided record does not void a batch of 40.

### 8. Holiday calendar

Four types:

| Type | Effect on the grid |
| --- | --- |
| `GENERAL` | Takes the day off |
| `EXECUTIVE_ORDER` | Takes the day off |
| `OPTIONAL` | Takes the day off |
| `WORKING_DAY` | **Cancels the weekly off** for that date |

`WORKING_DAY` exists because the Bangladesh cabinet cancelled the 2026-05-23 weekly holiday when it extended Eid-ul-Azha to seven days, and a calendar that can only take days away cannot express that. The seed ships the 2026 gazette as a starting point; lunar dates move on moon sighting and the government amends its own gazette mid-year, so **HR owns the calendar from there**.

The **impact block** is returned on any write touching a date ≤ today. Because the grid is derived, such a write instantly rewrites every employee's status for that date with no migration, no warning and no trace — so the UI states the consequence, since it is invisible on the screen where it happens and lands in a different module entirely.

Deleting a `WORKING_DAY` row is the one delete whose effect is the opposite of every other: it takes a working day *away* by restoring the weekly off.

### 9. Summaries

**Daily** (`getDailySummary`) — totals, per-employee rows, and a `conflicts` list. Checking in while on approved leave is allowed rather than blocked; it surfaces here for a human to resolve. A half-day leave is *expected* to have a check-in for the other half, so it is filtered out of conflicts — only a whole-day leave with a punch against it is surfaced.

**Weekly** (`getWeeklySummary`) — per-day counts across the caller's roster, capped at 31 days. Each day carries a `kind`, because a zero `present` on a `HOLIDAY` is not the same fact as a zero on a `WORKING` day, and a chart that cannot tell them apart invites the wrong question at the wrong standup. `kind` is resolved roster-wide (a day is `WORKING` if it was a scheduled working day for *anyone*), since shifts can differ. **This function has no HTTP route** — it is consumed only by the manager dashboard.

**Monthly** (`getMonthlySummary` → `summariseDays`) — **the payroll contract**. 22 fields per employee per month. Payroll imports this rather than re-deriving from `Attendance` rows, because status is computed, so this function *is* the source of truth; a second implementation of the day grid would drift, and the one living in payroll would be the one nobody tests.

Invariants it maintains:

- `present + absent + onLeave + notCheckedIn === workingDays` — holds over fractions, and is the denominator payroll divides by.
- `onPaidLeave + onUnpaidLeave === onLeave`.
- `workedOnOffDays` sits **outside** that identity: a Friday somebody chose to work is not a day the roster scheduled, and folding it into `present` would inflate payroll's denominator.
- A rejected record contributes to `rejected` and to **nothing else** — none of its flags or hours may feed a statistic, or payroll would be handed time that was explicitly refused.
- A holiday landing on the weekly off counts once, as a holiday.
- All fractional counters are rounded to 2 dp, because three half-days sum to `1.5000000000000002` without it and that number reaches a payslip.

### 9b. Reports (added 2026-08-25)

`GET /api/attendance/report` — `attendance.report.ts`. The daily, weekly, monthly and custom-range reports HR asked for are **one range query with different bounds**, so there is one endpoint rather than four. Four would have been four places for the counting rules to drift, and the counting rules are the part that reaches payroll.

| Parameter | Values | Notes |
|---|---|---|
| `from`, `to` | `YYYY-MM-DD` | **Required.** A report that defaults to a server-chosen range puts a date on a printed document nobody asked for. |
| `granularity` | `summary` (default), `daily` | `summary` is one row per employee; `daily` is one row per employee per day. Exactly one of `rows` / `days` is ever populated. |
| `employeeId` | uuid | Optional. |
| `format` | `json` (default), `csv` | `csv` sets `Content-Disposition: attachment`. |

Load-bearing details:

- **`MAX_REPORT_DAYS` is 366**, where the weekly chart caps at 31. A report is a deliberate, occasional act; the weekly chart is polled by every open dashboard. The cost is still headcount × days, so this is a real ceiling — 366 is "the financial year I am closing".
- **Scoping goes through `rosterFor`, never through the query.** An `employeeId` applied inside the Prisma `where` would let a manager report on somebody outside their team. Filtering the roster *after* it is resolved makes that a 404 instead. This is why the route is `requireAuth` rather than `requireRole` — an employee legitimately exports their own attendance.
- **Totals are rolled up through `summariseDays`**, the same function payroll trusts, never re-added from the flat day list. Half-days are fractional and would double-count.
- `NOT_TRACKED` days are omitted from `daily` rather than printed blank — a blank row reads as an absence.
- The CSV is prefixed with a **UTF-8 BOM**, or Excel on Windows renders every Bengali name as mojibake.

CSV quoting lives in `server/src/utils/csv.ts`, shared with the payroll bank file, which previously owned the only implementation.

### 10. Audit trail

`AttendanceAudit` is deliberately kept separate from the polymorphic `AuditLog` table the rest of the system uses (assets, costs, payroll, expenses, settlements) — it has a real FK to `Attendance` with `onDelete: Cascade`, which a polymorphic table cannot express.

Seven actions: `CHECK_IN`, `CHECK_OUT`, `REGULARISE`, `CORRECT`, `APPROVE`, `REJECT`, `LEAVE_RECOMPUTE`. Each row carries `before`/`after` JSON of **only the fields that changed**, not whole snapshots. Every write is inside the same transaction as the change it records — a write that succeeds without its audit row is a bug.

The row's own `correctedBy`/`correctedAt`/`correctionNote` hold only the *most recent* edit; the dispute that matters is always about the value before someone changed it, which is what the audit table preserves.

### 11. Reports (`GET /api/attendance/report`)

Added 2026-08-25, from the user's module review. **The four "report types" HR asked for — daily, weekly, monthly, custom range — are one range query with different bounds**, so there is one endpoint and one panel rather than four of each. Four would have been four places for the same numbers to disagree.

`attendance.report.ts` reads the same derived day grid as everything else and rolls up through `summariseDays`, so a report can never contradict the payroll contract in §9. Nothing is recomputed.

Two granularities, because two genuinely different documents are wanted:

| `granularity` | Shape | Answers |
|---|---|---|
| `summary` (default) | one row per employee, totalled over the range | "who is short this week" |
| `daily` | one row per employee per day | "what happened on the 14th" |

Exactly one of `rows` and `days` is ever populated; `totals` is always present and is the **only** place the client reads aggregate figures from — half-days are fractional, and a browser that sums them itself produces `1.5000000000000002` in a printed report.

Three things worth knowing:

- **`MAX_REPORT_DAYS` is 366**, where the dashboard rollups cap at 31. A report is a deliberate act with somebody waiting on a file; the weekly chart is polled by every open dashboard. The cost is still headcount × days, so the ceiling is real — 366 is "the financial year I am closing".
- **Scoping goes through `rosterFor`, never through the query.** An `employeeId` filter is applied *after* that call, so asking for somebody outside your roster is a `404` rather than their attendance. This is why the route is `requireAuth` and not `requireRole`: an employee can export their own attendance, a manager only their team's.
- **`format=csv`** returns the same report as a file, prefixed with a UTF-8 BOM. Without the BOM every Bengali name in the Name column arrives as mojibake in Excel on Windows, which is every machine that will open it. Quoting is `utils/csv.ts`, shared with the payroll bank file — a name like `Karim, Md.` would otherwise shift every later column by one.

`NOT_TRACKED` days are omitted from `days` rather than printed blank: a day before go-live or outside employment is not a fact about that employee, and a blank row reads as an absence.

### 12. Notifications

Four event types (`attendance.decided`, `attendance.bulk_decided`, `attendance.corrected`, `attendance.regularised`) and two emails. Emails share the auth module's transport including its dev-mode fallback: **with no `SMTP_HOST` configured they log to the console instead of sending**, which is what makes the jobs runnable locally. In production this repo has no SMTP configured, so these appear in `heroku logs` only.

---

## User Roles & Permissions

Role constants are defined in [attendance.routes.ts:31-42](../../server/src/modules/attendance/attendance.routes.ts#L31-L42):

```ts
STAFF_ROLES    = [EMPLOYEE, REPORTING_MANAGER]                  // hold attendance / punch
APPROVER_ROLES = [REPORTING_MANAGER, HR_ADMIN, SUPER_ADMIN]     // decide a record
HR_ROLES       = [HR_ADMIN, SUPER_ADMIN]                        // correct, audit, holidays, shifts
```

| Capability | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | SUPER_ADMIN | FINANCE_OFFICER |
| --- | :-: | :-: | :-: | :-: | :-: |
| Check in / check out | ✅ | ✅ | ❌ | ❌ | ❌ |
| View `/today` | ✅ | ✅ | ❌ | ❌ | ❌ |
| View own attendance (`/me`) | ✅ | ✅ | ❌ | ❌ | ❌ |
| View another employee's history | Self only | Self + direct reports | ✅ All | ✅ All | ✅ All |
| Daily / monthly summary | Own row only | Self + direct reports | ✅ Org-wide | ✅ Org-wide | ✅ Org-wide |
| Regularise own record | ✅ | ✅ | ❌ | ❌ | ❌ |
| Approve / reject | ❌ | Direct reports only | ✅ Any (not own) | ✅ Any (not own) | ❌ |
| Bulk decide | ❌ | Direct reports only | ✅ | ✅ | ❌ |
| View approvals queue | ❌ | Own reports | ✅ Org-wide | ✅ Org-wide | ❌ |
| Correct any record | ❌ | ❌ | ✅ | ✅ | ❌ |
| Create a manual record | ❌ | ❌ | ✅ | ✅ | ❌ |
| Read a record's audit trail | ❌ | ❌ | ✅ | ✅ | ❌ |
| Read the holiday calendar | ✅ | ✅ | ✅ | ✅ | ✅ |
| Create / update / delete holidays | ❌ | ❌ | ✅ | ✅ | ❌ |
| List shifts | ❌ | ❌ | ✅ | ✅ | ❌ |

Notes on how this is enforced:

- **HR_ADMIN and SUPER_ADMIN cannot punch.** They are not in `STAFF_ROLES`, and `requireEmployeeForUser` would additionally 403 an account with no Employee profile.
- Some routes are `requireAuth` only and scope **inside the service**, because the rule differs per role rather than per route: `/history/:employeeId` (`assertCanViewEmployee`), `/summary/daily`, `/summary/monthly` (`rosterFor`), `GET /holidays`.
- An `EMPLOYEE` asking for a summary gets a **one-row roster rather than a 403**, so the route shape stays uniform and the client needs no special case.
- Role alone is never sufficient for a decision: `assertCanDecide` re-checks entitlement per record.
- The approver rule needs no role special-case for "who approves the manager?" — a manager is an Employee like any other, so a manager with somebody above them is approved by that person, and one at the top of a line falls to HR. It falls out of the org chart.
- Resigned / terminated employees drop off every roster (`employmentStatus IN (ACTIVE, ON_LEAVE)`) rather than accruing absences.
- The client mirrors these role lists by hand in [attendance-page.tsx:41-45](../../client/components/attendance/attendance-page.tsx#L41-L45); the server is the enforcement point.

---

## Inputs

### From the employee

| Input | Required | Format | Where |
| --- | --- | --- | --- |
| Check-in | — | *no body at all* | `POST /check-in` |
| Check-out | — | *no body at all* | `POST /check-out` |
| Regularise · `checkIn` | Conditional* | `HH:mm`, office local, `00:00`–`23:59` | `PATCH /me/:id/regularise` |
| Regularise · `checkOut` | Conditional* | `HH:mm`, office local | same |
| Regularise · `note` | ✅ | 1–500 chars | same |

\* at least one of `checkIn` / `checkOut` must be present.

### From the approver

| Input | Required | Format |
| --- | --- | --- |
| Approve · `note` | ❌ | ≤ 500 chars |
| Reject · `note` | ✅ | 1–500 chars |
| Bulk · `ids` | ✅ | 1–500 non-empty strings |
| Bulk · `decision` | ✅ | `APPROVE` \| `REJECT` |
| Bulk · `note` | Conditional | required (non-blank) when `decision = REJECT` |

### From HR

| Input | Required | Format |
| --- | --- | --- |
| Correction · `checkIn` / `checkOut` | Conditional* | `HH:mm` office local |
| Correction · `note` | ✅ | 1–500 chars |
| Manual · `employeeId` | ✅ | non-empty string |
| Manual · `date` | ✅ | `YYYY-MM-DD` |
| Manual · `checkIn` / `checkOut` | Conditional* | `HH:mm` office local |
| Manual · `note` | ✅ | 1–500 chars |
| Holiday · `name` | ✅ | 1–200 chars |
| Holiday · `date` | ✅ | `YYYY-MM-DD` |
| Holiday · `type` | ❌ | `GENERAL` (default) \| `EXECUTIVE_ORDER` \| `OPTIONAL` \| `WORKING_DAY` |
| Holiday update | ✅ | any subset of the above; at least one field |

### Query parameters

| Parameter | Endpoints | Format / bounds | Default |
| --- | --- | --- | --- |
| `from`, `to` | `/me`, `/history/:employeeId` | `YYYY-MM-DD` | current office month |
| `date` | `/summary/daily` | `YYYY-MM-DD` | office today |
| `month` | `/summary/monthly` | integer 1–12 | current office month |
| `year` | `/summary/monthly`, `/holidays` | integer 2000–2100 | current office year |
| `status` | `/approvals` | `PENDING` \| `APPROVED` \| `REJECTED` | `PENDING` |
| `minAgingDays` | `/approvals` | integer 0–365 | none |

### Configuration / environment

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_TIMEZONE` | The office timezone that decides every business date | `Asia/Dhaka` |
| `ATTENDANCE_GO_LIVE` | `YYYY-MM-DD` floor; nothing is derived before it. **Required — no default** | — |
| `CLIENT_ORIGIN` | Base URL for links in notification emails | see `config/env.ts` |
| `SMTP_HOST` | When unset, emails are logged to console instead of sent | unset |

> **Operational warning (from `CLAUDE.md`):** `ATTENDANCE_GO_LIVE` must move whenever the database is reset. The seed creates no attendance records, so any earlier date derives `ABSENT` for every employee for every working day since.

### Reference data

| Source | Content |
| --- | --- |
| `Shift` table | Seeded with `General` (09:00–18:00, 60 min break, 15 min grace, Friday off). Dated overrides are created directly in the DB — **there is no HTTP write endpoint for shifts.** |
| `Holiday` table | Seeded with the Bangladesh 2026 gazette; maintained live by HR |
| `Employee.shiftId` | Optional per-employee shift assignment (picker fed by `GET /shifts`) |
| `Employee.reportingManagerId` | Determines the approver |
| `Employee.joiningDate` / `lastWorkingDay` / `employmentStatus` | Determine the tracking window |
| `LeaveRequest` (`status = APPROVED`) | Determines `ON_LEAVE`, the expected window, and paid/unpaid split |

---

## Outputs

### `PunchResult` (check-in / check-out)

`attendanceId`, `date`, `checkIn`, `checkOut`, `workedHours`, `isLate`, `isEarlyOut`, `approval`, `status`, `isHoliday`, `holidayName`, `isWeeklyOff`, `onApprovedLeave`, `leaveTypeName`, `shift`. Carries the derived context the punch card needs — "you're working a holiday", "you have approved leave today" — without a second round trip.

### `TodayAttendance` (`GET /today`)

Adds `serverTime` (anchors the client clock), `canCheckIn`, `canCheckOut` (**never inferred by the client — the server owns what "today" is**) and `detail`.

### `AttendanceDay[]` (`/me`, `/history/:employeeId`)

One entry per calendar date in range. Full field list in [attendance.types.ts:42-102](../../server/src/modules/attendance/attendance.types.ts#L42-L102).

### `DailySummary` (`/summary/daily`)

```text
{ date,
  totals:   { present, late, absent, onLeave, holiday, weeklyOff, notCheckedIn, pendingApproval },
  rows:     [ { employee, status, checkIn, checkOut, workedHours, isLate, isEarlyOut, approval, detail } ],
  conflicts:[ { employeeId, fullName, reason: "CHECKED_IN_WHILE_ON_LEAVE" } ] }
```

### `MonthlyAttendanceSummary[]` (`/summary/monthly`)

| Field | Meaning |
| --- | --- |
| `workingDays` | Scheduled working days: range − weekly offs − holidays + `WORKING_DAY` overrides, clipped to employment and go-live |
| `present`, `absent`, `notCheckedIn` | Fractional; part of the four-term identity |
| `onLeave` | Total leave days, fractional |
| `onPaidLeave` / `onUnpaidLeave` | The split payroll's deduction rule needs — `lopDays = absent + onUnpaidLeave` |
| `late`, `earlyOut` | Flag counts (rejected records excluded) |
| `holidays`, `weeklyOffs` | Off-day counts |
| `workedOnOffDays` | Check-ins on an off day — outside the working-day identity |
| `workedHours`, `expectedHours`, `shortfallHours` | Elapsed vs. elapsed, 2 dp |
| `missingCheckOut` | Days with a check-in and no check-out — never guessed |
| `pendingApproval` | **Payroll gate**: a month with any of these must not be run |
| `approved`, `rejected`, `regularised` | Review outcomes |

### `ApprovalItem[]` (`/approvals`)

Adds `exceptions: ExceptionCode[]`, `agingDays`, `stalled`, `regularised`, `regularisedNote` to the record's own fields.

### Bulk decision

`[{ id, ok, error? }, …]` at HTTP `200` — one bad id must not void the batch.

### Holiday writes

`{ holiday, impact?: { affectedEmployees, affectedDates[], monthsTouched[] } }`. `DELETE` returns `200` with the impact block rather than `204`, because the caller needs to be told how many people's totals just changed.

### Audit trail (`/:id/audit`)

`[{ id, action, changedBy, changedAt, before, after, note }]`, oldest first.

### Side-effect outputs

- `AttendanceAudit` rows — one per mutation, in-transaction.
- `Event` rows — `attendance.decided`, `attendance.bulk_decided`, `attendance.corrected`, `attendance.regularised`.
- Emails — approvals digest (09:00), missing check-out nudge (09:30).

---

## Validation Rules

### Schema-level (Zod, [attendance.validators.ts](../../server/src/modules/attendance/attendance.validators.ts))

| Rule | Detail |
| --- | --- |
| Date format | `^\d{4}-\d{2}-\d{2}$`; `parseDateOnly` additionally rejects dates that parse but roll over (e.g. `2026-02-30`) |
| Time format | `^([01]\d\|2[0-3]):([0-5]\d)$` — 24-hour office-local `HH:mm` |
| At least one time | Every amendment path (`regularise`, `correct`, `manual`) requires `checkIn` or `checkOut` |
| Note length | 1–500 where required; ≤ 500 where optional |
| Reject requires a reason | Both single reject and bulk reject |
| Bulk size | 1–500 ids |
| `month` | integer 1–12 · `year` integer 2000–2100 · `minAgingDays` integer 0–365 |
| Holiday name | 1–200 chars |
| Holiday update | must contain at least one field |

### Business-level (services)

| Rule | Enforcement | Failure |
| --- | --- | --- |
| Only accounts with an Employee profile may hold attendance | `requireEmployeeForUser` | `403` |
| One record per employee per date | DB unique index + `P2002` handling | `409` |
| Check-out requires an open check-in | `checkOut` | `409 "You haven't checked in"` |
| An open check-in older than 18 h must be corrected by HR | `MAX_OPEN_SHIFT_HOURS` | `409` |
| Check-out must be strictly after check-in | `applyTimes:62` | `400` |
| Self-amendment only, within 14 days, and not once approved | `regulariseAttendance` | `403` / `409` |
| Never approve your own record | `assertCanDecide` | `403` |
| Only the reporting manager (or HR/Super Admin) may decide | `assertCanDecide` | `403` |
| A decided record cannot be re-decided | `decideOne` | `409` |
| A day still running cannot be decided | `decideOne` | `409` |
| Range end must not precede range start | `resolveRange` | `400` |
| Weekly range ≤ 31 days | `getWeeklySummary` | `400` |
| Holiday writes blocked in an `APPROVED`/`DISBURSED` payroll month | `assertMonthNotLocked` | `409` |
| A moving holiday checks both months | `updateHoliday` | `409` |
| No duplicate (date, name) holiday | DB unique + `P2002` | `409` |
| Manual entry needs an existing employee | `createManualAttendance` | `404` |
| Audit trail is HR-only | route `requireRole` + service re-check | `403` |
| The `General` shift must exist | `resolveShift` | `500` with a legible "run the seed" message |

### Client-side validation

- The amendment dialog disables submit until at least one time **and** a non-blank note are present; note is capped at 500 chars by `maxLength`.
- "Fix this day" is offered only when the day has a record, a check-in, **no check-out**, is not `APPROVED`, and is within 14 days. The server accepts a broader set (a check-in-only amendment is valid server-side) — the client is the narrower gate.
- The add-holiday dialog requires a non-blank name and a date.

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Auth** (`requireAuth`, `requireRole`, `AccessTokenPayload`) | Every route |
| **Employee** | `joiningDate`, `employmentStatus`, `shiftId`, `lastWorkingDay`, `reportingManagerId`, `userId`, `user.email` |
| **Leave** | `LeaveRequest` where `status = APPROVED`, and `leaveType.{name,isPaid}` — drives `ON_LEAVE`, the expected window, and the paid/unpaid split |
| **Event** (`emitEvent`) | Four attendance event types |
| `utils/month-lock` | Blocks holiday writes into a paid month |
| `utils/mailer` | Shared transport with dev-mode console fallback |
| `utils/dates` | `parseDateOnly`, `formatDateOnly`, `addDays`, `MS_PER_DAY`, `formatShortDate` |
| `config/env` | `APP_TIMEZONE`, `ATTENDANCE_GO_LIVE`, `CLIENT_ORIGIN` |
| `config/prisma` | The single `PrismaClient` singleton |

### Modules that depend on this one

| Consumer | What it imports | Why it matters |
| --- | --- | --- |
| **Payroll** — `payroll.preflight.ts:139` | `getMonthlySummary` | **Blocker 2 · `UNAPPROVED_ATTENDANCE`** — pending records by name stop a run |
| **Payroll** — `payroll.service.ts:484` | `getMonthlySummary` | `lopDays = absent + onUnpaidLeave` → pro-rates gross salary |
| **Settlement** — `settlement.service.ts:151` | `getMonthlySummary` | Same gate for a leaver's exit month; also reads the grid via `pendingSalary` |
| **Leave** — `leave.service.ts:710,841` | `recomputePunchFlags` | Approving/reverting leave re-judges stored punch flags |
| **Leave** — `leave.accrual.ts:98` | `buildDayGrid`, `goLiveDate` | §117 earned leave counts the **worked fraction** of `PRESENT` days |
| **Employee** — `employee.insights.ts` | `buildDayGrid`, `summariseDays`, `goLiveDate` | Attendance-rate and late-arrival trend charts on the profile |
| **Dashboard — manager** | `getMonthlySummary`, `getWeeklySummary`, `listApprovals`, `officeToday` | Team attendance card, weekly chart, approvals card |
| **Dashboard — employee** | `getToday`, `getMonthlySummary` | Time-clock widget, attendance stat |
| **Dashboard — HR** | `getDailySummary`, `officeToday` | Today's board |
| **Dashboard — admin** | `prisma.attendance` counts, `officeToday` | Attendance backlog card ("a payroll problem dressed as an attendance one") |
| **Dashboard — finance** | `officeToday`, preflight blocker labels | Payroll readiness |

### Database entities

| Table / enum | Role | Introduced |
| --- | --- | --- |
| `Attendance` | One row per employee per date **only when something happened**. `@@unique([employeeId, date])`, indexes on `date` and `approval` | `20260727104524_init`, extended `20260729131623_attendance_management` |
| `AttendanceAudit` | Append-only change log, FK to `Attendance` `onDelete: Cascade`, index `(attendanceId, changedAt)` | `20260729131623_attendance_management` |
| `Shift` | Named shift windows + weekly offs + optional date override window. `name` unique, index `(effectiveFrom, effectiveTo)` | `20260729131623_attendance_management` |
| `Holiday` | The calendar. `@@unique([date, name])`, index on `date` | `init`, `type` column added `20260729131623` |
| `AttendanceApproval` enum | `PENDING` \| `APPROVED` \| `REJECTED` | `AUTO_APPROVED` removed in `20260729162449_remove_auto_approval` |
| `AttendanceSource` enum | `WEB` \| `MANUAL` \| `RFID` \| `FACE` \| `FINGERPRINT` | `20260729131623` |
| `HolidayType` enum | `GENERAL` \| `EXECUTIVE_ORDER` \| `OPTIONAL` \| `WORKING_DAY` | `20260729131623` |
| `Employee.shiftId` | FK to `Shift` (nullable → `General` fallback) | — |
| `Employee.deviceUserId` | Unique nullable column reserved for biometric/RFID device mapping. **No code reads or writes it today** | `20260729131623` |
| `LeaveRequest`, `LeaveType` | Read-only inputs to the grid | Leave module |
| `PayrollRun` | Read by `assertMonthNotLocked` | Payroll module |

### External integrations

- **SMTP** — optional. Unset `SMTP_HOST` logs instead of sending.
- **node-cron 4** — two scheduled tasks, timezone pinned to `APP_TIMEZONE` (`scheduled: false` no longer exists in v4; `schedule()` starts immediately).
- **Biometric / RFID hardware** — the `AttendanceSource` enum and `Employee.deviceUserId` anticipate it, but **no ingestion path is implemented**. Not identifiable from current implementation whether one is planned.

### API endpoints

All mounted at `/api/attendance` ([app.ts:47](../../server/src/app.ts#L47)). All require authentication.

| Method | Path | Role gate | Body | Success | Purpose |
| --- | --- | --- | --- | --- | --- |
| `POST` | `/check-in` | `EMPLOYEE`, `REPORTING_MANAGER` | *none* | `201` | Punch in |
| `POST` | `/check-out` | `EMPLOYEE`, `REPORTING_MANAGER` | *none* | `200` | Punch out |
| `GET` | `/today` | `EMPLOYEE`, `REPORTING_MANAGER` | — | `200` | Punch-card state + `serverTime` |
| `GET` | `/me?from&to` | `EMPLOYEE`, `REPORTING_MANAGER` | — | `200` | Own day grid |
| `GET` | `/history/:employeeId?from&to` | *any authed* (scoped in service) | — | `200` | Another employee's day grid |
| `GET` | `/summary/daily?date` | *any authed* (scoped) | — | `200` | Today's board |
| `GET` | `/summary/monthly?month&year` | *any authed* (scoped) | — | `200` | **The payroll contract** |
| `PATCH` | `/me/:id/regularise` | `EMPLOYEE`, `REPORTING_MANAGER` | `{ checkIn?, checkOut?, note }` | `200` | Employee self-amendment |
| `POST` | `/manual` | `HR_ADMIN`, `SUPER_ADMIN` | `{ employeeId, date, checkIn?, checkOut?, note }` | `201` | HR creates a record |
| `PATCH` | `/approvals/bulk` | `REPORTING_MANAGER`, `HR_ADMIN`, `SUPER_ADMIN` | `{ ids[], decision, note? }` | `200` | Bulk decide |
| `GET` | `/approvals?status&minAgingDays` | `REPORTING_MANAGER`, `HR_ADMIN`, `SUPER_ADMIN` | — | `200` | The queue |
| `PATCH` | `/:id/approve` | approvers (re-checked per record) | `{ note? }` | `200` | Approve one |
| `PATCH` | `/:id/reject` | approvers (re-checked per record) | `{ note }` | `200` | Reject one |
| `GET` | `/:id/audit` | `HR_ADMIN`, `SUPER_ADMIN` | — | `200` | Change history |
| `PATCH` | `/:id` | `HR_ADMIN`, `SUPER_ADMIN` | `{ checkIn?, checkOut?, note }` | `200` | HR correction (settles as approved) |
| `GET` | `/shifts` | `HR_ADMIN`, `SUPER_ADMIN` | — | `200` | Shift picker for employee forms |
| `GET` | `/holidays?year` | *any authed* | — | `200` | Read the calendar |
| `POST` | `/holidays` | `HR_ADMIN`, `SUPER_ADMIN` | `{ name, date, type? }` | `201` | Add a holiday |
| `PATCH` | `/holidays/:id` | `HR_ADMIN`, `SUPER_ADMIN` | partial holiday | `200` | Edit a holiday |
| `DELETE` | `/holidays/:id` | `HR_ADMIN`, `SUPER_ADMIN` | — | `200` + impact | Remove a holiday |

**Not exposed over HTTP:** `getWeeklySummary` (dashboard-internal only), and any create/update/delete for `Shift` — shifts are managed via seed or direct database access.

Errors are normalised by `middleware/errorHandler.ts` into `{ error: string }`.

---

## Edge Cases

### Time and timezone

| Case | Handling |
| --- | --- |
| Server runs in UTC or US-East | Business date always comes from `APP_TIMEZONE` via `Intl`. `new Date().toISOString().slice(0,10)` is **banned** in this module |
| Node renders midnight as "24" | `hourCycle: "h23"` is used explicitly; otherwise a 00:30 arrival would sort as the latest of the day |
| Work runs past midnight | Check-out closes the most recent *open* row, not today's; `computeIsEarlyOut` returns `false` when the check-out lands on a different office day |
| A grace window crossing midnight | `addMinutesToTime` / `subtractMinutesFromTime` **clamp** at `23:59` / `00:00` rather than wrapping. Night shifts are not modelled; wrapping would silently mark everyone on time |
| DST, should `APP_TIMEZONE` ever move somewhere observing it | `officeInstantOf` measures the offset from the date itself by round-tripping a midday probe rather than hard-coding it |
| 09:15:47 with 15 minutes' grace | On time — `officeTimeOf` truncates seconds, so a policy stated in whole minutes is enforced in whole minutes |

### Punching

| Case | Handling |
| --- | --- |
| Double-tapped check-in button | Unique index → `P2002` → `409 "You have already checked in today"`. The client treats "already checked in" as success and refetches |
| Forgot to check out, tries next day | The 18-hour guard fires: `409 "…ask HR to correct it"`. Closing silently would put an 18-hour shift into payroll unreviewed |
| Check-in on a holiday or weekly off | Allowed. The day is `PRESENT` with `isWorkingDay: false`, counted as `workedOnOffDays`, and labelled `WORKED_OFF_DAY` in the queue |
| Check-in while on approved leave | Allowed, never blocked — a `409` would leave someone who genuinely came in unable to record real work. Surfaces in `DailySummary.conflicts` and as `LEAVE_CONFLICT` |
| Half-day conflict | A half-day leave is *expected* to carry a punch for the other half, so it is excluded from `conflicts` |
| Dashboard left open overnight | `useOfficeDate` detects the rollover and refetches |
| Account with no Employee profile | `403 "This account has no employee profile, so it cannot record attendance"` |

### The derived grid

| Case | Handling |
| --- | --- |
| Employee joined years before go-live | `NOT_TRACKED` before `ATTENDANCE_GO_LIVE` — without this floor the first monthly summary payroll ever saw would be wrong for the whole company |
| Mid-month joiner | `NOT_TRACKED` before `joiningDate`; the working-day identity still holds |
| Leaver with a recorded `lastWorkingDay` | Tracked up to and **including** it — the last working day is worked. Settlement's `pendingSalary` reads this same grid |
| Leaver with no exit date recorded | Falls back to clipping at today, so they do not start reporting absences retroactively |
| Stray `lastWorkingDay` on an `ACTIVE` employee | Ignored — `hasLeft` gates the clip |
| Leave approved after the fact | The grid re-derives on read: `ABSENT` silently becomes `ON_LEAVE`, no backfill job, no window in which payroll deducts for a granted day |
| Two holidays on one date | Names joined with ` · ` (2026-05-01 is both May Day and Buddha Purnima) |
| Holiday landing on the weekly off | Counted once, as a holiday |
| `WORKING_DAY` row deleted | The weekly off returns — a working day is taken *away*, the opposite of every other delete |
| `General` shift missing | Legible `Error: No "General" shift exists — run the seed before using attendance` |

### Approval

| Case | Handling |
| --- | --- |
| A manager resigns, goes on leave, or is slow | HR / Super Admin override anyone — a stuck record blocks payroll |
| An employee has no reporting manager | Falls to HR by the same rule, at decision time *and* in the digest |
| Self-referential `reportingManagerId` (data-entry slip) | Self-approval is refused before any role check |
| Bulk batch containing an already-decided id | That id returns `{ ok: false, error }`; the rest still commit |
| Bulk batch where every id fails | No event is emitted at all |
| Bulk batch of 14 where 2 fail | The event announces **12**, because that is what happened |
| Deciding a day still in progress | `409 "This day is not finished yet"` |
| Bulk-approving unread rows | Mitigated, not prevented: exception labels lead each row so undifferentiated rows are the exception, not the norm |
| Bulk audit volume | 160 audit rows and exactly 1 event for a fortnight × 16 people — intentional asymmetry |

### Amendments

| Case | Handling |
| --- | --- |
| Employee amends a record already approved | `409 "…ask HR to correct it"` |
| Employee amends beyond 14 days | `409 "You can only amend the last 14 days…"` |
| Employee amends someone else's record | `403` |
| Employee amends a **rejected** record | Allowed — only `APPROVED` is blocked; the record returns to `PENDING` |
| Times supplied backwards | `400 "The check-out time is not after the check-in time"` |
| Amending a day whose shift has since changed | Judged against the shift in force **on that date** |
| HR manual entry on a day that already has a record | `409 "<date> already has a record for this employee — edit it instead"` |
| Second correction to the same record | The row's `correctedBy/At/Note` are overwritten, but the first correction's audit row survives untouched |
| HR correcting a record in an already-paid month | **Refused with `409`** since December 2026. HR adds an adjustment to the next payroll instead |

### Summaries and downstream

| Case | Handling |
| --- | --- |
| Missing check-out in a month | Excluded from `workedHours` and counted in `missingCheckOut` — never guessed from the shift end, because a fabricated number would be indistinguishable from a measured one |
| Rejected record | Contributes only to `rejected`; its hours and flags feed no statistic |
| Half-days summing to float artefacts | All fractional counters rounded to 2 dp — three half-days would otherwise be `1.5000000000000002` on a payslip |
| `leaveIsPaid` is null (grid could not say) | Counted as **paid**. Deducting on unknown data would take money off somebody on the strength of a gap |
| Zero working days in a month | Dashboards render `"—"` rather than `NaN` |
| Empty roster | `buildDayGrid` returns immediately without querying; the weekly chart still renders a bar per date rather than a silent gap |
| Range longer than 31 days on the weekly summary | `400` — the grid costs headcount × days, and a longer range is either a mistake or a full-history scan wearing a date range |
| Backdating a holiday | Impact block warns; every affected employee's monthly totals change instantly |
| Payroll approved, then a holiday edit attempted | `409 "August 2026 payroll is already approved. Changes to that month would make money already paid incorrect."` |
| Punch flags frozen before leave was approved | `recomputePunchFlags` re-judges them; a row with no punch instant keeps whatever it already said, so an HR-set flag is never silently cleared |
| An approval that changes nothing | No write, no audit noise |
| A scheduled job throwing | `guard()` logs; an unhandled rejection would take the process down |

---

## Technical Notes

### Architecture

The module follows the repo's per-feature convention, split further by concern because it is the largest module in the codebase (~7,100 lines including tests):

```text
server/src/modules/attendance/
  attendance.routes.ts       Express routing + the three role constants
  attendance.controller.ts   Thin handlers: parse with Zod, delegate, respond
  attendance.validators.ts   Zod schemas + inferred types
  attendance.types.ts        Shared interfaces (AttendanceDay, MonthlyAttendanceSummary, …)
  attendance.time.ts         Office-timezone helpers + the module's four constants
  attendance.grid.ts         The derived day grid — the heart of the module
  attendance.service.ts      Read paths, visibility scoping, range resolution
  attendance.punch.ts        Check-in / check-out
  attendance.corrections.ts  Regularise · correct · manual create · audit trail
  attendance.approval.ts     The approver rule, the queue, single + bulk decisions
  attendance.summary.ts      Daily · weekly · monthly rollups
  attendance.holidays.ts     Holiday CRUD + impact reporting
  attendance.recompute.ts    Re-judging punch flags after a leave decision
  attendance.audit.ts        AttendanceAudit writer
  attendance.events.ts       Event shapes for the activity feed
  attendance.mailer.ts       Two email templates
  *.test.ts                  Colocated, one per concern
```

### Design decisions worth knowing before changing anything

1. **Derived, not stored.** Status is computed on read. Never add a `status` column — retroactive leave approval works precisely because nothing is stored.
2. **Three kinds of time, never conflated.** `checkIn`/`checkOut` are true instants (UTC). `date` is a *label* for a business day (UTC midnight). `Shift.startTime` is wall-clock with no date and no timezone. Confusing them is the source of almost every attendance bug.
3. **Break sits inside the span.** `expectedHours` for 09:00–18:00 is **9**, and `breakMinutes` is subtracted nowhere. Elapsed compares with elapsed, so there is no "what do you subtract from a 3-hour day?" case.
4. **`effectiveShift` substitutes the input.** Half-day leave is handled by handing existing functions a narrower `Shift`, not by teaching three functions about leave.
5. **No auto-approval, and no anomaly filtering.** Both were considered; the second was implemented and removed. See the header of `attendance.approval.ts` for the reasoning.
6. **Audit ≠ event.** One audit row per record; one event per human action. `decideOne` takes a `suppressEvent` flag because only the caller knows whether this was one decision or the fourteenth part of one — no post-hoc de-duplication can recover that intent.
7. **`AttendanceAudit` stays separate** from the polymorphic `AuditLog` used elsewhere, because it needs a real cascading FK.
8. **Fixed query budget.** `loadGridSources` issues 4 queries regardless of headcount, and a test asserts it.
9. **`getMonthlySummary` is the contract.** Payroll, Settlement, both dashboards and profile insights import it (or the grid beneath it). Changing its shape is a cross-module change.
10. **Visibility is scoped in services, not routes**, wherever the rule differs per role — mirroring `GET /api/leave/requests`.

### Constants

| Constant | Value | File |
| --- | --- | --- |
| `MAX_OPEN_SHIFT_HOURS` | 18 | `attendance.time.ts:27` |
| `MAX_REGULARISE_DAYS` | 14 | `attendance.time.ts:30` |
| `AGING_WARN_DAYS` | 3 | `attendance.time.ts:33` |
| `MAX_RANGE_DAYS` (weekly) | 31 | `attendance.summary.ts:217` |
| `DEFAULT_SHIFT_NAME` | `"General"` | `attendance.grid.ts:22` |
| Bulk id cap | 500 | `attendance.validators.ts:84` |
| `REGULARISE_WINDOW_DAYS` (client mirror) | 14 | `attendance-page.tsx:48` |

### Frontend

One shared `AttendancePage` component serves **all five role routes**; the role decides which sections render. It uses TanStack Query with `["attendance"]` as a prefix key, and any decision, correction or holiday write invalidates the whole prefix — because a holiday is an input to every derived day and one edit changes every employee's summary for the month.

Polling rather than sockets: the approvals queue and the daily board refresh on a 60-second interval. At this headcount that is within a rounding error of a live feed and adds no stateful connection to the API.

Client types in `lib/api/types.ts` are **hand-mirrored** from the server — there is no shared validation package, by design. Any change to `AttendanceDay`, `MonthlyAttendanceSummary` or the enums must be applied on both sides manually.

### Known gaps / limitations (as implemented)

- **No shift management API.** `GET /shifts` is read-only; creating a Ramadan override means a direct database write or a seed change.
- **No `PATCH`/`DELETE` for attendance records themselves** — a record can be corrected or rejected, never deleted.
- **Night shifts are not modelled.** `addMinutesToTime`, `subtractMinutesFromTime` and `shiftMidpoint` all assume a span that does not wrap midnight, and say so in their comments.
- **`AttendanceSource` values `RFID`, `FACE`, `FINGERPRINT` and `Employee.deviceUserId` have no ingestion path.** They are schema placeholders only.
- **HR corrections are not month-locked**, unlike holiday writes.
- **`getWeeklySummary` has no HTTP route** — it is reachable only through the manager dashboard.
- **The correction UI is id-driven**: HR pastes an attendance record id rather than clicking a row, because the monthly table is per-employee-per-month while a correction is per-day, so the two do not line up on one grid.
- **No SMTP is configured in this deployment** — digest and nudge emails appear in `heroku logs` only.

---

## Files Reviewed

### Server — the module

- [server/src/modules/attendance/attendance.routes.ts](../../server/src/modules/attendance/attendance.routes.ts) — 20 routes, role constants
- [server/src/modules/attendance/attendance.controller.ts](../../server/src/modules/attendance/attendance.controller.ts)
- [server/src/modules/attendance/attendance.validators.ts](../../server/src/modules/attendance/attendance.validators.ts)
- [server/src/modules/attendance/attendance.types.ts](../../server/src/modules/attendance/attendance.types.ts)
- [server/src/modules/attendance/attendance.time.ts](../../server/src/modules/attendance/attendance.time.ts)
- [server/src/modules/attendance/attendance.grid.ts](../../server/src/modules/attendance/attendance.grid.ts)
- [server/src/modules/attendance/attendance.service.ts](../../server/src/modules/attendance/attendance.service.ts)
- [server/src/modules/attendance/attendance.punch.ts](../../server/src/modules/attendance/attendance.punch.ts)
- [server/src/modules/attendance/attendance.corrections.ts](../../server/src/modules/attendance/attendance.corrections.ts)
- [server/src/modules/attendance/attendance.approval.ts](../../server/src/modules/attendance/attendance.approval.ts)
- [server/src/modules/attendance/attendance.summary.ts](../../server/src/modules/attendance/attendance.summary.ts)
- [server/src/modules/attendance/attendance.holidays.ts](../../server/src/modules/attendance/attendance.holidays.ts)
- [server/src/modules/attendance/attendance.recompute.ts](../../server/src/modules/attendance/attendance.recompute.ts)
- [server/src/modules/attendance/attendance.audit.ts](../../server/src/modules/attendance/attendance.audit.ts)
- [server/src/modules/attendance/attendance.events.ts](../../server/src/modules/attendance/attendance.events.ts)
- [server/src/modules/attendance/attendance.mailer.ts](../../server/src/modules/attendance/attendance.mailer.ts)

### Server — tests (13 files, ~3,700 lines)

`attendance.approval.test.ts` · `attendance.corrections.test.ts` · `attendance.grid.test.ts` · `attendance.holidays.test.ts` · `attendance.punch.test.ts` · `attendance.recompute.test.ts` · `attendance.routes.test.ts` · `attendance.service.test.ts` · `attendance.summary.test.ts` · `attendance.time.test.ts` · `attendance.weekly.test.ts`

### Server — cross-cutting

- [server/src/app.ts](../../server/src/app.ts) — mount at `/api/attendance`
- [server/src/config/env.ts](../../server/src/config/env.ts) — `APP_TIMEZONE`, `ATTENDANCE_GO_LIVE`
- [server/src/middleware/requireRole.ts](../../server/src/middleware/requireRole.ts), `requireAuth.ts`, `errorHandler.ts`
- [server/src/utils/dates.ts](../../server/src/utils/dates.ts) — `parseDateOnly`, `formatDateOnly`, `addDays`
- [server/src/utils/month-lock.ts](../../server/src/utils/month-lock.ts) — `assertMonthNotLocked`
- [server/src/utils/mailer.ts](../../server/src/utils/mailer.ts)
- [server/src/jobs/index.ts](../../server/src/jobs/index.ts) — cron registration
- [server/src/jobs/attendance-digest.job.ts](../../server/src/jobs/attendance-digest.job.ts)

### Server — consumers

- [server/src/modules/payroll/payroll.preflight.ts](../../server/src/modules/payroll/payroll.preflight.ts) · [payroll.service.ts](../../server/src/modules/payroll/payroll.service.ts) · [payroll.calc.ts](../../server/src/modules/payroll/payroll.calc.ts)
- [server/src/modules/settlement/settlement.service.ts](../../server/src/modules/settlement/settlement.service.ts)
- [server/src/modules/leave/leave.service.ts](../../server/src/modules/leave/leave.service.ts) · [leave.accrual.ts](../../server/src/modules/leave/leave.accrual.ts)
- [server/src/modules/employee/employee.insights.ts](../../server/src/modules/employee/employee.insights.ts)
- [server/src/modules/dashboard/](../../server/src/modules/dashboard/) — `dashboard.manager.ts`, `dashboard.employee.ts`, `dashboard.hr.ts`, `dashboard.admin.ts`, `dashboard.finance.ts`

### Database

- [server/prisma/schema.prisma](../../server/prisma/schema.prisma) — `Shift` (345–363), `Attendance` (365–402), `AttendanceApproval` (408–412), `AttendanceSource` (414–420), `AttendanceAudit` (425–439), `Holiday` (318–338)
- [server/prisma/seed.ts](../../server/prisma/seed.ts) — `General` shift, `HOLIDAYS_2026`
- `server/prisma/migrations/20260727104524_init/` — base `Attendance`, `Holiday`
- `server/prisma/migrations/20260729131623_attendance_management/` — `Shift`, `AttendanceAudit`, all attendance columns, enums, indexes
- `server/prisma/migrations/20260729162449_remove_auto_approval/` — dropped `AUTO_APPROVED`
- `server/prisma/migrations/20260729180000_bd_labour_act_leave/` — leave fields the grid reads

### Client

- [client/lib/api/attendance.ts](../../client/lib/api/attendance.ts) — 18 API functions
- [client/lib/api/shifts.ts](../../client/lib/api/shifts.ts)
- [client/lib/api/types.ts](../../client/lib/api/types.ts) — lines 186–400, hand-mirrored types
- [client/components/attendance/attendance-page.tsx](../../client/components/attendance/attendance-page.tsx) — the shared page for all five roles
- [client/components/attendance/punch-card.tsx](../../client/components/attendance/punch-card.tsx)
- [client/components/attendance/use-server-clock.ts](../../client/components/attendance/use-server-clock.ts)
- [client/components/attendance/approvals-section.tsx](../../client/components/attendance/approvals-section.tsx)
- [client/components/attendance/org-sections.tsx](../../client/components/attendance/org-sections.tsx) — daily board, monthly table, correction tools, holiday panel
- [client/components/attendance/attendance-calendar.tsx](../../client/components/attendance/attendance-calendar.tsx)
- [client/components/attendance/time-amendment-dialog.tsx](../../client/components/attendance/time-amendment-dialog.tsx)
- [client/components/attendance/attendance-shared.ts](../../client/components/attendance/attendance-shared.ts) — labels, tones, formatters
- [client/components/attendance/attendance-ui.tsx](../../client/components/attendance/attendance-ui.tsx)
- Route pages: `client/app/(dashboard)/{admin,hr,manager,employee,finance}/attendance/page.tsx`
- Nav entries: `client/components/{admin,hr,manager,employee,finance}/nav-config.ts`

### Existing documentation consulted

- [CLAUDE.md](../../CLAUDE.md) — deployment facts, the `ATTENDANCE_GO_LIVE` warning, module inventory
- `docs/superpowers/ROADMAP.md` — confirms no deferred attendance work; unapproved attendance blocking payroll is referenced at line 94
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary formats); not used as a source for this document

---

## Testing Checklist

### Punching

- [ ] Check-in creates exactly one record, filed under the office-local date (verify with a server clock outside `APP_TIMEZONE`)
- [ ] Check-in at 09:15:47 with 15 minutes' grace is **not** late; 09:16:00 is
- [ ] Check-in writes a `CHECK_IN` audit row in the same transaction
- [ ] A second check-in the same day returns `409`
- [ ] Rapid double-tap of the check-in button produces one record, not two
- [ ] Check-out with nothing open returns `409 "You haven't checked in"`
- [ ] Check-out records elapsed hours with the break inside the span (09:00→18:00 = 9.00)
- [ ] Check-out leaves even a flawless day `PENDING`
- [ ] Work started 22:00 and ended 00:30 closes **yesterday's** row and is not flagged early-out
- [ ] Check-out on a check-in older than 18 hours returns `409`
- [ ] Check-in on a holiday succeeds and the response names the holiday
- [ ] Check-in while on approved leave succeeds and reports `onApprovedLeave: true`
- [ ] `GET /today` returns `serverTime`; the UI clock ticks from it, not the browser's
- [ ] A user account with no Employee profile gets `403` on every punch route
- [ ] `HR_ADMIN` and `SUPER_ADMIN` get `403` on `/check-in`, `/check-out`, `/today`, `/me`

### Derived grid

- [ ] A past working day with no record is `ABSENT`
- [ ] Today with no record is `NOT_CHECKED_IN`, not `ABSENT`
- [ ] Friday is `WEEKLY_OFF` under the seeded `General` shift
- [ ] A holiday date is `HOLIDAY` and names the holiday
- [ ] Two holidays on one date join their names with ` · `
- [ ] An approved leave day is `ON_LEAVE` and names the leave type
- [ ] A check-in on a holiday resolves `PRESENT` with `isWorkingDay: false`
- [ ] A check-in on the weekly off resolves `PRESENT`
- [ ] Approved leave outranks the weekly off
- [ ] A `REJECTED` record resolves `ABSENT`; a `PENDING` one resolves `PRESENT`
- [ ] A `WORKING_DAY` holiday turns the weekly off into a working day
- [ ] Everything before `ATTENDANCE_GO_LIVE` is `NOT_TRACKED`
- [ ] Everything before `joiningDate` is `NOT_TRACKED`
- [ ] A leaver with `lastWorkingDay` is tracked **up to and including** that date
- [ ] A leaver with no exit date is clipped at today
- [ ] A `lastWorkingDay` on an `ACTIVE` employee is ignored
- [ ] `buildDayGrid` issues the same query count for 1 employee and for 500
- [ ] `buildDayGrid` issues **no** queries for an empty roster

### Shifts

- [ ] A dated shift applies inside its window and not outside it, inclusive at both boundaries
- [ ] The narrowest overlapping window wins
- [ ] An assigned `shiftId` beats the `General` fallback
- [ ] A missing `General` shift produces the "run the seed" error, not a crash

### Half-day leave

- [ ] `leaveFraction` is 0.5 on a morning half, 1 on a whole day, 0 with no leave
- [ ] `expectedHours` halves on a half-day date
- [ ] Arriving at the midpoint on a first-half leave is **not** late; the same time with no leave **is**
- [ ] Leaving at the midpoint on a second-half leave is **not** an early out
- [ ] 4.5 hours worked against a half-day window raises no `SHORTFALL`; the same hours with no leave does
- [ ] The unserved half of a past no-show counts `ABSENT`; a future one counts `NOT_CHECKED_IN`
- [ ] A worked half day splits between `present` and `onLeave`, and the four-term identity still holds
- [ ] An unpaid half nobody served charges a full LOP day

### Regularisation

- [ ] A forgotten check-out is filled in and hours recompute
- [ ] The record returns to `PENDING` with `approvedBy`/`approvedAt` cleared
- [ ] A `REJECTED` record can be regularised and returns to `PENDING`; an `APPROVED` one is blocked
- [ ] Amending someone else's record returns `403`
- [ ] Amending an `APPROVED` record returns `409`
- [ ] Amending a record older than 14 days returns `409`
- [ ] Times running backwards return `400`
- [ ] An audit row carries the prior values
- [ ] The amended time is judged against the shift in force on that date
- [ ] The `REGULARISED` label appears in the approver's queue
- [ ] An `attendance.regularised` event fires at `WARNING` severity

### HR correction and manual entry

- [ ] A correction settles the record as `APPROVED` with HR as approver
- [ ] An unknown record id returns `404`
- [ ] A second correction leaves the first correction's audit row intact
- [ ] Manual entry on a day that already has a record returns `409`
- [ ] Manual entry is stored `source: MANUAL`, `approval: APPROVED`
- [ ] Manual entry for an unknown employee returns `404`
- [ ] Manual entry emits `attendance.corrected` naming the employee
- [ ] Non-HR roles get `403` on `PATCH /:id` and `POST /manual`

### Approval

- [ ] A reporting manager can decide their own report's record
- [ ] A manager cannot decide a record for someone who does not report to them (`403`)
- [ ] With no reporting manager, the record falls to HR
- [ ] Self-approval is refused, even for HR (`403`)
- [ ] An unknown record id returns `404`
- [ ] An already-decided record returns `409`
- [ ] An open record dated today returns `409 "This day is not finished yet"`
- [ ] Approving records `approvedBy`, `approvedAt` and writes an audit row
- [ ] Rejecting without a note returns `400`
- [ ] Bulk with one bad id returns per-id results; the good ids still commit
- [ ] A batch of 14 produces 14 audit rows and exactly **1** event
- [ ] A single decision produces 1 audit row and 1 event
- [ ] The bulk event's payload lists every decided id
- [ ] A batch of 14 with 2 failures announces **12**
- [ ] A batch where every id fails emits no event
- [ ] No event is written when the decision transaction rolls back
- [ ] The queue scopes a manager to direct reports and refuses `EMPLOYEE`/`FINANCE_OFFICER`
- [ ] The queue orders oldest first and reports `agingDays`
- [ ] `minAgingDays` filters correctly for HR's stalled view
- [ ] `stalled` is true past 3 days
- [ ] A missing check-out is not also reported as a shortfall

### Holidays

- [ ] `GET /holidays` defaults to the current office year and returns date-only strings
- [ ] Any authenticated role can read; only HR/Super Admin can write
- [ ] Creating stores the date at UTC midnight
- [ ] A future-dated holiday reports no impact
- [ ] A backdated holiday reports impact with employee count, dates and months
- [ ] A repeated name on the same date returns `409`; a differently named holiday on that date succeeds
- [ ] Moving a holiday reports **both** dates
- [ ] Changing only the name reports one date
- [ ] Create / update / delete in an `APPROVED` payroll month all return `409`
- [ ] Moving a holiday checks the lock on both the old and new month
- [ ] Adding a holiday over a past working day turns `ABSENT` into `HOLIDAY` in the grid
- [ ] Deleting a `WORKING_DAY` row restores the weekly off
- [ ] `DELETE` returns `200` with an impact block, not `204`

### Summaries

- [ ] `present + absent + onLeave + notCheckedIn === workingDays` for a plain month
- [ ] …and in a month with a holiday, a worked Friday, and leave
- [ ] …with a `WORKING_DAY` override
- [ ] …for a mid-month joiner
- [ ] …across a month straddling go-live
- [ ] `onPaidLeave + onUnpaidLeave === onLeave`
- [ ] Unpaid leave counts in neither `present` nor `absent`
- [ ] A holiday on the weekly off is not counted twice
- [ ] A missing check-out is excluded from `workedHours` rather than guessed
- [ ] Someone leaving at 13:00 records a shortfall
- [ ] A rejected record leaves `present`, drops to `absent`, and contributes no hours or flags
- [ ] Regularised records are counted
- [ ] An `EMPLOYEE` gets a one-row roster, not a `403`
- [ ] A manager gets themselves plus direct reports
- [ ] Resigned/terminated employees do not appear on any roster
- [ ] The daily summary defaults to office-local today
- [ ] A not-yet-checked-in working day reports as such, not as absent
- [ ] A whole-day-leave check-in appears in `conflicts`; a half-day one does not
- [ ] The weekly summary returns one entry per day inclusive of both ends
- [ ] Weekly `kind` is `HOLIDAY` / `WEEKLY_OFF` / `WORKING` as appropriate
- [ ] A 32-day weekly range returns `400`; exactly 31 succeeds
- [ ] A backwards weekly range returns `400`
- [ ] The weekly summary builds the grid exactly once

### Leave-driven recompute

- [ ] Approving a first-half leave clears a stale `isLate` on that date
- [ ] The change writes a `LEAVE_RECOMPUTE` audit row with `changedBy: null`
- [ ] Reverting the leave restores `isLate` with no separate inverse mode
- [ ] A whole-day leave does not narrow the window
- [ ] Already-correct flags produce no write and no audit row
- [ ] A row with no punch instant keeps its stored flag

### Jobs and notifications

- [ ] The approvals digest sends one email per approver **with something pending**, and none to empty queues
- [ ] Records with no reporting manager are bucketed to all active HR/Super Admin users
- [ ] The digest reports the correct count, oldest ageing, and exception breakdown
- [ ] The missing-check-out nudge targets **yesterday's** open records only
- [ ] Both jobs fire at 09:00 / 09:30 in `APP_TIMEZONE`, not server locale
- [ ] With `SMTP_HOST` unset, both log to console instead of throwing
- [ ] A throwing job logs and does not take the process down

### Cross-module integration

- [ ] A month with any `pendingApproval > 0` produces preflight blocker `UNAPPROVED_ATTENDANCE`, listing affected employees by name
- [ ] Payroll's `lopDays` equals `absent + onUnpaidLeave` from the summary
- [ ] A settlement for a leaver with unapproved exit-month days returns `409`
- [ ] Approving a leave request recomputes the affected attendance flags in the same transaction
- [ ] Leave accrual counts the **worked fraction** of `PRESENT` days, so a half-leave day contributes 0.5
- [ ] The employee profile's attendance-rate chart matches `getMonthlySummary` for the same month
- [ ] The manager dashboard's weekly chart labels holidays and weekly offs rather than showing gaps
- [ ] The admin dashboard's attendance backlog matches `COUNT(*) WHERE approval = 'PENDING'`

### Authorisation matrix

- [ ] Every route returns `401` with no `Authorization` header
- [ ] `GET /shifts` returns `403` for `EMPLOYEE`
- [ ] `GET /history/:employeeId` is open at the route to every authenticated role and scoped in the service
- [ ] An `EMPLOYEE` reading someone else's history gets `403`
- [ ] A manager reading a non-report's history gets `403`
- [ ] A manager reading a direct report's history succeeds
- [ ] `FINANCE_OFFICER` can read any history and org-wide summaries, but gets `403` on punch, approve, correct and holiday-write routes
- [ ] `GET /:id/audit` returns `403` for `EMPLOYEE`, `REPORTING_MANAGER` and `FINANCE_OFFICER`

### UI / UX

- [ ] The punch card clock is driven by `serverTime`, not the browser (test with a deliberately skewed system clock)
- [ ] Leaving the page open past midnight triggers a refetch and stops offering yesterday's check-out
- [ ] A duplicate check-in is treated as success by the client and the state refreshes
- [ ] A failed check-in shows "you are NOT checked in" and never an optimistic success
- [ ] "Fix this day" appears only for a missing check-out inside 14 days on a non-approved record
- [ ] The amendment dialog blocks submit until a time and a non-blank note are present
- [ ] The approvals queue polls every 60 s and leads each row with its exception labels
- [ ] Rows over 3 days old show a red "Nd waiting" tag
- [ ] Bulk select-all works and partial failures are reported ("2 of 14 could not be decided…")
- [ ] The daily board refreshes every 60 s and shows the leave-conflict banner when applicable
- [ ] A holiday write shows the impact banner naming affected employees and months
- [ ] Finance sees the payroll-blocking banner and **no** punch card, queue or correction tools
- [ ] All five role routes render the same page with role-appropriate sections
- [ ] The calendar view paints late days as late rather than plain present
