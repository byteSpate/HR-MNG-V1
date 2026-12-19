# Leave

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> Companion documents: [attendance.md](attendance.md) (supplies the day grid this module's accrual is built on, and consumes leave when deriving `ON_LEAVE` days) and [employee.md](employee.md) (supplies the visibility tier this module reuses for balance access).

---

## Overview

The Leave module implements **statutory and company leave under the Bangladesh Labour Act 2006**, as amended: what each employee is entitled to, how much they have left, how they request time off, and who decides.

It covers six capabilities:

1. **A policy catalogue** — six leave types, each carrying its own quota, accrual basis, eligibility, backdating rule, holiday-counting rule and half-day rule.
2. **Balance computation** — entitlement, used, pending and remaining, computed live per leave year.
3. **Earned-leave accrual (§117)** — one day for every eighteen days *actually worked*, derived from the attendance day grid over a rolling twelve months.
4. **Application** — a nine-step validation gate covering ordering, leave-year boundaries, backdating, service length, chargeable days, overlaps, eligibility, consecutive-day caps and balance.
5. **Decisions** — approve, reject, cancel and revert, with re-checks at approval time because state moves between filing and approval.
6. **Team visibility** — a manager's live view of who is out today.

Three architectural facts matter more than the rest:

**The Act's numbers live in exactly one file.** [leave.policy.ts](../../server/src/modules/leave/leave.policy.ts) holds the statutory constants; the seed writes them into `LeaveType` rows, and the service reads the rows back. **Nothing reads those constants at request time**, so HR can raise a quota in the database without a redeploy and without the policy file lying about the statute.

**Earned leave is derived, never stored.** `computeEarnedAccrual` builds the attendance day grid over a rolling twelve months and counts the worked *fraction* of `PRESENT` days. Because attendance status is itself derived, approving last Tuesday's sick leave re-labels that day `ON_LEAVE`, it stops counting as worked, and the accrual corrects itself with no backfill job.

**Charged days are derived from dates plus sessions, never stored as a duration.** A stored day count would drift from the calendar the first time a holiday was gazetted retroactively over an approved request.

---

## Business Objective

**The problem.** Leave is where labour-law compliance, payroll accuracy and employee trust intersect. Bangladesh's Labour Act grants different leave types under different rules — casual leave excludes holidays, earned leave includes them; casual accrues pro-rata, earned is bought with days worked; maternity is granted per delivery rather than per year. A system that models "leave" as one quota with one counting rule is non-compliant in at least three directions at once. Meanwhile every approved unpaid leave day is a payroll deduction, so an over-granted balance is money paid that should not have been.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| Different Act sections count days differently | Per-type `countsHolidays` — the same Thu–Sat range charges 3 days as earned leave and 2 as casual |
| §117 entitlement is bought with work, not time | Accrual derived from the attendance day grid: `floor(daysWorked / 18)`, capped at 60 |
| A November hire should not get a full year's casual quota | `PRO_RATED` entitlement across the joining year |
| …but a §46 maternity benefit is *not* smaller for a late joiner | `PER_EVENT` accrual basis, never pro-rated |
| Employees stack requests to exceed their quota | Pending days count against the balance at apply time, and the balance is re-checked at approval |
| Two requests both pass at filing, then both get approved | Approval re-checks against `APPROVED` requests only, catching the race |
| Approving backdated sick leave silently changes a paid month's figures | `assertMonthNotLocked` on **both** the start and end months |
| Nobody can explain why their earned-leave balance is 3 | `AccrualDetail` ships the working: days worked, the window, and how many days predate attendance tracking |
| A future statutory amendment could quietly cut a company benefit | The seed rewrites only `statutory: true` rows |
| A half-day request must line up with what attendance measures | The employee picks a *half*, never a time; the boundary is the shift midpoint, derived per date |

---

## Functional Requirements

### Policy catalogue

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | Six leave types are seeded: Casual, Sick, Earned, Maternity, Leave Without Pay, Personal | `LEAVE_TYPE_CATALOGUE` |
| FR-2 | Each type carries `isPaid`, `annualQuota`, `carryForwardPct`, `maxConsecutive`, `allowsBackdating`, `eligibleFor`, `statutory`, `countsHolidays`, `accrualBasis`, `minServiceMonths`, `maxAccrual`, `allowsHalfDay` | `LeaveType` model |
| FR-3 | Types are looked up by `code`, never by `name` — renaming "Casual" must not switch off the §115 rule attached to it | `LeaveType.code @unique` |
| FR-4 | The seed rewrites only `statutory: true` rows; non-statutory rows HR has tuned are left alone | `seed.ts` |
| FR-5 | Four accrual bases: `PRO_RATED`, `PER_EVENT`, `EARNED`, `NONE` | `LeaveAccrualBasis` |
| FR-6 | `GET /api/leave/types` is open to every authenticated role | `leave.routes.ts:28` |

### Balances

| # | Requirement | Source |
| --- | --- | --- |
| FR-7 | A balance is `entitlement − used − pending`, per type per leave year | `getBalancesForEmployee` |
| FR-8 | Only types the employee's `employmentType` is eligible for are returned | `getBalancesForEmployee:154` |
| FR-9 | `used` counts `APPROVED` requests; `pending` counts `PENDING`. Rejected and cancelled are ignored | `sum()` |
| FR-10 | Each request's days are charged using **its own type's** holiday rule | `chargedDays` |
| FR-11 | `PRO_RATED` entitlement is pro-rated by months remaining in the joining year | `computeEntitlement` |
| FR-12 | `PER_EVENT` entitlement is the full quota, never pro-rated | `entitlementFor` |
| FR-13 | `EARNED` entitlement comes from the accrual, not from `annualQuota` | `entitlementFor` |
| FR-14 | `NONE` entitlement is always 0 whatever the quota says | `entitlementFor` |
| FR-15 | At most **one** day-grid build per balance request, and only when an `EARNED` type is on offer | `getBalancesForEmployee:158` |
| FR-16 | Asking for a past year's balance measures accrual as at that year's end, not today | `accrualAsOf` |
| FR-17 | `EARNED` balances carry an `AccrualDetail` explaining where the number came from | `toAccrualDetail` |

### Earned-leave accrual (§117)

| # | Requirement | Source |
| --- | --- | --- |
| FR-18 | Accrual is `floor(daysWorked / 18)`, capped at `maxAccrual` (60) | `accruedDays` |
| FR-19 | The window is a **rolling** twelve months ending on the measurement date, not a calendar year | `accrualWindow` |
| FR-20 | Nothing accrues before 12 completed months of continuous service | `EARNED_LEAVE_MIN_SERVICE_MONTHS` |
| FR-21 | Below that threshold the grid is **never built** — a zero accrual is returned with `eligible: false` | `computeEarnedAccrual:137` |
| FR-22 | Days worked counts the worked **fraction** of `PRESENT` days, so a half-day-leave day contributes 0.5 | `countDaysWorked:111` |
| FR-23 | Leave, holidays, weekly offs and absences are all zero work | `countDaysWorked` |
| FR-24 | Days inside the window that predate `ATTENDANCE_GO_LIVE` are counted and **reported** as `untrackedDays`, never estimated | `countDaysWorked:114` |
| FR-25 | Days before the employee joined are not counted as untracked | `countDaysWorked:114` |
| FR-26 | `completedServiceMonths` counts whole months only; a part month does not count | `completedServiceMonths` |
| FR-27 | `addMonths` clamps to the last day of a shorter target month | `addMonths` |

### Day counting

| # | Requirement | Source |
| --- | --- | --- |
| FR-28 | For a `countsHolidays` type, charged days are the plain inclusive calendar span | `countLeaveDays:89` |
| FR-29 | For every other type, weekly offs (Friday) and gazetted holidays are excluded | `countLeaveDays` |
| FR-30 | A `WORKING_DAY` holiday order restores a Friday as chargeable | `isNonWorkingDay` |
| FR-31 | A gazetted holiday stays off even when a `WORKING_DAY` order shares the date | `isNonWorkingDay:60` |
| FR-32 | A half is subtracted only when its boundary date was actually charged — otherwise a Friday boundary would charge negative | `countChargedDays:147` |
| FR-33 | The holiday calendar is loaded **once per range**, never once per request | `loadCalendarSpanning` |
| FR-34 | Leave reads the same `Holiday` table attendance owns, so the two can never disagree | `leave.calendar.ts` |

### Application

| # | Requirement | Source |
| --- | --- | --- |
| FR-35 | Only `EMPLOYEE` and `REPORTING_MANAGER` may apply | `STAFF_ROLES` |
| FR-36 | The end date cannot precede the start date | `applyForLeave` step 1 |
| FR-37 | A request cannot span two calendar years | step 2 |
| FR-38 | A half-day request is refused for a type with `allowsHalfDay: false` | `applyForLeave:470` |
| FR-39 | Half days are restricted to a **single day** by the validator | `applyLeaveSchema` refine |
| FR-40 | A second-half-to-first-half single-day pair is rejected as not a duration | `applyLeaveSchema` refine |
| FR-41 | Backdating is refused unless the type allows it, and never beyond 30 days | step 3, `MAX_BACKDATE_DAYS` |
| FR-42 | Minimum service is measured **at the leave start**, not at filing | step 4 |
| FR-43 | A range charging less than 0.5 days is refused | step 5 |
| FR-44 | An overlap with any `PENDING` or `APPROVED` request is refused | step 6 |
| FR-45 | An ineligible employment type is refused | step 7 |
| FR-46 | `maxConsecutive` is measured against the **calendar span**, not charged days | step 8 |
| FR-47 | The balance check counts approved **and** pending, and is skipped entirely for unpaid zero-quota types | step 9, `isUnpaidType` |
| FR-48 | The request and its `leave.requested` event commit in one transaction | `applyForLeave:556` |

### Decisions

| # | Requirement | Source |
| --- | --- | --- |
| FR-49 | Only `HR_ADMIN` and `SUPER_ADMIN` approve, reject or revert — reporting managers are **read-only** | `REVIEWER_ROLES` |
| FR-50 | Only a `PENDING` request can be approved or rejected | `approveLeaveRequest`, `rejectLeaveRequest` |
| FR-50a | Approve, reject, cancel and revert lock the request and read it again inside the transaction. When two people act at once, one succeeds and the other gets `409`, with no event and no email | `lockRequestOr404` |
| FR-50b | Applying and approving lock the employee, so two requests cannot both use the same days | `lockRow(tx, "Employee", …)` |
| FR-51 | Approval refuses when **any month** the leave touches is payroll-locked, and payroll cannot close a month until the approval is saved | `holdOpenMonths` |
| FR-52 | Approval re-checks for a newly overlapping `APPROVED` request | `approveLeaveRequest:672` |
| FR-53 | Approval re-checks the balance against approved days only | `approveLeaveRequest:685` |
| FR-54 | Approval recomputes attendance punch flags in the same transaction | `recomputePunchFlags` |
| FR-55 | Rejection requires a note (1–500 chars) | `decisionNoteSchema` |
| FR-56 | Cancellation is the **requester's** action; HR cannot cancel | route `STAFF_ROLES`, `cancelLeaveRequest:772` |
| FR-57 | A requester may cancel a `PENDING` request, or an `APPROVED` one that has not started | `cancelLeaveRequest:777` |
| FR-58 | Revert applies only to an `APPROVED`, not-yet-started request, requires a note, and sets status `CANCELLED` | `revertLeaveRequest` |
| FR-59 | Revert recomputes punch flags, needing no inverse operation | `revertLeaveRequest:841` |
| FR-60 | Revert emits **no event**, deliberately | `revertLeaveRequest` doc comment |

### Visibility and team status

| # | Requirement | Source |
| --- | --- | --- |
| FR-61 | An `EMPLOYEE` sees only their own requests | `listLeaveRequests:342` |
| FR-62 | A `REPORTING_MANAGER` sees themselves plus their direct reports | `listLeaveRequests:345` |
| FR-63 | `HR_ADMIN`, `SUPER_ADMIN` and `FINANCE_OFFICER` see everything | `listLeaveRequests:349` |
| FR-64 | `GET /balances/:employeeId` allows `SELF`, `FULL` and `MANAGER` tiers — **Finance is excluded** | `getBalancesFor:285` |
| FR-65 | `GET /team-status` is `REPORTING_MANAGER` only | route `requireRole` |
| FR-66 | Team status precedence is `LEFT` → `ON_LEAVE` → `ACTIVE`; a pending request is never a status | `getTeamStatus:406` |
| FR-67 | `approvedBy` holds a **user** id, resolved to a name or email for display | `resolveDeciders` |
| FR-68 | The half-day window endpoint returns the caller's own shift window for one date, or `null` | `getHalfDayWindow` |

---

## User Flow

### A. Employee — requesting leave

1. Opens **Leave** (`/employee/leave`). Stat tiles show one per eligible leave type plus **Pending** and **Days taken**.
2. The Earned tile is different from the others — instead of a bare number it shows the working: *"3 · of 3, from 61 days worked since 2025-08-08 (94 days predate attendance)"*. Before a year of service it reads *"— · Accrues after 12 months of service"*.
3. Clicks **Request leave**. The dialog leads with **leave type**, then **How long?** — Single day or Date range. Leading with shape rather than inferring "single day" from two matching dates is what makes the half-day option findable.
4. Picking a type resets both dates, because backdating rules differ per type.
5. The date picker disables days the request could not charge: past dates (unless the type allows backdating, and then only 30 days back) and, for non-holiday-counting types, weekly offs and gazetted holidays. For earned or maternity leave those days stay selectable — blocking them would make a 120-day range impossible to pick.
6. In single-day mode a **Duration** control offers Full day / First half / Second half. For a whole-days-only type the halves are **disabled rather than hidden**, with a caption explaining why: *"Maternity leave is taken in whole days."* Otherwise the caption shows the actual hours: *"09:00 – 13:30"*.
7. A live preview reads *"2 days (weekly and public holidays excluded)"* — or *"(holidays inside the period count as leave)"* for earned and maternity. The preview uses the same holiday calendar the server will, because a preview that quietly disagrees is worse than none.
8. If the request exceeds the remaining balance, an amber line appears: *"That is more than your remaining 2 days. Consider Leave Without Pay instead."*
9. Submitting files the request as `PENDING`. The server re-runs every check; the client only validates what it can answer alone.

### B. Employee — tracking and cancelling

1. **My requests** lists type, dates, days (with a "First half" sub-label where applicable), status, approver and an action.
2. A rejected row shows the rejection note underneath its status tag.
3. **Cancel** appears for a pending request, or an approved one that has not started. Once leave has started it cannot be cancelled.
4. Days are rendered as `0.5`, `1`, `3` — never rounded, because a half day shown as "1" is the number a support ticket gets opened about.

### C. HR / Super Admin — deciding

1. Opens `/hr/leave`. Three tiles: **Pending**, **Approved this month**, **On leave today**.
2. **All leave requests** lists every request org-wide with Approve / Reject buttons on pending rows, and **Revert** on approved future-dated ones.
3. **Approve** may legitimately fail with a `409` — *"Balance is no longer sufficient — another request was approved first"*, *"Another approved request now overlaps these dates"*, or *"August 2026 payroll is already approved…"*. The UI surfaces the server's own message rather than a generic fallback, because those are refusals HR needs to understand.
4. **Reject** and **Revert** both open a dialog demanding a note.
5. Approving a backdated sick day retroactively flips that day from `ABSENT` to `ON_LEAVE` in the attendance grid, and re-judges any frozen punch flags in the same transaction.

### D. Reporting manager — team visibility

1. Opens `/manager/leave`. Sees **My team** (name, designation, status, what they are currently on) and **Team requests**.
2. Below those, their own balances and **My requests** — a manager holds leave like anyone else.
3. A manager **cannot approve**. The decision columns are absent, and the server refuses with a `403` if called directly.

### E. Finance — read-only

1. Opens `/finance/leave`. Sees the reviewer tiles and the full request list, with **no action column**.
2. Finance cannot see leave balances at all: `GET /balances/:employeeId` refuses their tier, and the balance card on an employee profile renders nothing. Leave balances are people data; Finance's tier exists for money.

---

## System Flow

### Computing balances

```text
getBalancesForEmployee(employee, year)
  → three parallel loads:
        LeaveType.findMany
        LeaveRequest.findMany  status PENDING|APPROVED, startDate within the year
        loadCalendarForYear(year)          ← one holiday query for the whole year
  → filter to types this employmentType is eligible for
  → if an EARNED type is on offer:
        computeEarnedAccrual(employee, accrualAsOf(year), policy)
            asOf = today, or year-end if the year is over
            service < minServiceMonths → { days: 0, eligible: false }   ← no grid build
            otherwise:
                window = the 12 months ending asOf
                buildDayGrid(employee, window)          ← attendance module
                daysWorked   = Σ (1 − leaveFraction) over PRESENT days
                untrackedDays = days before ATTENDANCE_GO_LIVE but after joining
                days = min(floor(daysWorked / 18), maxAccrual)
  → per eligible type:
        used    = Σ countChargedDays(approved requests, this type's holiday rule)
        pending = Σ countChargedDays(pending requests,  this type's holiday rule)
        entitlement = dispatch on accrualBasis
        balance = entitlement − used − pending
```

### Applying for leave

```text
POST /api/leave/requests
  → requireAuth → requireRole(EMPLOYEE, REPORTING_MANAGER)
  → applyLeaveSchema.safeParse
        sessions default to FIRST_HALF → SECOND_HALF (whole day)
        refuse SECOND_HALF → FIRST_HALF on one day  (not a duration)
        refuse any half on a multi-day range
  → requireEmployeeForUser                    403 if no employee profile
  → parseDateOnly both ends                   400 on a malformed date

  1. end ≥ start                                            else 400
  2. same calendar year                                     else 400
     ── load the leave type ──                              404-ish 400 if gone
     half-day requested but type disallows                  else 400
  3. backdating: past start needs allowsBackdating,
     and never more than MAX_BACKDATE_DAYS (30)             else 400
  4. completedServiceMonths(joining, START) ≥ minServiceMonths   else 400
  5. loadLeaveCalendar(start, end)
     countChargedDays(…) ≥ 0.5                              else 400
  6. no overlapping PENDING or APPROVED request             else 400
  7. employmentType ∈ type.eligibleFor                      else 400
  8. calendarSpan(start, end) ≤ maxConsecutive              else 400
  9. unless isUnpaidType: balance ≥ days                    else 400

  → TRANSACTION
        LeaveRequest.create { …, status: PENDING, startSession, endSession }
        emitEvent(leave.requested)
    COMMIT           ← an event surviving a rolled-back create would tell a
                       manager to review something that does not exist
  → 201 LeaveRequestItem
```

### Approving

```text
PATCH /api/leave/requests/:id/approve
  → requireRole(HR_ADMIN, SUPER_ADMIN)
  → load or 404
  → TRANSACTION starts here; every check below is inside it
  → lock the request, read it again, status must be PENDING  else 409
  → holdOpenMonths(startDate … endDate), every month         else 409
        ── why: attendance status is derived, so approving a backdated sick
           day retroactively flips it ABSENT → ON_LEAVE and moves that
           month's payable days. Sick leave backdates 30 days, so this is
           reachable in normal use.
  → lock the employee
  → recompute charged days against the live calendar
  → re-check overlap against APPROVED requests only          else 409
        ── why: two 5-day requests against a 5-day balance both pass at
           apply time; approving both would grant 10
  → re-check balance: alreadyApproved + days ≤ entitlement   else 409
  → WRITE
        LeaveRequest.update { APPROVED, approvedBy, decidedAt, decisionNote: null }
        recomputePunchFlags(tx, employeeId, startDate, endDate)   ← attendance
        emitEvent(leave.approved, severity SUCCESS)
    COMMIT
  → finishDecision(id)  — re-reads the row so the response reflects what was stored
```

### Reverting

```text
PATCH /api/leave/requests/:id/revert
  → requireRole(HR_ADMIN, SUPER_ADMIN) + a mandatory note
  → status must be APPROVED                                 else 409
  → startDate must be strictly in the future                else 409
  → TRANSACTION
        LeaveRequest.update { CANCELLED, approvedBy, decidedAt, decisionNote }
        recomputePunchFlags(tx, …)
            ← re-derives from leave APPROVED *now*, which after the update
              above no longer includes this request. That is why revert
              needs no inverse operation.
    COMMIT
  → NO EVENT — deliberate; see Features §7
```

---

## Features

### 1. The statutory catalogue

Six types, and the reasoning behind each is recorded in `leave.policy.ts`:

| Code | Name | §  | Paid | Quota | Accrual | Holidays count | Backdate | Half day | Eligible |
| --- | --- | --- | :-: | --- | --- | :-: | :-: | :-: | --- |
| `CASUAL` | Casual | §115 | ✅ | 10 / yr | `PRO_RATED` | ❌ | ❌ | ✅ | FT, PT, Contract |
| `SICK` | Sick | §116 | ✅ | 14 / yr | `PRO_RATED` | ❌ | ✅ | ✅ | FT, PT, Contract |
| `EARNED` | Earned | §117 | ✅ | — (accrued) | `EARNED` | ✅ | ❌ | ❌ | FT, PT, Contract |
| `MATERNITY` | Maternity | §46 | ✅ | 120 / event | `PER_EVENT` | ✅ | ✅ | ❌ | FT, PT, Contract |
| `LWP` | Leave Without Pay | — | ❌ | 0 | `NONE` | ❌ | ❌ | ✅ | **Everyone**, incl. interns |
| `PERSONAL` | Personal | company | ✅ | 5 / yr | `PRO_RATED` | ❌ | ❌ | ✅ | FT, PT, Contract |

Notes carried in the code:

- **Casual is expressly not accumulable** (`carryForwardPct: 0`) — an unused casual day is gone at year end.
- **Sick is backdatable** because you cannot schedule getting ill.
- **Earned's `annualQuota: 0` means nothing** — the entitlement is bought with days worked, so the number lives in `maxAccrual` and the accrual maths. `carryForwardPct: 100` because it is the one type the Act lets accumulate.
- **LWP is the fallback** that keeps someone whose paid allowance is spent able to take time off at all, which is why interns get it and nothing else.
- **Personal predates the statutory rework and was kept rather than deleted** — it has requests filed against it, and dropping a benefit already granted is not something a compliance change should do silently.

Three deliberate scope exclusions, stated in the policy file so they read as decisions rather than oversights:

- **Festival holidays (§118)** are not a leave type. Eid and Durga Puja are already rows in `Holiday`, and the attendance grid resolves them for everyone with no application and no balance. A "Festival" leave type would create a second, spendable copy of days people already have.
- **Leave pay (§119)** — the daily average of wages and dearness allowance — is payroll's rule, not leave's.
- **The §103 weekly holiday of 1.5 days/week** remains unrepresented. Leave now *has* a half-day unit, but §103's half day is half a day *of weekly off* — a property of the shift calendar, and `Shift.weeklyOffDays` is an `Int[]` that cannot express half of a Saturday.

### 2. Balances

A balance is a **snapshot, not a ledger**. `entitlement − used − pending`, recomputed on every read.

Pending counts against the balance so requests cannot be stacked past quota — five pending days plus a new five-day request against a ten-day entitlement leaves zero, and a sixth day is refused at filing rather than at approval.

The pro-rating rule for the joining year is months-remaining based: `round(annualQuota × (12 − joinMonth) / 12)`. A November hire gets 2 of 10 casual days, not 10.

### 3. Earned-leave accrual (§117)

*"One day of leave for every eighteen days of work performed by him during the previous period of twelve months."* The number is bought with days **actually worked**, not days on the payroll — which is why this module could not exist before attendance did.

The source is the **attendance day grid**, not the `Attendance` table. Status there is derived on read, so approving last Tuesday's sick leave re-labels that day `ON_LEAVE`, it stops counting as worked, and the accrual is right immediately. Reading the raw rows would miss every one of those corrections.

Two subtleties:

**The worked fraction, not the day.** A day half spent on leave is still `PRESENT` in the grid (a check-in beats leave), so counting it whole would buy a full day of earned leave for half a day of work. `floor(/18)` absorbs this most of the time — which is exactly why it would go unnoticed.

**Rolling, not calendar-pinned.** The Act says "the previous period of twelve months", not "the previous year". The trade is that entitlement moves a little as the window rolls, while the `used` figure it is compared against is per leave year.

`AccrualDetail` ships with every earned balance so the employee can check the arithmetic:

| Field | Meaning |
| --- | --- |
| `daysWorked` | Days actually worked in the window |
| `perDaysWorked` | 18 |
| `windowStart` / `windowEnd` | The inclusive window |
| `untrackedDays` | Days in the window that predate `ATTENDANCE_GO_LIVE` |
| `eligible` | False until 12 months' service |
| `minServiceMonths` | 12, so the UI can say *why* the number is zero |

> **⚠️ Live consequence.** `ATTENDANCE_GO_LIVE` is recent relative to most employees' service, so an accrual window reaching back twelve months is largely untracked and earned-leave entitlement reads near zero. Requests migrated from the old "Annual" type still count as `used`, so **a balance can read negative**. `untrackedDays` exists to explain this on screen. There is **no opening-balance mechanism**; adding one is the fix if HR wants pre-go-live service credited.

### 4. Day counting and the holiday rule

`countsHolidays` is the single most consequential per-type flag. §117(3) makes holidays inside an earned-leave period part of the leave; §115 and §116 say the opposite for casual and sick. So the same Thursday-to-Saturday range charges **3 days as earned leave and 2 as casual**.

Leave reads the same `Holiday` table attendance owns. Two independent notions of "holiday" would drift, and the one that drifts is the one payroll divides by.

`WORKING_DAY` orders are honoured in both directions: a Friday restored by a cabinet order is chargeable, but a gazetted holiday sharing a date with a `WORKING_DAY` row stays off.

The half-day subtraction is guarded on the boundary date actually being chargeable. A range starting on a Friday contributed 0 to the base count for a non-holiday-counting type, and taking half off that would charge a **negative** half day.

### 5. Half days

Company policy layered on the Act, which speaks only in whole days. Charging 0.5 against a §115 quota is more generous than required, not a breach.

Stored as a **pair** of `LeaveSession` values rather than one `halfDay` flag, because a flag cannot say *which* half and a single column cannot express a range boundary. A whole-day request is `FIRST_HALF → SECOND_HALF`, which is also the pair of column defaults — so every row predating half-day support is already correct.

The boundary between halves is the **shift midpoint**, derived per date from the shift in force and **never stored**, so a dated shift override (Ramadan hours) moves it without rewriting any request.

The employee picks a *half*, never a time: a typed time would not line up with the shift midpoint, and attendance would have nothing to check the punch against.

Current constraint: the validator restricts halves to a **single day**. `countChargedDays` and the storage both handle range boundaries correctly, so relaxing this later is a deletion rather than a feature.

### 6. The nine-step application gate

Ordered so the cheapest and most explanatory checks fire first. Two are worth calling out:

**Minimum service is measured at the leave start, not at filing.** Someone eleven months in can file earned leave beginning after their anniversary — a request that becomes valid before it begins is not refused today.

**`maxConsecutive` is measured against the calendar span, not charged days**, because the policy caps how long somebody is *away*, not how much balance they burn.

### 7. Decisions, and the four transitions

| Transition | Who | From | To | Requires | Event |
| --- | --- | --- | --- | --- | --- |
| Approve | HR / Super Admin | `PENDING` | `APPROVED` | month unlocked, no new overlap, balance still sufficient | `leave.approved` (SUCCESS) |
| Reject | HR / Super Admin | `PENDING` | `REJECTED` | a note | `leave.rejected` (**WARNING**) |
| Cancel | the requester | `PENDING`, or `APPROVED` not yet started | `CANCELLED` | own request | `leave.cancelled` (INFO) |
| Revert | HR / Super Admin | `APPROVED` not yet started | `CANCELLED` | a note | **none** |

`leave.rejected` is `WARNING`, not `ERROR` — a rejection is a decision, not a fault, and `ERROR` would put a red badge on a manager doing their job.

**Revert emits nothing, deliberately.** Reverting is an administrative correction of an approval that should not have happened, and *"your approved leave was un-approved"* needs a wording decision rather than a mechanical mapping of the other four. The gap is named in the code so it reads as a choice.

**Reporting managers cannot decide.** They see their team's requests and their team's live status, but approval sits with HR. This differs from the attendance module, where the reporting manager *is* the approver.

### 8. Approval-time re-checks

The reason approval is not a simple status write: **state moves between filing and approval.**

- Two 5-day requests against a 5-day balance both pass at apply time. Approving both would grant 10, so approval re-checks against `APPROVED` requests only.
- A different request may have been approved into overlapping dates since.
- The month may have been paid since. Both the start and end months are checked, because a request cannot span two years but it *can* span two months, and the end month may be closed while the start month is open.

### 9. Attendance coupling

Leave and attendance are bidirectionally coupled, and both directions are inside transactions:

- **Leave → attendance:** approving or reverting calls `recomputePunchFlags`, which re-judges frozen `isLate` / `isEarlyOut` flags against the window the leave leaves behind. A first-half leave approved *after* the punch would otherwise leave someone permanently flagged late for arriving exactly when they were due.
- **Attendance → leave:** the day grid reads `APPROVED` leave to resolve `ON_LEAVE`, to narrow the expected shift window, and to carry `leaveFraction` and `leaveIsPaid` through to payroll.
- **Attendance → leave (accrual):** `computeEarnedAccrual` builds the day grid.

### 10. Events

Four event types, all `entity: "LEAVE_REQUEST"`, all targeted at `HR_ADMIN` with the manager resolved from the subject's reporting line inside the transaction.

Strings are **frozen at emit** rather than rendered at read, so a feed entry keeps saying what it said even after the leave type is renamed or the request is deleted. The employee's name sits in `meta` rather than the title, because a manager's feed of five identical *"Casual leave requested"* lines is useless without it.

`leaveEventTitle` handles the one naming edge: *"Casual leave approved"*, but *"Leave Without Pay approved"* — a type whose name already contains the word does not need it twice.

**Leave has no audit table**, which makes it the cleanest demonstration in the codebase that an event is not an audit row: nothing here is a change record, it is a notice that something happened to somebody.

---

## User Roles & Permissions

| Capability | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | SUPER_ADMIN | FINANCE_OFFICER |
| --- | :-: | :-: | :-: | :-: | :-: |
| List leave types | ✅ | ✅ | ✅ | ✅ | ✅ |
| Apply for leave | ✅ | ✅ | ❌ | ❌ | ❌ |
| View own balances | ✅ | ✅ | ❌ (403) | ❌ (403) | ❌ (403) |
| View another's balances | ❌ | ✅ own reports | ✅ | ✅ | ❌ (403) |
| Half-day window lookup | ✅ | ✅ | ❌ | ❌ | ❌ |
| List requests | Own only | Self + direct reports | ✅ All | ✅ All | ✅ All |
| Team status board | ❌ | ✅ | ❌ (403) | ❌ (403) | ❌ (403) |
| Approve | ❌ | ❌ | ✅ | ✅ | ❌ |
| Reject | ❌ | ❌ | ✅ | ✅ | ❌ |
| Revert an approval | ❌ | ❌ | ✅ | ✅ | ❌ |
| Cancel | Own only | Own only | ❌ | ❌ | ❌ |

Enforcement notes:

- **HR, Super Admin and Finance have no employee profile**, so `requireEmployeeForUser` throws `403 "This account has no employee profile, so it cannot hold leave"` on every self-scoped route.
- **`GET /balances/:employeeId` carries no `requireRole`.** Access depends on the relationship between caller and subject, resolved by `visibilityTierFor` imported from the employee module — a second copy of "is this my direct report" is a second copy that can disagree.
- **Finance is excluded from balances** even though `FINANCE` is an elevated tier elsewhere. Leave balances are people data; Finance's tier exists for money.
- **Cancel is the requester's action.** HR gets a `403` — the equivalent HR action is *revert*, which requires a note and leaves a different trail.
- **Managers are read-only on decisions**, unlike in attendance where they are the approver.

---

## Inputs

### Apply for leave (`POST /api/leave/requests`)

| Field | Required | Format / bounds |
| --- | :-: | --- |
| `leaveTypeId` | ✅ | non-empty string; must exist |
| `startDate` | ✅ | `YYYY-MM-DD` |
| `endDate` | ✅ | `YYYY-MM-DD` |
| `startSession` | ❌ | `FIRST_HALF` \| `SECOND_HALF` — defaults to `FIRST_HALF` |
| `endSession` | ❌ | `FIRST_HALF` \| `SECOND_HALF` — defaults to `SECOND_HALF` |
| `reason` | ❌ | ≤ 500 chars |

Sessions are **defaulted rather than optional** so every downstream reader gets a concrete pair and never has to re-derive "no sessions means whole day".

### Decisions

| Endpoint | Input |
| --- | --- |
| `PATCH /requests/:id/approve` | *no body* |
| `PATCH /requests/:id/reject` | `{ note: 1–500 chars }` — required |
| `PATCH /requests/:id/revert` | `{ note: 1–500 chars }` — required |
| `PATCH /requests/:id/cancel` | *no body* |

### Query parameters

| Parameter | Endpoint | Format |
| --- | --- | --- |
| `date` | `GET /half-day-window` | `YYYY-MM-DD`, required |

### Reference data

| Source | Content |
| --- | --- |
| `LeaveType` rows | Seeded from `LEAVE_TYPE_CATALOGUE`; statutory rows rewritten on every seed |
| `Holiday` rows | Owned by attendance; read for day counting |
| `Shift` rows | Read for the half-day midpoint |
| `Employee.joiningDate` | Pro-rating and service-length checks |
| `Employee.employmentType` | Eligibility |
| `Employee.reportingManagerId` | Request scoping and team status |
| `PayrollRun` status | Month lock at approval |
| Attendance day grid | Earned-leave accrual |

### Configuration

| Variable | Purpose |
| --- | --- |
| `ATTENDANCE_GO_LIVE` | Floor below which accrual days are reported as untracked |

---

## Outputs

### `LeaveTypeItem[]` (`GET /types`)

Every policy field: `id`, `code`, `name`, `isPaid`, `annualQuota`, `carryForwardPct`, `maxConsecutive`, `allowsBackdating`, `eligibleFor`, `statutory`, `countsHolidays`, `accrualBasis`, `minServiceMonths`, `maxAccrual`, `allowsHalfDay`. The client needs `countsHolidays` and `allowsHalfDay` to build an honest preview.

### `LeaveBalanceItem[]` (`GET /balances/me`, `GET /balances/:employeeId`)

```text
{ leaveTypeId, code, name, isPaid, annualQuota,
  entitlement, used, pending, balance,
  accrual: { daysWorked, perDaysWorked, windowStart, windowEnd,
             untrackedDays, eligible, minServiceMonths } | null }
```

`accrual` is non-null only for `EARNED` types.

### `LeaveRequestItem` / `LeaveRequestItem[]`

```text
{ id, employee { id, fullName, employeeCode },
  leaveType { id, name, isPaid },
  startDate, endDate, startSession, endSession,
  days,                       ← server-computed, honouring the type's holiday rule
  reason, status,
  decidedBy { id, email, fullName } | null,
  decidedAt, decisionNote, createdAt }
```

`countsHolidays` is selected internally but **not returned** on a stored request: `days` is server-computed, so the client never needs to know how a stored request was charged — only how a type it is about to file against will be.

### `TeamMemberStatus[]` (`GET /team-status`)

`{ id, fullName, employeeCode, designation, status, currentLeave { leaveTypeName, startDate, endDate } | null }` where status is `ACTIVE` | `ON_LEAVE` | `LEFT`.

### Half-day window (`GET /half-day-window?date=`)

`{ startTime, midpoint, endTime }` or `null` when no shift resolves.

### Side-effect outputs

| Output | When |
| --- | --- |
| Event `leave.requested` (INFO) | A request is filed |
| Event `leave.approved` (SUCCESS) | Approved |
| Event `leave.rejected` (WARNING) | Rejected |
| Event `leave.cancelled` (INFO) | Cancelled by the requester |
| *(no event)* | Reverted — deliberate |
| `AttendanceAudit` `LEAVE_RECOMPUTE` rows | Approval or revert changes a stored punch flag |

---

## Validation Rules

### Schema-level (Zod)

| Rule | Detail |
| --- | --- |
| Date format | `^\d{4}-\d{2}-\d{2}$`; `parseDateOnly` additionally rejects dates that parse but roll over |
| Sessions | `FIRST_HALF` \| `SECOND_HALF`, defaulted to the whole-day pair |
| Not a duration | A single day with `SECOND_HALF → FIRST_HALF` is rejected |
| Half days are single-day | Any non-default session pair on a multi-day range is rejected |
| Reason | ≤ 500 chars, optional |
| Decision note | 1–500 chars, **required** for reject and revert |
| Half-day window `date` | Validated in the handler, not by a schema — `400` on anything malformed or missing |

### Business-level

| Rule | Failure |
| --- | --- |
| Caller must have an employee profile | `403` |
| End date ≥ start date | `400` |
| Single calendar year | `400 "A request cannot span two years…"` |
| Leave type must exist | `400` |
| Half day only where `allowsHalfDay` | `400` |
| Past start needs `allowsBackdating` | `400` |
| Backdating within 30 days | `400` |
| `completedServiceMonths` at the start ≥ `minServiceMonths` | `400`, naming how many months will have been served |
| Charged days ≥ 0.5 | `400 "That range is entirely weekly holidays and public holidays…"` |
| No overlapping `PENDING`/`APPROVED` request | `400` |
| Employment type eligible | `400` |
| `calendarSpan` ≤ `maxConsecutive` | `400` |
| Balance ≥ days (skipped for unpaid zero-quota) | `400`, suggesting Leave Without Pay |
| Approve/reject only from `PENDING` | `409` |
| Neither month payroll-locked | `409` |
| No newly overlapping `APPROVED` request | `409` |
| Balance still sufficient at approval | `409` |
| Cancel only your own request | `403` |
| Cancel only before leave starts (if approved) | `409` |
| Revert only an `APPROVED`, not-yet-started request | `409` |
| Balance access limited to `SELF`/`FULL`/`MANAGER` | `403` |

### Client-side

- The apply form requires a type and both dates, and re-checks date ordering. **Balance, eligibility, overlap and backdating stay server-authoritative.**
- The date picker disables non-chargeable and out-of-window dates.
- Half-day buttons are disabled (not hidden) for whole-days-only types.
- `effectiveDuration` is **derived rather than reset in an effect**, so switching to a range or a whole-days-only type falls straight back to a whole day with no render in between where the two disagree.
- The charged-days preview uses a client copy of `countChargedDays` — hand-kept in step with the server's, since there is no shared package by design.

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Attendance** | `buildDayGrid` + `goLiveDate` (accrual), `recomputePunchFlags` (approve/revert), `resolveShift` + `shiftMidpoint` (half-day window), the `Holiday` table (day counting) |
| **Employee** | `visibilityTierFor` + `employeeIdForUser` for balance access; `joiningDate`, `employmentType`, `reportingManagerId`, `employmentStatus` |
| **Auth** | `requireAuth`, `requireRole`, `AccessTokenPayload` |
| **Event** | `emitEvent` for four event types |
| `utils/month-lock` | `holdOpenMonths` at approval |
| `utils/row-lock` | `lockRow` for every decision |
| `utils/dates` | `parseDateOnly`, `formatDateOnly`, `addDays`, `MS_PER_DAY`, `formatShortDate` |

### Modules that depend on this one

| Consumer | What it uses |
| --- | --- |
| **Attendance** — `attendance.grid.ts` | `LeaveRequest` where `status = APPROVED`, plus `leaveType.{name,isPaid}` — resolves `ON_LEAVE`, narrows the expected shift window, carries `leaveFraction` / `leaveIsPaid` |
| **Attendance** — `attendance.summary.ts` | Leave fractions feed `onLeave` / `onPaidLeave` / `onUnpaidLeave` in the payroll contract |
| **Payroll** (indirectly) | `lopDays = absent + onUnpaidLeave` — unpaid leave is a deduction |
| **Employee** — `employee.insights.ts` | `countChargedDays` for the leave-days-taken chart |
| **Dashboard — employee** | `getMyBalances` for the leave-balance card |
| **Dashboard — manager** | `getTeamStatus` |
| **Client** — `LeaveBalanceCard` | `GET /balances/:employeeId` on the employee profile |

### Database entities

| Table / enum | Role |
| --- | --- |
| `LeaveType` | The policy catalogue. `code` and `name` unique; twelve policy columns |
| `LeaveRequest` | The request. Dates plus `startSession`/`endSession`; `approvedBy` is a **user** id; `decidedAt` set on any terminal transition |
| `LeaveBalance` | **Dead schema — nothing reads or writes it.** Balances are computed live; see Known gaps |
| `Holiday` | Read-only input, owned by attendance |
| `Shift` | Read-only input, for the half-day midpoint |
| `LeaveStatus` enum | `PENDING` \| `APPROVED` \| `REJECTED` \| `CANCELLED` |
| `LeaveSession` enum | `FIRST_HALF` \| `SECOND_HALF` |
| `LeaveAccrualBasis` enum | `PRO_RATED` \| `PER_EVENT` \| `EARNED` \| `NONE` |

Migrations: `20260728161549_leave_management` (base) · `20260729180000_bd_labour_act_leave` (statutory rework: `statutory`, `countsHolidays`, `accrualBasis`, `minServiceMonths`, `maxAccrual`) · `20260729190000_lwp_accrual_basis` (data fix — LWP predated the accrual model and inherited the `PRO_RATED` column default; corrected in a migration rather than the seed, because the seed deliberately does not rewrite non-statutory rows) · `20260802115706_half_day_leave` (`LeaveSession` enum, both session columns, `allowsHalfDay`).

### External integrations

None. Leave sends no email and calls no external service.

### API endpoints

All mounted at `/api/leave`. All require authentication.

| Method | Path | Role gate | Success | Purpose |
| --- | --- | --- | --- | --- |
| `GET` | `/types` | *any authed* | `200` | The policy catalogue |
| `GET` | `/half-day-window?date=` | `EMPLOYEE`, `REPORTING_MANAGER` | `200` | Shift window + midpoint for one date |
| `GET` | `/balances/me` | `EMPLOYEE`, `REPORTING_MANAGER` | `200` | Own balances |
| `GET` | `/balances/:employeeId` | *any authed* (tier-scoped in service) | `200` | Another employee's balances |
| `GET` | `/requests` | *any authed* (role-scoped in service) | `200` | Request list |
| `GET` | `/team-status` | `REPORTING_MANAGER` | `200` | Who is out today |
| `POST` | `/requests` | `EMPLOYEE`, `REPORTING_MANAGER` | `201` | Apply |
| `PATCH` | `/requests/:id/approve` | `HR_ADMIN`, `SUPER_ADMIN` | `200` | Approve |
| `PATCH` | `/requests/:id/reject` | `HR_ADMIN`, `SUPER_ADMIN` | `200` | Reject (note required) |
| `PATCH` | `/requests/:id/revert` | `HR_ADMIN`, `SUPER_ADMIN` | `200` | Un-approve (note required) |
| `PATCH` | `/requests/:id/cancel` | `EMPLOYEE`, `REPORTING_MANAGER` | `200` | Withdraw own request |

`/half-day-window` and `/balances/me` are declared **before** any `/requests/:id` route, or Express would match them as ids.

---

## Edge Cases

### Day counting

| Case | Handling |
| --- | --- |
| A single Friday, casual leave | Charges 0 → the request is refused as having nothing to charge |
| The same Friday, earned leave | Charges 1 — §117 counts holidays |
| Thu–Sat, casual | 2 days (Friday skipped) |
| Thu–Sat, earned | 3 days |
| A Friday restored by a `WORKING_DAY` order | Chargeable for every type |
| A gazetted holiday sharing a date with a `WORKING_DAY` row | Stays off — the holiday wins |
| A half landing on a Friday, casual leave | No subtraction — otherwise it would charge −0.5 |
| A half landing on a holiday, earned leave | Subtraction applies, because that day was charged |
| A range entirely of weekly offs and holidays | `400` naming the reason |
| A retroactively gazetted holiday over an approved request | The stored request re-counts on next read, because days are derived not stored |

### Accrual

| Case | Handling |
| --- | --- |
| Employee with < 12 months' service | `days: 0, eligible: false`, and the **day grid is never built** |
| Window mostly before `ATTENDANCE_GO_LIVE` | `untrackedDays` reports it; the accrual is not padded with guesses |
| Days before the employee joined | Not counted as untracked — a window reaching back before someone joined is not a gap in the records |
| A day half spent on leave | Counts 0.5 towards days worked |
| A whole-day-leave day | Counts 0 |
| Migrated "Annual" requests still counted as used | **A balance can read negative.** There is no opening-balance mechanism |
| Asking for last year's balance this year | Accrual measured as at that year's end, so it does not keep accruing |
| Accrual above 60 days | Capped |
| A short target month in `addMonths` | Clamped to the last valid day |

### Application

| Case | Handling |
| --- | --- |
| A 120-day maternity leave starting after early September | **Must be filed as two requests** — the single-leave-year rule refuses a range crossing 31 December |
| Backdated sick leave 45 days ago | `400` — beyond the 30-day window |
| Backdated casual leave | `400` — the type disallows backdating at all |
| Filing earned leave 11 months in, starting after the anniversary | **Allowed** — service is measured at the leave start |
| A request overlapping a rejected or cancelled one | Allowed — only `PENDING` and `APPROVED` block |
| An intern applying for casual leave | `400` — interns are eligible for LWP only |
| A 130-day maternity range | `400` — `maxConsecutive` is 120, measured on the calendar span |
| Balance exhausted | `400` suggesting Leave Without Pay |
| Any LWP request | Balance check skipped entirely |
| A half day on a multi-day range | `400` from the validator |
| `SECOND_HALF → FIRST_HALF` on one day | `400 "…is not a duration"` |
| The transaction rolling back | No event is written |

### Decisions

| Case | Handling |
| --- | --- |
| Approving an already-approved request | `409 "This request is already approved"` |
| Two requests against one balance, both filed then both approved | The second `409`s at approval |
| A newly overlapping approved request | `409` |
| Approving into a paid month | `409` naming the month and status |
| A range spanning an open month and a closed one | `409` — both months are checked |
| Approving when the run is still `DRAFT` or `SUBMITTED` | **Allowed** — neither has paid anybody |
| Rejecting without a note | `400` |
| An employee cancelling someone else's request | `403` |
| Cancelling leave that has already started | `409` |
| HR trying to cancel | `403` — cancel is the requester's action; HR reverts instead |
| Reverting leave that has started | `409` |
| Reverting a pending request | `409` — only an approved one can be reverted |
| A relaxed punch flag left behind after a revert | `recomputePunchFlags` re-derives from leave approved *now*, so no inverse is needed |
| A revert | **No event.** Named in the code as a choice |

### Visibility

| Case | Handling |
| --- | --- |
| HR calling `/balances/me` | `403` — no employee profile |
| Finance calling `/balances/:id` | `403` — leave balances are people data |
| A manager calling `/balances/:id` for a non-report | `403` |
| A manager calling `/team-status` | `200` |
| Anyone else calling `/team-status` | `403` |
| A leaver on approved leave in team status | `LEFT` wins over `ON_LEAVE` |
| A pending request covering today | Never sets a status — applying says nothing about where someone is |
| `approvedBy` pointing at an HR user with no employee row | `fullName` is null; the UI falls back to the email local-part |
| The client cannot identify its own employee id | Falls back to showing every returned row, which is safe because the endpoint already scoped them |

---

## Technical Notes

### Architecture

```text
server/src/modules/leave/
  leave.routes.ts       11 routes; /half-day-window and /balances/me before /:id
  leave.controller.ts   Handlers; per-endpoint 400 messages
  leave.validators.ts   applyLeaveSchema (two refines) + decisionNoteSchema
  leave.types.ts        LeaveBalanceItem, LeaveRequestItem, AccrualDetail, …
  leave.policy.ts       ★ The Act's numbers — read by the seed, never at request time
  leave.dates.ts        Pure day-counting: countLeaveDays, countChargedDays, sessions
  leave.calendar.ts     Holiday loading, kept apart so leave.dates stays Prisma-free
  leave.accrual.ts      §117 accrual over the attendance day grid
  leave.service.ts      Balances, listing, team status, apply, and the four decisions
  leave.events.ts       Four event shapes; no audit table by design
  *.test.ts             Colocated, ~2,070 lines across 5 files
```

### Design decisions worth knowing before changing anything

1. **`leave.policy.ts` is read by the seed, not at request time.** Changing a constant needs a re-seed; changing a quota for one company needs only a database update.
2. **Only `statutory: true` rows are rewritten by the seed.** This is what protects company-policy benefits. Do not relax it to fix a stray column default — use a migration, as `20260729190000_lwp_accrual_basis` does.
3. **`countsHolidays` is per type, not global.** One global rule would be wrong for three of the six types.
4. **Charged days are derived, never stored.** A stored duration would drift from the calendar.
5. **Sessions are a pair, not a flag.** A flag cannot say which half; one column cannot express a range boundary.
6. **The midpoint is derived per date, never stored**, so a dated shift override moves it without rewriting requests.
7. **`leave.dates.ts` is Prisma-free** so the counting rules are testable in isolation; `leave.calendar.ts` does the loading.
8. **Accrual reads the day grid, not the `Attendance` table.** Raw rows would miss every retroactive correction.
9. **Approval re-checks everything**, because state moves between filing and approval.
10. **Balance access reuses `visibilityTierFor`** rather than restating the relationship.
11. **Events, not audit rows.** Leave has no audit table, and that is the point.

### Constants

| Constant | Value | File |
| --- | --- | --- |
| `EARNED_LEAVE_DAYS_PER_DAY` | 18 | `leave.policy.ts:31` |
| `EARNED_LEAVE_MAX_ACCRUAL` | 60 | `leave.policy.ts:34` |
| `EARNED_LEAVE_MIN_SERVICE_MONTHS` | 12 | `leave.policy.ts:37` |
| `MATERNITY_MIN_SERVICE_MONTHS` | 6 | `leave.policy.ts:40` |
| `MATERNITY_DAYS` | 120 | `leave.policy.ts:43` |
| `MAX_BACKDATE_DAYS` | 30 | `leave.dates.ts:20` |
| `WEEKLY_OFF_DAY` | 5 (Friday) | `leave.dates.ts:17` |
| `MAX_BACKDATE_DAYS` (client mirror) | 30 | `apply-leave-dialog.tsx:39` |

### Frontend

One `LeavePage` component serves all five role routes; the role decides which sections render. Query keys: `["leave-requests"]`, `["leave-types"]`, `["leave-balances", "me"]`, `["leave-balances", employeeId]`, `["leave-team-status"]`, `["half-day-window", date]`, `["holidays", year]`.

The apply dialog holds a **client copy of the day-counting logic** (`countChargedDays` in `client/lib/utils.ts`) so the preview charges exactly what the server will. Its own comment states the rule: *a preview that quietly disagrees is worse than none — the employee reads "2 days", the balance drops by 3, and nothing on screen explains it.* There is no shared package between client and server by design, so the two must be kept in step by hand.

Decision errors surface **the server's own message**, because the approval-time `409`s are refusals HR will hit legitimately and a generic fallback would hide why.

`LeaveBalanceCard` treats a `403` as "no data" rather than an error, and does not retry it — the same treatment `ProfileInsights` gives a tier without charts.

### Known gaps / limitations (as implemented)

- **`LeaveBalance` is dead schema.** The model exists with `accrued`, `used` and `balance` columns, and **nothing in the codebase reads or writes it**. Balances are computed live. Materialising it is the noted fix if a balance ever needs to be auditable per day.
- **No opening-balance mechanism.** Pre-go-live service cannot be credited, which is why earned-leave balances can read negative.
- **A leave request cannot span two calendar years**, so a 120-day maternity leave starting after early September must be filed as two requests.
- **Half days are single-day only** at the validator, though the storage and counting both handle range boundaries.
- **Reverting emits no event.**
- **`carryForwardPct` is stored and returned but never applied.** No year-end carry-forward job exists; the balance is computed per leave year from scratch.
- **Reporting managers cannot approve leave**, unlike attendance where they are the approver. Not identifiable from current implementation whether this asymmetry is intentional policy or a staging decision.
- **Maternity eligibility is judged by hand.** The Act's two-surviving-children bar and the 60/60 delivery-date split are left to the approver — `Employee` records neither, and inventing both would be schema written ahead of a need.
- **§103's 1.5-day weekly holiday is unrepresented**, because `Shift.weeklyOffDays` is an `Int[]`.
- **No notifications.** Leave produces feed events but sends no email, unlike attendance's digest and nudge jobs.

---

## Files Reviewed

### Server — the module

- [server/src/modules/leave/leave.routes.ts](../../server/src/modules/leave/leave.routes.ts) — 11 routes
- [server/src/modules/leave/leave.controller.ts](../../server/src/modules/leave/leave.controller.ts)
- [server/src/modules/leave/leave.validators.ts](../../server/src/modules/leave/leave.validators.ts)
- [server/src/modules/leave/leave.types.ts](../../server/src/modules/leave/leave.types.ts)
- [server/src/modules/leave/leave.policy.ts](../../server/src/modules/leave/leave.policy.ts) — the statutory catalogue
- [server/src/modules/leave/leave.dates.ts](../../server/src/modules/leave/leave.dates.ts) — day counting
- [server/src/modules/leave/leave.calendar.ts](../../server/src/modules/leave/leave.calendar.ts)
- [server/src/modules/leave/leave.accrual.ts](../../server/src/modules/leave/leave.accrual.ts) — §117
- [server/src/modules/leave/leave.service.ts](../../server/src/modules/leave/leave.service.ts) — 844 lines
- [server/src/modules/leave/leave.events.ts](../../server/src/modules/leave/leave.events.ts)

### Server — tests (5 files, ~2,070 lines)

`leave.accrual.test.ts` · `leave.dates.test.ts` · `leave.routes.test.ts` · `leave.service.test.ts` · `leave.validators.test.ts`

### Server — cross-cutting

- [server/src/app.ts](../../server/src/app.ts) — mount at `/api/leave`
- [server/src/utils/month-lock.ts](../../server/src/utils/month-lock.ts) · [server/src/utils/dates.ts](../../server/src/utils/dates.ts)
- [server/src/modules/attendance/attendance.grid.ts](../../server/src/modules/attendance/attendance.grid.ts) · [attendance.recompute.ts](../../server/src/modules/attendance/attendance.recompute.ts) · [attendance.time.ts](../../server/src/modules/attendance/attendance.time.ts)
- [server/src/modules/employee/employee.access.ts](../../server/src/modules/employee/employee.access.ts) · [employee.service.ts](../../server/src/modules/employee/employee.service.ts)
- [server/src/middleware/requireRole.ts](../../server/src/middleware/requireRole.ts), `requireAuth.ts`, `errorHandler.ts`

### Server — consumers

- [server/src/modules/attendance/attendance.grid.ts](../../server/src/modules/attendance/attendance.grid.ts) · [attendance.summary.ts](../../server/src/modules/attendance/attendance.summary.ts)
- [server/src/modules/employee/employee.insights.ts](../../server/src/modules/employee/employee.insights.ts)
- [server/src/modules/dashboard/dashboard.employee.ts](../../server/src/modules/dashboard/dashboard.employee.ts) · [dashboard.manager.ts](../../server/src/modules/dashboard/dashboard.manager.ts)

### Database

- [server/prisma/schema.prisma](../../server/prisma/schema.prisma) — `LeaveAccrualBasis` (209–221), `LeaveType` (223–260), `LeaveBalance` (262–272), `LeaveRequest` (274–301), `LeaveStatus` (303–308), `LeaveSession` (313–316)
- [server/prisma/seed.ts](../../server/prisma/seed.ts) — leave-type upsert with the `statutory` guard
- Migrations: `20260728161549_leave_management` · `20260729180000_bd_labour_act_leave` · `20260729190000_lwp_accrual_basis` · `20260802115706_half_day_leave`

### Client

- [client/lib/api/leave.ts](../../client/lib/api/leave.ts) — 9 API functions
- [client/lib/api/types.ts](../../client/lib/api/types.ts) — hand-mirrored leave types
- [client/lib/utils.ts](../../client/lib/utils.ts) — the client copy of `countLeaveDays` / `countChargedDays` / `isNonWorkingDay`
- [client/components/leave/leave-page.tsx](../../client/components/leave/leave-page.tsx) — the shared page for all five roles
- [client/components/leave/apply-leave-dialog.tsx](../../client/components/leave/apply-leave-dialog.tsx)
- [client/components/leave/decision-dialog.tsx](../../client/components/leave/decision-dialog.tsx) — also reused by attendance approvals
- [client/components/leave/leave-shared.ts](../../client/components/leave/leave-shared.ts) — labels, tones, formatters
- [client/components/profile/leave-balance-card.tsx](../../client/components/profile/leave-balance-card.tsx)
- Route pages: `client/app/(dashboard)/{admin,hr,manager,employee,finance}/leave/page.tsx`
- Nav entries: `client/components/{admin,hr,manager,employee,finance}/nav-config.ts`

### Existing documentation consulted

- [CLAUDE.md](../../CLAUDE.md) — module inventory, migration recipe
- [docs/features/attendance.md](attendance.md) — the day grid this module's accrual reads
- [docs/features/employee.md](employee.md) — the visibility tier this module reuses
- Session memory `bd_labour_act_leave_rework.md` — the four decisions taken on 2026-07-29 and the go-live transition gap. **Partially superseded**: it records that no half-day unit existed anywhere, which the `20260802115706_half_day_leave` migration has since changed. Every statement in this document is taken from current code.
- `docs/superpowers/ROADMAP.md` — no deferred leave work listed
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary); not used as a source

