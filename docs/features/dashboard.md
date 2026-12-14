# Dashboard

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> Companion document: [event-logging.md](event-logging.md), which supplies every activity feed on these pages. The dashboard also reads service functions from [attendance.md](attendance.md), [leave.md](leave.md), [payroll.md](payroll.md) and [employee.md](employee.md).

---

## Overview

The Dashboard module is **the landing page for all five roles**, served by one endpoint that shapes itself from the caller's JWT.

It owns **no table**. It re-queries almost nothing. Instead it imports *service functions* from the feature modules — `getMonthlySummary`, `getDailySummary`, `getTeamStatus`, `getMyBalances`, `preflight`, `listApprovals`, `listEvents` — and arranges what they return into cards, a chart, a table and a feed.

Each role gets the same payload shape:

```text
DashboardPayload
  role       SUPER_ADMIN | HR_ADMIN | FINANCE_OFFICER | REPORTING_MANAGER | EMPLOYEE
  greeting   { kicker, heading, sub, cta }
  stats      exactly four cards
  chart?     a bar chart
  table?     a five-row table with a "view all" link
  feed?      recent activity from the event log
  timeClock? the punch card — employee only
  badges     nav badge counts, keyed by href
```

Four design decisions carry the module:

**The role comes from the JWT and nowhere else.** Never a query parameter, never a path segment. The client's `getDashboard` doc comment states it plainly: *there is no `role` parameter and there must never be one — a parameter here would imply the client gets a say.*

**Import services, do not re-query.** A second implementation of the attendance day grid living in the dashboard is the failure mode that rule exists to prevent: it would drift, and the copy that drifts is the one nobody tests.

**Every card settles independently.** A dashboard that fails wholesale because one of eight queries timed out is worse than one that shows seven numbers and an error.

**Never fake a number.** No synthesised sparklines, no `৳0` for a month nobody was paid in, no `0%` for a roster with no working days. A fake number is indistinguishable from a real one.

---

## Business Objective

**The problem.** Five roles, each with a different job, all arriving at the same application. An HR admin needs to know what is waiting on them; Finance needs to know whether next month's payroll can run; an employee needs their clock and their balances. A single shared dashboard serves none of them, and five separately-built dashboards drift apart until each one quietly disagrees with the module it claims to summarise.

Worse, a dashboard is where fabricated numbers hide best. Nobody audits a sparkline.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| Five roles needing five different landing pages | One endpoint, one payload shape, five builders dispatched on the JWT role |
| Dashboard figures disagreeing with the module they summarise | Import the module's own service function; never re-derive |
| One slow query blanking the whole page | `settleCards` — per-card isolation with a labelled error card |
| A card failing silently for a month | Failures are logged, not swallowed |
| A fabricated trend line nobody can distinguish from a real one | Only three families of stat can have a `trend`; the rest get **none** |
| "৳0" reading as "payroll ran and paid nothing" | A month with no run reads **"Not started"** |
| "0%" reading as "everybody was absent" | A zero denominator renders **"—"** |
| A nav badge disagreeing with the card above it | Counted once, used by both |
| A payroll total shown in millions | Lakh and crore — this is a Bangladesh payroll |
| A red threshold meaning different things on different cards | One `toneFor` file, so that question has exactly one answer |
| A greeting saying "Good evening" at 9am Dhaka | Greeting derived from **office** time |

---

## Functional Requirements

### Dispatch and shape

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | One endpoint, `GET /api/dashboard`, with `requireAuth` and **no role gate** | `dashboard.routes.ts` |
| FR-2 | The role comes from `req.user.role` — there is no request body and no query parameter | `dashboard.controller.ts` |
| FR-3 | Five builders, one per role, dispatched by a `switch` | `getDashboard` |
| FR-4 | Every role returns the same `DashboardPayload` shape | `dashboard.types.ts` |
| FR-5 | `stats` is **exactly four** cards for every role | `DashboardPayload` |
| FR-6 | `chart`, `table`, `feed` and `timeClock` are optional; the client renders on presence, not role | `DashboardPayload`, `dashboard-page.tsx` |
| FR-7 | The module owns no table and imports feature services rather than re-querying them | `dashboard.service.ts` header |

### Card isolation

| # | Requirement | Source |
| --- | --- | --- |
| FR-8 | Cards are built through `settleCards`, which uses `Promise.allSettled` | `settleCards` |
| FR-9 | A failed card keeps its **label**, so the user knows *what* is missing | `CardBuilder.label` |
| FR-10 | A failed card reads `"Unavailable"` — **not** `0` and not `"—"`, both of which read as a real answer | `settleCards:44` |
| FR-11 | A failed card is flagged `failed: true` and toned red | `settleCards` |
| FR-12 | Failures are `console.error`-logged, not swallowed | `settleCards:38` |
| FR-13 | `settleCards` never throws, even when every builder rejects | test |

### Honest numbers

| # | Requirement | Source |
| --- | --- | --- |
| FR-14 | Only headcount, payroll totals and attendance rate can carry a `trend` — everything else is current-state with no stored history | `DashboardStat.trend` |
| FR-15 | An absent `trend` means "no series exists", never "not loaded" and never a row of zeros | `DashboardStat` |
| FR-16 | A month with no payroll run is a **zero-height bar with an empty display**, not an omitted entry | `payrollSeries` |
| FR-17 | "This month's payroll" reads **"Not started"** when no run exists, never `৳0` | `currentPayrollCard` |
| FR-18 | A processed run with no payslips **is** a real `৳0` and shows as one | `currentPayrollCard` |
| FR-19 | `percent()` returns `"—"` when the denominator is zero | `dashboard.format.ts` |
| FR-20 | Attrition returns `null` — rendered `"—"` — when average headcount is zero, never `0%` | `rollingAttrition` |
| FR-21 | An exchange rate that has never been set reads `"Not set"`, never `"0 days"` old | `exchangeRateCard` |
| FR-22 | A negative leave balance is rendered **negative**, not clamped | `leaveBalanceCard` |

### Formatting