---

## Testing Checklist

### Day counting

- [ ] A single non-Friday day charges 1
- [ ] A single Friday charges 0
- [ ] Thursday-to-Saturday charges 2 for a non-holiday-counting type
- [ ] The same range charges 3 for a holiday-counting type
- [ ] A full Mon–Sun week charges 6
- [ ] A range entirely of Fridays charges 0
- [ ] A gazetted holiday is skipped for casual and sick (§115/§116)
- [ ] Every calendar day is charged for earned leave (§117)
- [ ] A Friday restored by a `WORKING_DAY` order is charged
- [ ] A gazetted holiday sharing a date with a `WORKING_DAY` row stays off
- [ ] `calendarSpan` is inclusive of both endpoints and ignores Fridays
- [ ] A whole-day session pair charges the full count
- [ ] A morning half charges 0.5; an afternoon half charges 0.5
- [ ] An inverted single-day pair charges 0
- [ ] A multi-day whole-day range matches `countLeaveDays` exactly
- [ ] A half is taken off a multi-day range's start, and off its end
- [ ] No half is subtracted from a boundary the day count never charged
- [ ] A half **is** subtracted on a holiday boundary when the type counts holidays
- [ ] `isHalfDay` is false for the whole-day pair and true for either half

### Accrual

- [ ] `addMonths` clamps to the last day of a shorter target month
- [ ] `addMonths` crosses a year boundary in UTC
- [ ] `completedServiceMonths` counts whole months only
- [ ] …and is zero before the joining date rather than negative
- [ ] `accrualWindow` is the twelve months ending on the date, inclusive
- [ ] `accruedDays` gives one day per eighteen worked, rounding down
- [ ] …and never exceeds the sixty-day ceiling
- [ ] `countDaysWorked` counts `PRESENT` days only
- [ ] A half-day-leave day counts as 0.5 days worked
- [ ] A whole-day-leave day counts as no work at all
- [ ] Days before `ATTENDANCE_GO_LIVE` are reported as `untrackedDays`, not guessed
- [ ] Days before the employee joined are **not** counted as untracked
- [ ] Nothing accrues before a year of service, and the grid is **never built**
- [ ] Days worked turn into earned days once eligible
- [ ] Asking for a past year measures accrual as at that year's end

### Balances

- [ ] `computeEntitlement` gives the full quota to an earlier-year joiner
- [ ] …gives nothing for a year before they joined
- [ ] …pro-rates the joining year by months remaining
- [ ] …never returns a negative entitlement
- [ ] `entitlementFor` pro-rates a `PRO_RATED` type
- [ ] …never pro-rates a `PER_EVENT` type
- [ ] …takes an `EARNED` type's entitlement from the accrual, not the quota
- [ ] …gives a `NONE` type nothing whatever its quota says
- [ ] `isUnpaidType` is true only for a zero-quota unpaid type
- [ ] Approved and pending days are both subtracted from the entitlement
- [ ] A gazetted holiday is not charged to a type that excludes them
- [ ] The same holiday **is** charged to an earned-leave request
- [ ] Earned leave reports zero with the reason before a year of service
- [ ] Only types the employment type is eligible for are returned
- [ ] Rejected and cancelled requests are ignored
- [ ] At most one day-grid build occurs per balance request

### Application

- [ ] An end date before the start date is rejected
- [ ] A range spanning two calendar years is rejected
- [ ] A backdated request for a type that disallows it is rejected
- [ ] A backdated request for a type that permits it is allowed
- [ ] A backdated request beyond 30 days is rejected
- [ ] A range with nothing chargeable is rejected
- [ ] That same Friday is accepted for a holiday-counting type
- [ ] A type the employee has not served long enough for is refused, naming the months served
- [ ] Service is measured at the leave **start**, so a request that becomes valid before it begins is accepted
- [ ] A request overlapping an existing pending or approved one is rejected
- [ ] A request overlapping a rejected or cancelled one is **allowed**
- [ ] An ineligible employment type is rejected
- [ ] `maxConsecutive` is measured against the calendar span, not charged days
- [ ] Approved + pending + new exceeding the entitlement is rejected
- [ ] The balance check is skipped for an unpaid zero-quota type
- [ ] A half day on a type with `allowsHalfDay: false` is rejected
- [ ] A half day on a multi-day range is rejected by the validator
- [ ] `SECOND_HALF → FIRST_HALF` on a single day is rejected
- [ ] A malformed date returns `400`
- [ ] An account with no employee profile gets `403`