| # | Requirement | Source |
| --- | --- | --- |
| FR-23 | Money uses **lakh and crore**, not millions | `dashboard.format.ts` header |
| FR-24 | The sign goes before the symbol — `-৳4,820`, not `৳-4,820` | `money()` |
| FR-25 | Formatting happens **server-side**, into the `value` string | `dashboard.format.ts` header |
| FR-26 | A `Decimal` is never sent to the client as a number | `dashboard.format.ts` |
| FR-27 | The greeting is derived from **office** time via `officeTimeOf` | `timeOfDayGreeting` |
| FR-28 | `days()` renders 0 as `"today"` | `dashboard.format.ts` |

### Tone thresholds

| # | Requirement | Source |
| --- | --- | --- |
| FR-29 | All tone thresholds live in one file | `dashboard.tone.ts` header |
| FR-30 | `queue`: 0 green · ≤5 yellow · >5 red | `toneFor.queue` |
| FR-31 | `aging`: <2 days neutral · ≤4 yellow · >4 red | `toneFor.aging` |
| FR-32 | `blockers`: 0 green, anything else red — *there is no "a bit blocked"* | `toneFor.blockers` |
| FR-33 | `staleness`: ≤2 days green · ≤7 yellow · >7 red | `toneFor.staleness` |
| FR-34 | `rate` takes explicit `good`/`bad` bounds because direction differs — 95% attendance is good, 95% attrition is a catastrophe | `toneFor.rate` |

### Feed

| # | Requirement | Source |
| --- | --- | --- |
| FR-35 | The feed comes entirely from `listEvents` — **it is a mapper, not a merger** | `dashboard.feed.ts` header |
| FR-36 | It queries **no** feature table. If it ever queries `LeaveRequest` or `Payslip`, the event log is being bypassed | `dashboard.feed.ts` |
| FR-37 | `title`, `meta` and `href` pass through untouched — no name resolution | `toActivityItems` |
| FR-38 | The avatar initial comes from the **event area** (`leave.approved` → `L`), not from a person | `initialFor` |
| FR-39 | Severity maps to tone: INFO neutral · SUCCESS green · WARNING yellow · ERROR red | `SEVERITY_TONE` |
| FR-40 | A null `meta` renders as an empty string, not the word "null" | `toActivityItems` |
| FR-41 | Order is preserved from the query, never re-sorted | test |

### Badges

| # | Requirement | Source |
| --- | --- | --- |
| FR-42 | `badges` is keyed by nav href, e.g. `{ "/hr/leave": 8 }` | `DashboardPayload` |
| FR-43 | Badge counts and card values come from **the same computation**, done once | Each builder |
| FR-44 | The employee dashboard returns an empty `badges` object | `buildEmployeeDashboard` |

---

## User Flow

### A. Employee — "your day"

The only dashboard that **writes** (the time clock) and the only one where the feed is primary content rather than a sidebar.

```text
Good morning
Aisha's day
Your clock, your balances and what has happened to you lately.
                                              [ Apply for leave ]

┌ Leave balance ─┬ Attendance ────┬ Latest payslip ┬ Expense claims ┐
│ 12 days        │ 96%            │ ৳65,958        │ 2              │
│ Casual 7 ·     │ 23 of 24       │ July 2026      │ 1 awaiting     │
│ Sick 5         │ working days · │                │ review · 1     │
│ Available      │ 1 late         │ Paid           │ approved,      │
│                │ This month     │                │ not yet paid   │
└────────────────┴────────────────┴────────────────┴────────────────┘

┌ Time clock ────────┐  ┌ Recent activity ──────────────────────────┐
│ 09:42:17           │  │ L  Casual leave approved       Aug 3      │
│ General ·          │  │    Aisha Rahman · Aug 10 · 1 day          │
│ 09:00–18:00        │  │ P  Your July payslip is ready  Aug 1      │
│ [ Check in ]       │  │ A  Attendance corrected by HR  Jul 29     │
└────────────────────┘  └───────────────────────────────────────────┘
```

1. The four cards are leave balance, attendance rate, latest payslip and open expense claims.
2. **The leave balance is not clamped.** Earned leave can legitimately run negative under the BD Labour Act rework, and hiding a real deficit behind a zero is how somebody plans a holiday they cannot take.
3. **The payslip card is the one card deliberately not in BDT.** Somebody paid in USD reading a BDT-only figure cannot reconcile it against their own bank statement, so it renders in its own currency with the BDT equivalent underneath.
4. The time clock ticks from `serverNow`, never from the browser — lateness is decided server-side against the shift, and a browser clock four minutes fast turns an on-time check-in into a visibly late one.
5. The shift name comes from the employee's assignment, never a hardcoded string.
6. When today is a holiday or weekly off, that reason appears in the greeting's sub-line.

### B. Reporting manager — "your team"

1. Greeting states the count: *"3 items waiting on your decision."*
2. Four cards: **Pending approvals** (leave + expense + attendance in one number), **Present today**, **On leave, next 14 days**, **Team attendance**.
3. A **"Present this week"** chart over the caller's roster. A holiday or weekly off renders as `"Holiday"` / `"Off"` rather than a silent gap — *four bars in a working week should be explicable.*
4. A **"Waiting on you"** table merging all three queues, **oldest first**. Not newest-first: the ageing row is the one that matters, which is why `ApprovalItem` already carries `agingDays` and `stalled`.
5. Nav badges on `/manager/approvals` and `/manager/leave`, driven by the same counts as the cards.
6. A feed of their team's activity.

### C. HR Admin — "people operations"

1. Four cards: **Leave requests** (with the oldest one's age), **Headcount** (with a six-month trend), **On leave today**, **Attrition**.
2. Attrition is a **rolling twelve months**, and the window is named in words so nobody reads it as quarterly. It is not annualised from a shorter period — it is already a year.
3. A **headcount by department** chart, largest first, with one name lookup rather than N.
4. A **"Leave requests waiting"** table, oldest first, with an age tag toned by `toneFor.aging`.
5. A nav badge on `/hr/leave`.

### D. Finance Officer — "payroll and reimbursements"

1. Four cards: **This month's payroll**, **Run readiness**, **Exchange rate**, **Reimbursements outstanding**.
2. **Run readiness** calls `preflight` for **last month** — the one about to be run — and needs no run to exist. That is the entire point: *Finance needs to know a month is blocked before opening a run, not after.* It names the first blocker in plain words: *"July 2026: attendance still awaiting approval."*
3. **Exchange-rate age** displaced a "Disbursed YTD" vanity number, and the code says why: *a year-to-date total is a number nobody acts on, while a stale rate silently mis-converts every USD payslip and expense in the run about to be opened.*
4. **Reimbursements outstanding** counts claims where `payslipId IS NULL AND settlementId IS NULL` — `APPROVED` is not `paid`. A foreign claim is summed at **its own frozen rate**, and a claim with no rate yet is excluded from the total but still counted, because *a silent 1.0 is a 122× understatement.*
5. A **"Claims waiting on you"** table **with a currency column** — a USD claim rendered beside a BDT one with no currency shown is a misread waiting to happen.

### E. Super Admin — "what needs me, and is the org healthy"

1. Framed around the approval role rather than as generic "org vitals" — *this role's only job in the payroll workflow is approving what Finance submitted.*
2. Four cards: **Awaiting your approval**, **Total employees**, **This month's payroll**, **Attendance backlog**.
3. "Awaiting your approval" counts submitted payroll runs plus **calculated** draft settlements. A draft settlement that was never calculated is a stub, not a queued decision — *counting it puts a number on the card that nobody can action.*
4. The attendance backlog is framed as *a payroll problem dressed as an attendance one*, because preflight gates a run on there being no pending attendance.
5. A **"Recent activity"** table rendering the event log with **no name resolution at all** — an event whose actor has since been deleted still renders correctly.

### F. Any role — a card fails

Three cards render normally. The fourth reads:

```text
┌ Run readiness ─────┐
│ Unavailable        │
│ Could not be loaded│
│ Error              │   ← red
└────────────────────┘
```

The label survives, so the user knows *what* is missing. A stack trace goes to the server log, because *a card silently failing for a month because nobody saw a stack trace is how a dashboard becomes furniture.*

---

## System Flow

### Dispatch

```text
GET /api/dashboard
  → requireAuth                      (no requireRole — the switch IS the gate)
  → getDashboard(req.user)
        switch (actor.role)
          SUPER_ADMIN       → buildAdminDashboard
          HR_ADMIN          → buildHrDashboard
          FINANCE_OFFICER   → buildFinanceDashboard
          REPORTING_MANAGER → buildManagerDashboard
          EMPLOYEE          → buildEmployeeDashboard
  → 200 DashboardPayload
```

### A builder, in shape

Every builder follows the same three phases. The employee one:

```text
buildEmployeeDashboard(actor)

  PHASE 1 — resolve the caller, fail early
      requireEmployeeForUser(actor.sub)
          ↑ throws leave's existing 403 for an account with no employee row,
            rather than dereferencing null four cards deep

  PHASE 2 — everything in parallel
      Promise.all([
          settleCards([                        ← each card isolated
              { label: "Leave balance",   build: … },   → getMyBalances
              { label: "Attendance",      build: … },   → getMonthlySummary
              { label: "Latest payslip",  build: … },   → getMyPayslips
              { label: "Expense claims",  build: … },   → prisma (own claims)
          ]),
          getToday(actor.sub),                 ← attendance service
          listEvents(actor, { limit: 5 }),     ← event log, visibility-scoped
      ])

  PHASE 3 — assemble
      { role, greeting, stats, feed, timeClock, badges: {} }
```

The admin, HR, Finance and manager builders differ only in which services they call and which of `chart` / `table` / `feed` they populate.

### Card isolation

```text
settleCards([{ label, build }, …])
  → Promise.allSettled(builders.map(b => b.build()))
  → per result:
        fulfilled → the card
        rejected  → console.error(`Dashboard card "${label}" failed`, reason)
                    { label,                     ← survives the rejection
                      value: "Unavailable",      ← not "0", not "—"
                      sub:   "Could not be loaded",
                      tag:   "Error",
                      tone:  "red",
                      failed: true }
  → never throws
```

`label` lives **outside** the builder precisely so it survives the rejection. A card reading "Something went wrong" with no label tells the user nothing about *what* is missing.

### Counting once for card and badge

```text
buildHrDashboard(actor)
  const pendingLeave = await prisma.leaveRequest.count({ status: "PENDING" })
                                    ↓                        ↓
  stats:  pendingLeaveCard(pendingLeave)      badges: { "/hr/leave": pendingLeave }
```

Every builder does this for its badge-bearing figure. *Two sources drift, and the one that drifts is always the one nobody is looking at.*

### The two honest series

```text
headcountSeries(6)
    Derived, not stored: somebody counts at a month end if they had joined
    by it and had not left by it.
    `lastWorkingDay` is the authority — `employmentStatus` is current-state
    and would report a leaver as absent from every month they worked.
    `>=`, not `>`: somebody whose last working day is the 30th was employed
    on the 30th.

payrollSeries(6)
    Net payable per month over APPROVED and DISBURSED runs.
    A month with no run is a ZERO-HEIGHT BAR WITH AN EMPTY DISPLAY,
    not an omitted entry — a gap in the axis is information, and closing
    it silently draws a continuous line through the fact.
```

Everything else on these dashboards is current-state. `LeaveRequest.status` holds today's answer and nothing about yesterday's, so those cards get **no** `trend` rather than a synthesised one.

---

## Features

### 1. One endpoint, five shapes

`GET /api/dashboard` carries no role gate, because *a role gate here would be describing the dispatch twice, and the two copies would eventually disagree.* The `switch` in `getDashboard` is exhaustive over the `Role` union, so a new role is a compile error rather than a silent fallthrough.

The client mirrors this: one `DashboardPage` component for all five landing pages, rendering sections on **presence, not role**. `feed` and `timeClock` are optional on the payload, so whichever roles get them are covered without a role branch — *including whichever role gets one next.*

### 2. Import services, never re-query

The service header states the rule and the failure it prevents:

> This module owns **no table**. It shapes a response from `req.user.role` by importing *service functions* from the feature modules rather than re-querying Prisma. A second implementation of the attendance day grid living in here is the failure mode that rule exists to prevent: it would drift, and the copy that drifts is the one nobody tests.

What each builder imports:

| Builder | Feature services used |
| --- | --- |
| Employee | `getMyBalances`, `getMonthlySummary`, `getMyPayslips`, `getToday`, `listEvents` |
| Manager | `getTeamStatus`, `getMonthlySummary`, `getWeeklySummary`, `listApprovals`, `listEvents` |
| HR | `getDailySummary`, `listEvents` (via the table) |
| Finance | `preflight`, `payrollSeries` |
| Admin | `listEvents`, `payrollSeries`, `headcountSeries`, `currentPayrollCard` |

Direct Prisma access is reserved for simple counts the feature modules do not expose — pending leave, active headcount, department groupings, outstanding claims.

### 3. Per-card isolation

The eight-query dashboard is the normal case, and any one of them can fail. `settleCards` turns that from a blank page into a labelled gap.

Three details make it work:

- **The label lives outside the builder**, so it survives.
- **`"Unavailable"`, not `0` or `"—"`** — both of those read as a real answer. *This one reads as an absence of one.*
- **Failures are logged.** A card silently failing for a month is how a dashboard becomes furniture.

### 4. Honest numbers

The module's most repeated rule, applied in six places:

| Situation | What it must **not** say | What it says |
| --- | --- | --- |
| No payroll run this month | `৳0` | `"Not started"` |
| A month with no run, in the chart | Omitted from the axis | A zero-height bar with an empty display |
| A processed run with no payslips | — | A real `৳0` — the run exists and produced nothing |
| Zero working days | `0%` | `"—"` |
| Zero average headcount | `0%` attrition | `"—"` |
| No exchange rate ever set | `"0 days"` old | `"Not set"`, red |
| No stored history for a stat | A row of zeros | **No `trend` field at all** |
| A negative earned-leave balance | `0` | The negative number, toned red |

The reasoning is the same each time: *a fake number is indistinguishable from a real one.* `৳0` is a claim that payroll ran and came to nothing — a different and much worse fact than nobody having opened it yet.

### 5. Lakh and crore

```text
      4,820  →  ৳4,820
  1,920,000  →  ৳19.2L
 12,600,000  →  ৳1.26Cr
     -4,820  →  -৳4,820        ← sign before symbol
```

The header explains the change: *`৳1.92M` is not how anyone here reads a payroll total, and the millions in the original mock were a transcription artefact from a dollar template.*

The sign placement matters for the half-second it matters: `৳-4,820` reads as a currency called "-৳".

Formatting happens **server-side, into the `value` string**, because a threshold or a unit belongs next to the query that produced the number rather than in a React component where it has no test.

### 6. One tone file

Five threshold functions, one file, *so that question has exactly one answer. A threshold scattered across five builders is five thresholds that agreed once.*

| Function | Green | Yellow | Red |
| --- | --- | --- | --- |
| `queue(n)` | 0 | ≤ 5 | > 5 |
| `aging(days)` | — (neutral < 2) | ≤ 4 | > 4 |
| `blockers(n)` | 0 | — | ≥ 1 |
| `staleness(days)` | ≤ 2 | ≤ 7 | > 7 |
| `rate(pct, {good, bad})` | — | — | — |

`blockers` has no yellow: *there is no "a bit blocked".*

`rate` takes explicit bounds and infers direction from them, because 95% attendance is good and 95% attrition is a catastrophe — *no single comparison covers both.*

### 7. The activity feed

`dashboard.feed.ts` is **a mapper, not a merger**, and its header says what would go wrong otherwise:

> If it ever starts querying `LeaveRequest`, `ExpenseClaim`, `Payslip` or `Announcement`, the event log is being bypassed — and with it `visibleToFilter` and the announcement audience resolver, which would be **an access-control hole wearing a UI component's clothes.**

A test asserts it queries nothing.

`title`, `meta` and `href` pass through untouched because they were frozen at emit — see [event-logging.md](event-logging.md). The avatar initial comes from the event *area*, not a person: *an avatar initial would need a name lookup, and the whole point is that this needs none.*

The admin dashboard renders the same events as table rows rather than feed items, with the same rule: *if this function ever starts batching `User` lookups, the event log is being used wrong.*

### 8. Attrition

```text
rate = leavers in window / ((opening headcount + closing headcount) / 2)
```

The **average** of opening and closing headcount, not the closing one: *a company that halved would otherwise report an attrition rate above 100%, and one that doubled would report a flattering fraction of the churn it actually had.*

A leaver with a null `lastWorkingDay` is **excluded**, deliberately: status can be set without an exit date, and counting those against a *window* attributes them to whichever window happens to be open when somebody looks.

Zero average headcount returns `null`, rendered `"—"`. *A company with no staff has no attrition rate, and "0%" would read as a perfect one.*

### 9. The time clock

The only writing surface on any dashboard. It re-shapes attendance's own `getToday` state:

| Field | Source |
| --- | --- |
| `serverNow` | The server's instant — the client ticks from it and **never** seeds from `new Date()` |
| `shift` | The employee's assigned shift, never a hardcoded string |
| `checkedIn` | True only while a check-in has no check-out |
| `canCheckIn` / `canCheckOut` | Decided server-side |
| `detail` | Why today is not a working day, when it is not |

### 10. Nav badges

`badges` is a map from nav href to count: `{ "/hr/leave": 8 }`. Every builder computes its badge figure **once** and passes it to both the card and the badge map — *two sources drift, and the one that drifts is always the one nobody is looking at.* Four tests assert exactly this, one per role that has badges.

---

## User Roles & Permissions

| | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | FINANCE_OFFICER | SUPER_ADMIN |
| --- | :-: | :-: | :-: | :-: | :-: |
| `GET /api/dashboard` | ✅ | ✅ | ✅ | ✅ | ✅ |
| Cards | Leave balance · Attendance · Latest payslip · Expense claims | Pending approvals · Present today · Leave outlook · Team attendance | Leave requests · Headcount · On leave today · Attrition | This month's payroll · Run readiness · Exchange rate · Reimbursements | Awaiting approval · Total employees · This month's payroll · Attendance backlog |
| Chart | — | Present this week | Headcount by department | Payroll disbursed | Payroll disbursed |
| Table | — | Waiting on you | Leave requests waiting | Claims waiting on you | Recent activity |
| Feed | ✅ primary | ✅ | — | — | — (as a table) |
| Time clock | ✅ | — | — | — | — |
| Badges | — | `/manager/approvals`, `/manager/leave` | `/hr/leave` | `/finance/expenses` | `/admin/payroll`, `/admin/attendance` |

There is **no role gate on the route**. Authorisation is inherited entirely from the services each builder calls:

- `getMonthlySummary` gives an `EMPLOYEE` a one-row roster and a manager their reports.
- `listApprovals` scopes a manager to their direct reports.
- `listEvents` applies `visibleToFilter`, so each role's feed differs without the dashboard knowing why.
- `getMyPayslips` returns only the caller's own, and only from approved runs.

The dashboard adds no permission logic of its own. That is the point.

---

## Inputs

**None.** There is no request body, no query parameter and no path segment.

> No validators file, and no query parsing. There is no request body and no query parameter here — the role comes from the JWT. **If a parameter ever appears, the design has gone wrong.**

The only input is the JWT: `role` selects the builder, `sub` resolves the caller's employee row where a builder needs one.

### Upstream inputs

| Source | Supplies |
| --- | --- |
| Attendance | `getMonthlySummary`, `getDailySummary`, `getWeeklySummary`, `getToday`, `listApprovals`, `officeToday`, `officeTimeOf` |
| Leave | `getMyBalances`, `getTeamStatus`, `requireEmployeeForUser` |
| Payroll | `preflight`, `getMyPayslips`, `monthName`, `REPORTING_CURRENCY`, money helpers |
| Event | `listEvents` |
| Prisma (direct) | Counts: pending leave, active headcount, department groups, outstanding claims, submitted runs, calculated draft settlements, pending attendance |

---

## Outputs

### `DashboardPayload`

| Field | Type | Notes |
| --- | --- | --- |
| `role` | `Role` | Echoed so the client can pick its route group |
| `greeting` | `{ kicker, heading, sub, cta }` | `kicker` is the office-time greeting |
| `stats` | `DashboardStat[]` | **Exactly four** |
| `chart?` | `{ title, sub, bars }` | Absent for the employee |
| `table?` | `{ title, headers, rows, href }` | Absent for the employee |
| `feed?` | `ActivityItem[]` | Employee, manager |
| `timeClock?` | `TimeClockState` | Employee only |
| `badges` | `Record<string, number>` | Keyed by nav href; `{}` for the employee |

### `DashboardStat`

`{ label, value, sub, tag, tone, trend?, hotBar?, href?, failed? }`

`value` is **pre-formatted for display, money included. Never a raw number.**

`trend` is present only for headcount, payroll totals and attendance rate. Absent means *no series exists* — never "not loaded", never a row of zeros.

### `TimeClockState`

`{ checkedIn, serverNow, shift, checkIn, checkOut, hoursToday, canCheckIn, canCheckOut, detail }`

### `ChartBar`

`{ label, display, height }` where `height` is 0–100 and `display` is empty for a month nobody was paid in.

---

## Validation Rules

There is **nothing to validate** — no input reaches this module. What exists instead are display-safety rules:

| Rule | Enforcement |
| --- | --- |
| Never divide by zero into a percentage | `percent()` returns `"—"` for a zero denominator |
| Never render a fabricated series | `trend` omitted entirely when there is no history |
| Never render `৳0` for a month with no run | `currentPayrollCard` branches on run existence |
| Never render `0%` attrition for zero headcount | `rollingAttrition` returns `null` |
| Never render `"0 days"` for a rate that was never set | `exchangeRateCard` branches on existence |
| Never clamp a negative leave balance | `leaveBalanceCard` renders it negative |
| Never send a `Decimal` as a number | `toNumber` → formatted string |
| A failed card must not read as a value | `"Unavailable"` plus `failed: true` |
| A tone threshold must have one definition | `dashboard.tone.ts` |

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Event** | `listEvents` — every feed and the admin activity table |
| **Attendance** | Six service functions plus `officeToday` / `officeTimeOf` |
| **Leave** | `getMyBalances`, `getTeamStatus`, `requireEmployeeForUser` |
| **Payroll** | `preflight`, `getMyPayslips`, `monthName`, `REPORTING_CURRENCY`, `dec` / `toMoneyString` |
| **Auth** | `requireAuth`, `AccessTokenPayload` |
| `config/prisma` | Direct counts only |

### Modules that depend on this one

| Consumer | What it uses |
| --- | --- |
| **Employee** — `employee.insights.ts` | `MONTH_LABELS`, `lastMonths`, `scale`, `bdt`, `ChartBar` — the profile charts draw the same kind of bars |

That is the only server-side consumer. The dashboard is a leaf.

### Database entities

**None owned.** The module reads `Employee`, `Department`, `LeaveRequest`, `ExpenseClaim`, `Attendance`, `PayrollRun`, `Payslip`, `Settlement` and `ExchangeRate`, and writes nothing.

### API endpoints

| Method | Path | Role gate | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/dashboard` | *any authed* — **no role gate** | The caller's role-shaped landing page |

---

## Edge Cases

### Data absence

| Case | Handling |
| --- | --- |
| No payroll run this month | `"Not started"`, never `৳0` |
| A processed run with no payslips | A real `৳0` — the run exists and produced nothing |
| A month with no run, in the six-month chart | Zero-height bar, **empty display**, still on the axis |
| No employees at all | `headcountSeries` returns `[]`, and the trend is omitted |
| No departments with staff | `departmentChart` returns `[]` |
| Zero working days this month | `percent` returns `"—"` |
| Zero average headcount | Attrition `"—"`, not `0%` |
| No exchange rate ever recorded | `"Not set"`, red, linking to settings |
| No payslip published yet | `"None yet"` |
| No leave types configured | `"No leave types configured"` |
| A brand-new employee's feed | Empty state, not a spinner |
| A manager with no reports | Empty queue rows; the chart still renders |
| An empty roster in the weekly chart | Bars still render, from the dates rather than the grid |

### Correctness traps

| Case | Handling |
| --- | --- |
| A negative earned-leave balance | Rendered negative and toned red — **not** clamped |
| A leaver in the headcount series | Counted for the months they worked; `lastWorkingDay` is the authority, not `employmentStatus` |
| Someone whose last working day **is** the month end | Counted — `>=`, not `>` |
| A leaver with no exit date, in attrition | **Excluded** — counting them would attribute them to whichever window is open |
| A draft settlement never calculated | **Not** counted as awaiting approval — it is a stub, not a queued decision |
| An approved claim already on a payslip | Excluded from "outstanding" — `APPROVED` is not `paid` |
| A USD claim with no frozen rate | Excluded from the total, still counted, and the count says so |
| A USD claim with a frozen rate | Summed at **its own** rate, not today's |
| January, for Finance's "previous month" | Crosses the year boundary backwards correctly |
| A server running in UTC | Greeting uses `officeTimeOf`, so Dhaka gets "Good morning" at 9am |

### Failure

| Case | Handling |
| --- | --- |
| One card's query throws | Three good cards, one labelled `"Unavailable"` |
| Every card throws | Four error cards; `settleCards` never throws |
| `preflight` throws on the Finance dashboard | That card fails alone |
| An account with no employee row on the employee dashboard | Leave's existing `403` is thrown early, rather than a null dereference four cards deep |
| A failed card | Logged to `console.error` with its label |
| The feed query fails | Returns an empty feed rather than a spinner that never resolves |

---

## Technical Notes

### Architecture

```text
server/src/modules/dashboard/
  dashboard.routes.ts       1 route, requireAuth only
  dashboard.controller.ts   One handler, no validators file by design
  dashboard.service.ts      ★ The five-way switch on JWT role
  dashboard.types.ts        DashboardPayload and friends (hand-mirrored client-side)
  dashboard.cards.ts        ★ settleCards — per-card isolation
  dashboard.feed.ts         ★ Event rows → feed items. A mapper, not a merger
  dashboard.tone.ts         ★ Every threshold, in one file
  dashboard.format.ts       Lakh/crore money, percent, days, ageInDays
  dashboard.greeting.ts     Office-time greeting
  dashboard.series.ts       headcountSeries, payrollSeries, lastMonths, scale
  dashboard.attrition.ts    Rolling 12-month attrition
  dashboard.payroll-card.ts Shared by the admin and Finance dashboards
  dashboard.admin.ts        ┐
  dashboard.hr.ts           │
  dashboard.finance.ts      ├ one builder per role
  dashboard.manager.ts      │
  dashboard.employee.ts     ┘
  *.test.ts                 9 files, ~1,400 lines
```

### Design decisions worth knowing before changing anything

1. **The role comes from the JWT.** If a parameter ever appears, the design has gone wrong.
2. **No role gate on the route.** The switch is the dispatch; a gate would describe it twice.
3. **Import services, never re-derive.** Especially the attendance day grid.
4. **Every card settles independently**, and a failed card keeps its label.
5. **Never fake a number.** No synthesised trends, no `৳0` for "not started", no `0%` for a zero denominator.
6. **Format server-side.** A threshold or unit belongs next to the query that produced it.
7. **One tone file.**
8. **The feed is a mapper.** If it queries a feature table, it has become an access-control hole.
9. **Count once for card and badge.**
10. **Lakh and crore**, sign before symbol.
11. **`dashboard.types.ts` is hand-mirrored** from `client/components/dashboard/types.ts` — no shared package, by design.

### Constants and thresholds

| Constant | Value | File |
| --- | --- | --- |
| Cards per role | 4 | every builder |
| Feed items | 5 | every builder that has one |
| Table rows | 5 (6 for the manager's merged queue) | builders |
| Series length | 6 months | `headcountSeries(6)`, `payrollSeries(6)` |
| Attrition window | 12 months | `rollingAttrition(12)` |
| `LAKH` / `CRORE` | 100,000 / 10,000,000 | `dashboard.format.ts` |
| Attendance rate bounds | good 90, bad 75 | employee and manager cards |
| Attrition bounds | good 10, bad 20 | `attritionCard` |

### Frontend

One `DashboardPage` component for all five landing pages, reached through five thin route wrappers (`app/(dashboard)/{admin,hr,finance,manager,employee}/page.tsx`).

**Sections render on presence, not role.** `feed` and `timeClock` are optional on the payload, so whichever roles get them are covered without a role branch — including whichever role gets one next.

`ROUTE_GROUP` maps role → route group explicitly rather than deriving it: `SUPER_ADMIN` maps to `/admin` and `FINANCE_OFFICER` to `/finance`, so *any transformation clever enough to cover both would be one nobody could read.*

The skeleton matches the real grid's dimensions so the page does not jump on load.

`ActivityFeed` renders an **absolute** date stamp rather than "2h ago": *a relative one has to read the clock during render, which makes the component impure and its output dependent on when React happened to re-render it.*

The dashboard is the only page that calls attendance's check-in/check-out mutations outside the attendance page itself.

### Known gaps / limitations (as implemented)

- **No refresh interval.** The dashboard is fetched once per mount; unlike the attendance board and approvals queue, it does not poll.
- **Only two real series exist.** Everything else is current-state. Adding a third means storing history somewhere.
- **No per-user customisation.** Card selection, order and thresholds are fixed per role in code.
- **No date-range control.** Windows are fixed: 6 months for series, 12 for attrition, 14 days for the leave outlook.

### Two confirmed dead links

Both verified against the App Router directory listing and the nav configs:

- **`/employee/payslips` does not exist.** `payslipCard` sets `href: "/employee/payslips"` in both its branches ([dashboard.employee.ts:85,100](../../server/src/modules/dashboard/dashboard.employee.ts#L85)), but the employee route group has `payroll`, not `payslips`. The card is a dead link; the working route is `/employee/payroll`.
- **`/manager/approvals` does not exist.** `buildManagerDashboard` uses it three times — the greeting CTA, the table's "view all" href, and a `badges` key ([dashboard.manager.ts:250,258,261](../../server/src/modules/dashboard/dashboard.manager.ts#L250)). There is no `approvals` directory under `app/(dashboard)/manager/` and no matching nav item, so the CTA and table link are dead **and the `/manager/approvals` badge never renders** — no nav entry has that href to hang it on. The manager's approvals actually live on `/manager/attendance` and `/manager/leave`; the second badge key, `/manager/leave`, does match a nav item and works.

Neither is caught by a test: the dashboard tests assert card values and badge *counts*, not that an `href` resolves to a route.

---

## Files Reviewed

### Server — the module

- [server/src/modules/dashboard/dashboard.routes.ts](../../server/src/modules/dashboard/dashboard.routes.ts)
- [server/src/modules/dashboard/dashboard.controller.ts](../../server/src/modules/dashboard/dashboard.controller.ts)
- [server/src/modules/dashboard/dashboard.service.ts](../../server/src/modules/dashboard/dashboard.service.ts) — the five-way dispatch
- [server/src/modules/dashboard/dashboard.types.ts](../../server/src/modules/dashboard/dashboard.types.ts)
- [server/src/modules/dashboard/dashboard.cards.ts](../../server/src/modules/dashboard/dashboard.cards.ts) — `settleCards`
- [server/src/modules/dashboard/dashboard.feed.ts](../../server/src/modules/dashboard/dashboard.feed.ts) — a mapper, not a merger
- [server/src/modules/dashboard/dashboard.tone.ts](../../server/src/modules/dashboard/dashboard.tone.ts)
- [server/src/modules/dashboard/dashboard.format.ts](../../server/src/modules/dashboard/dashboard.format.ts)
- [server/src/modules/dashboard/dashboard.greeting.ts](../../server/src/modules/dashboard/dashboard.greeting.ts)
- [server/src/modules/dashboard/dashboard.series.ts](../../server/src/modules/dashboard/dashboard.series.ts)
- [server/src/modules/dashboard/dashboard.attrition.ts](../../server/src/modules/dashboard/dashboard.attrition.ts)
- [server/src/modules/dashboard/dashboard.payroll-card.ts](../../server/src/modules/dashboard/dashboard.payroll-card.ts)
- [server/src/modules/dashboard/dashboard.admin.ts](../../server/src/modules/dashboard/dashboard.admin.ts)
- [server/src/modules/dashboard/dashboard.hr.ts](../../server/src/modules/dashboard/dashboard.hr.ts)
- [server/src/modules/dashboard/dashboard.finance.ts](../../server/src/modules/dashboard/dashboard.finance.ts)
- [server/src/modules/dashboard/dashboard.manager.ts](../../server/src/modules/dashboard/dashboard.manager.ts)
- [server/src/modules/dashboard/dashboard.employee.ts](../../server/src/modules/dashboard/dashboard.employee.ts)

### Server — tests (9 files, ~1,400 lines)

`dashboard.admin.test.ts` · `dashboard.cards.test.ts` · `dashboard.employee.test.ts` · `dashboard.feed.test.ts` · `dashboard.finance.test.ts` · `dashboard.format.test.ts` · `dashboard.hr.test.ts` · `dashboard.manager.test.ts` · `dashboard.routes.test.ts` · `dashboard.series.test.ts` · `dashboard.service.test.ts`

### Server — the services it consumes

- [server/src/modules/event/event.service.ts](../../server/src/modules/event/event.service.ts) — see [event-logging.md](event-logging.md)
- [server/src/modules/attendance/attendance.summary.ts](../../server/src/modules/attendance/attendance.summary.ts) · `attendance.service.ts` · `attendance.approval.ts` · `attendance.time.ts`
- [server/src/modules/leave/leave.service.ts](../../server/src/modules/leave/leave.service.ts)
- [server/src/modules/payroll/payroll.preflight.ts](../../server/src/modules/payroll/payroll.preflight.ts) · `payroll.service.ts` · `payroll.money.ts` · `payroll.events.ts`

### Server — consumers

- [server/src/modules/employee/employee.insights.ts](../../server/src/modules/employee/employee.insights.ts) — reuses `MONTH_LABELS`, `lastMonths`, `scale`, `bdt`

### Client

- [client/lib/api/dashboard.ts](../../client/lib/api/dashboard.ts)
- [client/components/dashboard/dashboard-page.tsx](../../client/components/dashboard/dashboard-page.tsx) — one component, five pages
- [client/components/dashboard/activity-feed.tsx](../../client/components/dashboard/activity-feed.tsx)
- [client/components/dashboard/stat-card.tsx](../../client/components/dashboard/stat-card.tsx) · `chart-card.tsx` · `data-table.tsx` · `hero-banner.tsx` · `time-clock-card.tsx` · `tag.tsx` · `page-header.tsx`
- [client/components/dashboard/types.ts](../../client/components/dashboard/types.ts) — the mirror of `dashboard.types.ts`
- [client/components/dashboard/notification-bell.tsx](../../client/components/dashboard/notification-bell.tsx) — **not** dashboard-driven
- Route pages: `client/app/(dashboard)/{admin,hr,finance,manager,employee}/page.tsx`

### Existing documentation consulted

- [docs/features/event-logging.md](event-logging.md) — the feed's source
- [docs/features/attendance.md](attendance.md) · [leave.md](leave.md) · [payroll.md](payroll.md) · [employee.md](employee.md) — the services consumed
- [CLAUDE.md](../../CLAUDE.md)
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary)

---

## Testing Checklist

### Dispatch

- [ ] `GET /api/dashboard` returns `401` unauthenticated
- [ ] Each of the five roles receives its own builder's payload
- [ ] The payload always carries exactly four `stats`
- [ ] `role` in the payload matches the JWT
- [ ] There is no way to request another role's dashboard

### Card isolation

- [ ] One rejecting builder leaves the other three cards good
- [ ] A failed card keeps its **label**
- [ ] A failed card does **not** render as zero
- [ ] A failed card is flagged `failed: true` and toned red
- [ ] The rejection reason is logged, not swallowed
- [ ] `settleCards` never throws, even when every builder rejects
- [ ] `settleCards` returns an empty array for no builders

### Super Admin

- [ ] "Awaiting your approval" counts submitted runs plus **calculated** draft settlements
- [ ] A draft settlement never calculated is **excluded**
- [ ] The card is green and reads "Clear" when nothing waits
- [ ] The payroll badge is driven by the same number as the card
- [ ] "Total employees" counts only `ACTIVE` staff and names joiners and departments
- [ ] It carries a real headcount trend
- [ ] …and **omits** the trend rather than sending zeros when there is no history
- [ ] "This month's payroll" reads "Not started" when no run exists, **never ৳0**
- [ ] …and puts the run's status in words when one exists
- [ ] …and asks for the current **office** month
- [ ] "Attendance backlog" names the age of the oldest pending record
- [ ] …is green when nothing is pending
- [ ] …drives the attendance badge from the same count
- [ ] The chart draws six months of payroll, gaps included
- [ ] The activity table renders **without resolving a single name**
- [ ] The feed is scoped by the event log's own visibility filter

### HR

- [ ] "Leave requests" names the oldest request's age
- [ ] The leave badge matches the card
- [ ] "Headcount" splits active and on-leave
- [ ] "On leave today" reports against the rostered total
- [ ] Attrition names the 12-month window in words
- [ ] Attrition renders `"—"` for zero average headcount, never `0%`
- [ ] The department chart makes one name lookup, not N
- [ ] The waiting table is oldest first with an age tag

### Finance

- [ ] Run readiness preflights the **previous** month
- [ ] It is green and says ready when nothing blocks
- [ ] It names the first blocker in words
- [ ] It crosses the year boundary backwards in January
- [ ] Exchange rate reads "Not set" in red when none exists
- [ ] …is green for a rate effective today and red for one ten days old
- [ ] …takes the newest rate by effective date
- [ ] Outstanding reimbursements exclude a claim already on a payslip or settlement
- [ ] …sum a foreign claim at **its own frozen rate**, not today's
- [ ] …exclude an unconvertible claim from the sum but still count it
- [ ] …read "Nothing owed" when there is nothing
- [ ] …drive the expenses badge from the same count
- [ ] The chart uses the same payroll series the admin chart uses
- [ ] Every claim row shows a currency
- [ ] Claims are listed oldest first
- [ ] The dashboard survives `preflight` failing

### Manager

- [ ] Pending approvals merge leave, expense and attendance into one count
- [ ] The badge matches
- [ ] The weekly chart labels holidays and weekly offs rather than showing gaps
- [ ] `getWeeklySummary` is called exactly once, for the office week
- [ ] The "Waiting on you" table merges all three queues **oldest first**
- [ ] A manager with no reports gets empty rows without crashing

### Employee

- [ ] The leave balance lists the per-type breakdown
- [ ] A **negative** earned-leave balance renders negative and red
- [ ] Attendance reads the employee's own summary only
- [ ] …says nothing is recorded rather than dividing by zero
- [ ] A BDT payslip renders in BDT with no equivalent line
- [ ] A USD payslip renders in USD **with the BDT equivalent underneath**
- [ ] "None yet" when nothing has been published
- [ ] Expense claims split awaiting-review from approved-but-unpaid
- [ ] …scoped to the caller's own claims
- [ ] The time clock carries **server** time, never a browser clock
- [ ] …names the assigned shift rather than a hardcoded string
- [ ] …reads as checked in only while a check-in has no check-out
- [ ] …surfaces why today is not a working day, in the greeting
- [ ] The feed reads the event log and queries **no** feature table
- [ ] An empty feed renders as an empty state, not a spinner
- [ ] An account with no employee row fails cleanly with a `403`
- [ ] The dashboard survives one card failing

### Feed mapping

- [ ] Every severity maps to a tone
- [ ] The initial comes from the event type's **area**, not a name
- [ ] `title`, `meta` and `href` pass through untouched
- [ ] A null `meta` renders as an empty string, not "null"
- [ ] Query order is preserved, never re-sorted
- [ ] An empty history returns an empty array
- [ ] The mapper **queries nothing**

### Formatting and tone

- [ ] A payroll total reads in lakh, not millions
- [ ] A large total reads in crore
- [ ] A small amount groups with separators
- [ ] Zero renders as `৳0`
- [ ] A negative puts the sign **before** the symbol
- [ ] `percent` returns `"—"` for a zero denominator
- [ ] `days(0)` reads "today"
- [ ] `ageInDays` is never negative
- [ ] `queue`, `aging`, `blockers`, `staleness` and `rate` each match their documented thresholds
- [ ] `rate` handles both directions — 95% attendance green, 95% attrition red
- [ ] The greeting uses office time, not server or browser time

### Series

- [ ] `lastMonths` returns the N months ending with the current one, oldest first
- [ ] `endDay` is UTC midnight so a last-working-day comparison is inclusive
- [ ] `scale` maps the largest value to 100 and leaves all-zero as all-zero
- [ ] `headcountSeries` counts somebody employed on the month end
- [ ] …uses `lastWorkingDay`, not `employmentStatus`
- [ ] `payrollSeries` includes a month with no run as an empty-display bar
- [ ] …counts only `APPROVED` and `DISBURSED` runs

### Attrition

- [ ] The denominator is the **average** of opening and closing headcount
- [ ] A leaver with a null `lastWorkingDay` is excluded
- [ ] Zero average headcount returns `null`, rendered `"—"`

### Client

- [ ] One component serves all five landing pages
- [ ] Sections render on **presence**, not role
- [ ] The skeleton matches the real grid so the page does not jump
- [ ] `href` values are prefixed with the reader's route group
- [ ] A failed card renders its error state while siblings render normally
- [ ] The activity feed shows an **absolute** date stamp, not "2h ago"
- [ ] The time clock ticks from `serverNow`
- [ ] Check-in and check-out from the dashboard invalidate the same queries the attendance page uses