### Decisions

- [ ] Approving a request that does not exist returns `404`
- [ ] Approving something not pending returns `409`
- [ ] A pending request is approved and the decision stamped
- [ ] Approval `409`s when the balance has since been consumed
- [ ] Approval `409`s when another approved request now overlaps
- [ ] Approval `409`s when the leave starts in a month whose payroll is approved
- [ ] Approval succeeds when the month's run is still `DRAFT`
- [ ] Approval `409`s for a range spanning an open month and a closed one
- [ ] Rejecting without a note returns `400`
- [ ] Rejecting with a note records it and returns it on the row
- [ ] The requester can cancel their own pending request
- [ ] Cancelling someone else's request returns `403`
- [ ] The requester can cancel approved leave that has not started
- [ ] Cancelling leave that has already started returns `409`
- [ ] HR cannot cancel (`403`) — revert is the HR action
- [ ] HR can revert a future-dated approval
- [ ] Reverting a non-approved request returns `409`
- [ ] Reverting started leave returns `409`
- [ ] Approval recomputes attendance punch flags in the same transaction
- [ ] Revert recomputes them too, with no inverse operation needed

### Events

- [ ] `leave.requested` is emitted when a request is filed
- [ ] `leave.approved` is emitted as `SUCCESS`, with the strings frozen
- [ ] `leave.rejected` is emitted as `WARNING`, not `ERROR`
- [ ] `leave.cancelled` is emitted when the requester withdraws
- [ ] **No event** is emitted on revert
- [ ] The event is written inside the same transaction as the update
- [ ] No event is written when the transaction rolls back
- [ ] An event emits with a null manager for a subject who has none
- [ ] `leaveEventTitle` produces "Casual leave approved" but "Leave Without Pay approved"

### Visibility and scoping

- [ ] `GET /types` returns `200` for every authenticated role and `401` unauthenticated
- [ ] `/balances/me` returns `403` for a reviewer role with no employee profile
- [ ] `/balances/me` still routes to the me handler, not to `:employeeId`
- [ ] `/balances/:employeeId` returns `200` for `SELF`, `FULL` and `MANAGER`
- [ ] …and `403` for `FINANCE` and `COLLEAGUE`
- [ ] `/requests` scopes an `EMPLOYEE` to their own requests
- [ ] …scopes a `REPORTING_MANAGER` to themselves plus direct reports
- [ ] …does not scope `HR_ADMIN` at all
- [ ] `/team-status` returns `403` for a non-manager, `200` for a manager
- [ ] `POST /requests` returns `403` for a reviewer role
- [ ] An employee approving returns `403`
- [ ] Finance approving returns `403`
- [ ] A reporting manager approving returns `403`
- [ ] `/half-day-window` returns the shift window and midpoint
- [ ] …returns `400` on a malformed or missing date
- [ ] …returns `403` for a role with no leave of its own

### Team status

- [ ] A resigned or terminated employee reports `LEFT`, even while on approved leave
- [ ] An approved request covering today reports `ON_LEAVE`
- [ ] Nothing covering today reports `ACTIVE` with no current leave
- [ ] A pending or future request never sets a status

### UI

- [ ] The apply dialog blocks submit until a type and both dates are chosen
- [ ] Selecting a type clears both dates
- [ ] Past dates are selectable only for backdating-enabled types, and only 30 days back
- [ ] Weekly offs and holidays are disabled for casual/sick but selectable for earned/maternity
- [ ] Half-day buttons are **disabled with a caption**, not hidden, for whole-days-only types
- [ ] The duration caption shows the real hours once a date is picked
- [ ] Switching to a range silently falls back to a whole day with no inconsistent render
- [ ] The charged-days preview matches what the server charges, holidays included
- [ ] Exceeding the balance shows the amber warning suggesting LWP
- [ ] Days render as `0.5`, never rounded to `1`
- [ ] A half-day request shows a "First half" / "Second half" sub-label
- [ ] A rejected row shows its rejection note
- [ ] Cancel appears only for pending or future-dated approved requests
- [ ] Approve/Reject appear only for `HR_ADMIN` and `SUPER_ADMIN`
- [ ] Revert appears only on approved future-dated rows
- [ ] Approval `409`s surface the server's own message, not a generic one
- [ ] A manager sees My team, Team requests, and their own balances — with no decision controls
- [ ] Finance sees the request list with no action column and no balance card
- [ ] The earned-leave tile shows the working, and the untracked-days note when non-zero
- [ ] `LeaveBalanceCard` renders nothing (not an error) for a tier that gets `403`
