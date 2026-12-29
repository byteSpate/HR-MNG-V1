# Event Logging

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> Companion document: [dashboard.md](dashboard.md), the event log's principal consumer. Every feature module emits into this log — see [attendance.md](attendance.md), [leave.md](leave.md), [employee.md](employee.md) and [payroll.md](payroll.md) for the events each one writes.

---

## Overview

The Event module is the system's **activity log**: one row per user action, carrying who it concerns, what it says, and who is allowed to see it.

It is deliberately small — four source files, ~250 lines — because almost all of its design lives in two decisions:

1. **One row per *action*, not per record.** Bulk-approving a fortnight of attendance for sixteen people writes **160 audit rows and exactly one event**.
2. **Audience is stored as a rule on the row, resolved at read.** A company-wide announcement is one insert, not 1,248.

Everything else follows from those. There is no fan-out job, no notification table, no Prisma middleware, and no automatic emission anywhere — **every event is an explicit call in a service**, because only the calling code knows whether one user action touched one record or a hundred.

### Event vs. audit — the distinction the whole module rests on

The system has **three** logs, and they are not interchangeable:

| Log | Granularity | Answers | Has FKs? |
| --- | --- | --- | :-: |
| `Event` | One row per **user action** | *"What happened, and who needs telling?"* | **No** |
| `AuditLog` | One row per **record changed** | *"Who changed this thing, and what was it before?"* | No (polymorphic) |
| `AttendanceAudit` | One row per **attendance record changed** | Same, for attendance | **Yes**, cascading |

A feed built on the audit tables would be 160 lines nobody reads. An audit trail built on events could not answer *"who approved this specific day"*. Both are right, and no post-hoc de-duplication rule can recover the distinction — it would have to guess at intent from timestamps and actors. **The emitting code already knows**, which is why `emitEvent` and `writeAudit` are called from different places on purpose and neither replaces the other.

---

## Business Objective

**The problem.** An HR system generates a constant stream of things that happened to people — leave decided, attendance corrected, a payslip published, an asset assigned. Every one of those has an audience, and the audiences overlap in awkward ways: an employee's leave rejection concerns them and their manager, but not HR's whole team; a payroll run concerns Finance and the Super Admin, but not the employee it will pay; an announcement concerns everybody, or one department.

Getting that wrong is not a UX problem. Showing an employee's leave rejection to the whole company is a privacy incident, and it looks exactly like a feed that worked.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| A feed nobody reads because bulk actions flood it | One row per action, not per record |
| A company-wide notice costing 1,248 inserts | Audience stored as a rule, resolved by an indexed `OR` at read |
| "Who was on the notification list?" | A question about **the rule that was true**, not about a job that ran |
| A read that forgets its permission filter | **There is no unfiltered list function**, not even internally |
| A feed row breaking when the thing it describes is renamed or deleted | `title`, `meta` and `href` are frozen at emit |
| A log that vanishes when an employee is deleted | **No foreign keys** to `Employee` or `User` |
| A notification announcing something that was rolled back | `emitEvent` accepts a transaction client and *only* a transaction client |
| An event with no audience — written, invisible, and silent about it | At least one audience is enforced **in the type**, not at runtime |
| Salary figures on a screen in an open-plan office | No figures in any payroll or settlement `title`/`meta` |
| A manager being notified about a report's payslip they cannot open | An explicit `null` manager suppresses the reporting-line lookup |

---

## Functional Requirements

### Writing

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | `emitEvent(tx, input)` is the only way to write an event | `event.emit.ts` |
| FR-2 | It accepts a **transaction client and only** a transaction client, enforced at compile time | `EventTx` |
| FR-3 | There is no Prisma middleware and no automatic emission; every event is an explicit service call | `event.emit.ts` header |
| FR-4 | `severity` defaults to `INFO` | `emitEvent:44` |
| FR-5 | `actorUserId` may be null, meaning the system did it | `EventBase` |
| FR-6 | When `subjectEmployeeId` is set and `managerEmployeeId` is `undefined`, the subject's reporting manager is resolved **inside the same transaction** and frozen onto the row | `emitEvent:31` |
| FR-7 | An **explicit `null`** manager means "no manager audience" and suppresses that lookup | `emitEvent:30` |
| FR-8 | A subject with no manager writes `null` rather than throwing | `emitEvent:38` |
| FR-9 | At least one audience is required, enforced by the `EventAudience` union type | `event.types.ts:126` |
| FR-10 | Four audience mechanisms: `subjectEmployeeId`, `targetRoles[]`, `companyWide`, `audienceDepartmentId` | `AudienceExtras` |
| FR-11 | `title`, `meta` and `href` are frozen at emit | `EventBase` |
| FR-12 | `href` is **role-agnostic** — `"/leave"`, not `/employee/leave` | `EventBase:97` |
| FR-13 | `payload` carries the facts behind the rendered strings, kept alongside rather than instead | `EventBase:103` |
| FR-14 | `EventType` is a TS union in front of a `String` column — a new type is a deploy, not a migration | `event.types.ts:19` |

### Reading

| # | Requirement | Source |
| --- | --- | --- |
| FR-15 | `GET /api/events` requires authentication and **no role** — every role reads the same endpoint and sees a different feed | `event.routes.ts` |
| FR-16 | **There is no unfiltered list function**, not even internal | `event.service.ts` header |
| FR-17 | `visibleToFilter` builds a four-clause indexed `OR`: company-wide, target role, subject-or-manager, department | `visibleToFilter` |
| FR-18 | The subject/manager clauses are **dropped entirely** for an account with no employee row, never compared against null | `visibleToFilter:69` |
| FR-19 | There is **no blanket admin clause** — HR and Super Admin see what emitting code targets at them | `visibleToFilter:57` |
| FR-20 | A scheduled announcement's event is held back until `payload.publishAt` arrives | `notYetPublished` |
| FR-21 | That filter's first clause exempts non-announcement types, or every other event would vanish | `notYetPublished:42` |
| FR-22 | The publish check is an **instant** comparison, not a calendar date | `listEvents:104` |
| FR-23 | Results order by `createdAt desc, id desc` — `createdAt` alone duplicates rows across cursor pages | `listEvents:116` |
| FR-24 | Cursor pagination fetches `limit + 1` to learn whether another page exists without a second query | `listEvents:119` |
| FR-25 | `limit` defaults to 20 and is capped server-side at 50 | `DEFAULT_LIMIT`, `MAX_LIMIT` |
| FR-26 | The response **never carries** `payload`, `actorUserId` or any audience column | `EventItem`, `toItem` |
| FR-27 | Optional `entity` / `entityId` filters narrow to one record's timeline | `ListEventsOptions` |
| FR-28 | An entity the caller cannot see returns an **empty page, not a 403** | `event.routes.test.ts` |

---

## User Flow

### A. Employee — the activity feed

1. Signs in and lands on their dashboard. The **Recent activity** panel shows the five most recent events they are entitled to see.
2. That is: events where they are the subject (their own leave approved, their attendance corrected, their payslip published), plus anything company-wide (an announcement), plus anything targeted at their department.
3. They do **not** see a colleague's leave rejection, a payroll run, or anything targeted at HR.
4. Each row shows an initial derived from the event area (`leave.approved` → `L`), a tone from severity, the frozen title and meta, and an absolute date stamp.
5. Clicking through uses the role-agnostic `href` prefixed with their own route group: `"/leave"` becomes `/employee/leave`.
6. A brand-new employee sees an empty state — *"Nothing has happened yet. Activity shows up here as you use the system."* — not a spinner. A new employee genuinely has no history, and that is a fact rather than a failure.

### B. Reporting manager — their team's activity

1. The same panel, a different feed. They see events where they are the subject **or** where they are the frozen `managerEmployeeId`.
2. So: a report's leave request, a report's attendance regularisation, their own bulk attendance decision.
3. They do **not** see a report's payslip. `payslip.published` is emitted with an explicit `null` manager precisely because payroll's own rule is that a manager may not see their reports' pay — a silently resolved reporting line would route pay information to someone the payslip endpoint refuses.

### C. HR — targeted events

1. HR sees what emitting code aims at them via `targetRoles: ["HR_ADMIN"]`: leave decisions, attendance corrections, employee joins and exits, bank-detail changes.
2. HR does **not** see everything. An employee's leave rejection is between them and their manager, and there is no blanket admin clause to override that.

### D. Super Admin — the same rule

1. No special case. A Super Admin sees company-wide events, events targeted at `SUPER_ADMIN`, and anything where they are the subject or manager — which for a bare admin account with no employee row is nothing from those two clauses.
2. The admin dashboard's "Recent activity" table is this same feed, rendered as rows.

### E. Anyone — one record's timeline

1. `GET /api/events?entity=PAYROLL_RUN&entityId=<id>` narrows to one record's history.
2. The visibility filter still applies. Asking for a run they cannot see returns an **empty page**, not a `403` — a 403 would confirm the record exists.

---

## System Flow

### Emitting

```text
Inside a feature service's transaction:

  await prisma.$transaction(async (tx) => {
      ...the actual change...
      await emitEvent(tx, { type, severity?, actorUserId?,
                            entity, entityId,
                            subjectEmployeeId? | targetRoles? |
                              companyWide? | audienceDepartmentId?,
                            managerEmployeeId?,
                            title, meta?, href?, payload? })
  })

emitEvent:
  subjectEmployeeId = input.subjectEmployeeId ?? null

  managerEmployeeId:
      input.managerEmployeeId === undefined AND subject exists
          → look up subject.reportingManagerId INSIDE tx, freeze it
      input.managerEmployeeId === null
          → no manager audience; NO lookup
      input.managerEmployeeId === "<id>"
          → use it as given
      subject has no manager
          → null, not an error (the CEO filing leave is not an error)

  Event.create { …, severity: ?? INFO,
                    targetRoles: ?? [],
                    companyWide: ?? false,
                    audienceDepartmentId: ?? null }
```

If the surrounding transaction rolls back, the event goes with it. That is the whole reason the signature refuses the global client — *an event that survives a rolled-back transaction announces something that did not happen.*

### Reading

```text
GET /api/events?limit&cursor&entity&entityId
  → requireAuth                              (no requireRole, deliberately)
  → eventQuery.parse                          400 on a bad limit
  → scopeForActor(actor):
        Employee.findUnique({ userId })  →  { employeeId, departmentId }
        both null for an administrative account — a normal state
  → where = AND[
        visibleToFilter(actor, scope) = OR[
            { companyWide: true },
            { targetRoles: { has: actor.role } },
            …if employeeId: { subjectEmployeeId }, { managerEmployeeId },
            …if departmentId: { audienceDepartmentId }
        ],
        notYetPublished(now) = OR[
            { type: { not: "announcement.published" } },      ← load-bearing
            { payload: { path: ["publishAt"], lte: now } }
        ],
        …optional entity / entityId
    ]
  → findMany  orderBy [createdAt desc, id desc]  take limit+1
              cursor ? { cursor: { id }, skip: 1 }
  → items = first `limit` rows, mapped to EventItem
             (payload, actorUserId and every audience column dropped)
    nextCursor = rows.length > limit ? last item's id : null
```

### The audience model, visually

```text
EMIT TIME — the rule is written onto the row
┌──────────────────────────────────────────────────────────────┐
│ Event                                                        │
│   subjectEmployeeId    = "emp-42"   ← the person it is about │
│   managerEmployeeId    = "emp-07"   ← frozen at emit         │
│   targetRoles          = ["HR_ADMIN"]                        │
│   companyWide          = false                               │
│   audienceDepartmentId = null                                │
└──────────────────────────────────────────────────────────────┘

READ TIME — the rule is evaluated against the reader
   emp-42 (subject)      → matches subjectEmployeeId        ✓
   emp-07 (manager)      → matches managerEmployeeId        ✓
   an HR_ADMIN           → matches targetRoles              ✓
   emp-99 (a colleague)  → matches nothing                  ✗
   a FINANCE_OFFICER     → matches nothing                  ✗
```

The alternative — fanning out to one row per recipient at emit — turns a company-wide announcement into 1,248 inserts and makes *"who was on the list"* a question about a job that ran, rather than about the rule that was true.

---

## Features

### 1. One row per action

The clearest demonstration is attendance's bulk decision. A manager approving a fortnight for sixteen people produces:

```text
160 × AttendanceAudit    "who decided this specific day"
  1 × Event              "Approved 160 attendance records"
```

`decideOne` takes a `suppressEvent` flag for exactly this: the audit row is written either way, and that flag *is* the entire difference between the two logs. The batch's detail stays recoverable — `payload.attendanceIds` lists every id — it simply is not announced 160 times.

### 2. Audience as a rule

Four mechanisms, combinable:

| Mechanism | Meaning | Example |
| --- | --- | --- |
| `subjectEmployeeId` | The person it is about | `leave.approved` → the requester |
| `managerEmployeeId` | Their manager, frozen at emit | Resolved automatically from the subject |
| `targetRoles[]` | Whole roles | `payroll.run.submitted` → `["SUPER_ADMIN"]` |
| `companyWide` | Everyone | A company announcement |
| `audienceDepartmentId` | One department | A department-scoped announcement — **one row, not 200** |

**The manager is frozen at emit, not joined at read.** Two consequences, both deliberate: the read becomes an indexed equality instead of a subquery, and the person notified stays *whoever was their manager when it happened* — not whoever inherited the team afterwards.

**`undefined` and `null` mean different things**, and the distinction is load-bearing. `undefined` means "work it out from the subject"; explicit `null` means "this event has no manager audience". Payroll's `payslip.published` passes `null` because a manager may not see their reports' payslips — a silently resolved reporting line would route pay information to someone the payslip endpoint refuses.

### 3. No unfiltered read

Stated in the service header and true of the code: **there is no list function without the filter**, not even an internal one.

> *The filter is not a parameter that can be omitted, because a read that forgets it leaks a leave rejection to the whole company and looks exactly like a read that remembered.*

There is also **no blanket admin clause**. HR and Super Admin see what emitting code targets at them, and a test asserts that a Super Admin does not see everything.

### 4. No foreign keys

`Event` has **no** FK to `Employee` or `User`, on purpose. An event is a historical record and must outlive the rows it refers to — *a cascade delete that silently erases the log of what someone did is the opposite of what a log is for.*

This is why `title` and `meta` are frozen at emit: reads never need to join back to those ids, so an event whose actor has since been deleted still renders correctly today.

`audienceDepartmentId` is a plain id rather than a relation for the same reason.

### 5. Frozen presentation

`title`, `meta` and `href` are written at emit and never re-rendered:

| Field | Frozen because |
| --- | --- |
| `title` | The leave type may be renamed; the request may be deleted |
| `meta` | Carries the employee name and dates — a manager's feed of five identical "Casual leave requested" lines is useless without it |
| `href` | **Role-agnostic.** One row is seen by an employee, their manager and HR, so a frozen `/employee/leave` would be a broken link for two of the three |

`payload` sits alongside rather than instead: an email template needs more than a feed line, and a notification must not have to parse `title` back apart.

### 6. Severity

Four levels, and one convention worth knowing:

| Severity | Meaning | Feed tone |
| --- | --- | --- |
| `INFO` | Something happened | neutral |
| `SUCCESS` | It went well | green |
| `WARNING` | **Somebody now has to act**, or something needs attention | yellow |
| `ERROR` | A fault | red |

`payroll.run.submitted` is `WARNING` because it is what the Super Admin's "Awaiting your approval" card counts. `leave.rejected` is `WARNING` and **not** `ERROR` — *a rejection is a decision, not a fault, and `ERROR` would put a red badge on a manager doing their job.*

### 7. Scheduled announcements

A scheduled announcement has no moment at which anything is written — its visibility falls out of a time comparison. So the event is emitted **when the schedule is set**, carrying `payload.publishAt`, and held back at read.

The alternative is a cron job emitting on a tick, which is exactly the job the announcements design avoided and which fails silently on the one morning it matters.

The filter's first clause — `type != "announcement.published"` — is load-bearing: only announcement events carry `publishAt`, so without it **every other event type would vanish** the moment this filter was applied. A test asserts precisely that.

**Important announcements (December 2026).** `Announcement.isImportant` does two more things. It opens
in front of each reader (`GET /api/announcements/popups`) until they press **I have read it**, which marks
their notification as read. And it is emailed once: straight after publishing, or by the 5-minute job when
it was scheduled. `emailedAt` is claimed before the first send, so two callers cannot both send it.
Every announcement also has its own tab on the bell and on the Notifications page (`tab=announcements`).
Changing one that nobody has seen yet announces it again from the start. Deleting one, or making it a draft
again, removes its event and its notifications.

### 8. Cursor pagination

`orderBy: [{ createdAt: "desc" }, { id: "desc" }]`. The `id` tiebreak is not decorative: `createdAt` alone duplicates rows across cursor pages when two events share a timestamp — **which they routinely do**, since a single request can emit two events inside one transaction.

`take: limit + 1` learns whether another page exists without a second count query. `MAX_LIMIT` is 50, because *beyond this a feed is not being read, it is being scraped.*

### 9. Privacy of figures

**No figures in any payroll or settlement `title` or `meta`.** *"Your June payslip is ready"*, never the amount.

> *A feed is on screen in an open-plan office and over a shoulder on a train; the number stays behind the authorisation the payslip endpoint already enforces.*

Run-level events carry no amounts either, for a different reason: the company's monthly wage bill is not a number that belongs on a dashboard card Finance shares in a standup.

Similarly, `employee.bank_changed` carries **field names only** — an account number does not belong in an activity feed.

### 10. The event catalogue

34 types across nine areas:

| Area | Types |
| --- | --- |
| Leave | `requested`, `approved`, `rejected`, `cancelled` |
| Attendance | `regularised`, `corrected`, `decided`, `bulk_decided` |
| Payroll | `run.created`, `run.processed`, `run.submitted`, `run.approved`, `run.rejected`, `run.disbursed`, `payslip.published` |
| Expense | `submitted`, `approved`, `rejected`, `reimbursed` |
| Settlement | `calculated`, `approved`, `paid` |
| Announcement | `published` |
| Employee | `joined`, `exited`, `bank_changed` |
| Asset | `assigned`, `acknowledged`, `returned`, `request.submitted`, `request.approved`, `request.rejected`, `retired`, `marked_lost`, `imported` |

Two documented **absences**, recorded in the union's own comments so they read as decisions:

- **Asset fulfilment emits nothing of its own.** It creates an assignment, which already emits `asset.assigned` with the request id in the payload. Two events for one action would put the same fact in the feed twice.
- **Asset repairs emit nothing at all.** *Events are for people who need telling, and nobody needs telling that a monitor went to the vendor.* Repairs are covered by `AuditLog` and the open-repairs list.

Leave reverts also emit nothing — see [leave.md](leave.md).

---

## User Roles & Permissions

There is **one endpoint and no role gate**. Every authenticated role calls `GET /api/events` and receives a different feed, because scoping is `visibleToFilter` — which is not a parameter that can be omitted. *A role gate here would imply the filter is optional for whoever passes it.*

What each role actually sees:

| Reader | Sees |
| --- | --- |
| `EMPLOYEE` | Events where they are the subject · company-wide · their department |
| `REPORTING_MANAGER` | The above, **plus** events where they are the frozen `managerEmployeeId` |
| `HR_ADMIN` | Company-wide · anything targeted at `HR_ADMIN` · their own subject/manager events if they have an employee row |
| `FINANCE_OFFICER` | Company-wide · anything targeted at `FINANCE_OFFICER` |
| `SUPER_ADMIN` | Company-wide · anything targeted at `SUPER_ADMIN` — **not everything** |

Asserted by tests:

- An employee does not see another employee's events.
- Two employees get different feeds, overlapping only on company-wide rows.
- A manager sees a report's event but **not** the payroll run.
- Finance sees the payroll run but **not** an employee's leave rejection.
- HR does not see a leave rejection aimed at the subject and their manager.
- A Super Admin does not see everything either.
- An account with no employee row drops the subject/manager clauses entirely rather than matching every event with a null subject.

---

## Inputs

### `EventInput` (server-internal — there is no write API)

| Field | Required | Notes |
| --- | :-: | --- |
| `type` | ✅ | One of the 34 `EventType` values |
| `severity` | ❌ | Default `INFO` |
| `actorUserId` | ❌ | Null = the system did it |
| `entity` | ✅ | Polymorphic, as `AuditLog` is |
| `entityId` | ✅ | |
| `subjectEmployeeId` | Conditional* | The person it is about |
| `targetRoles` | Conditional* | Non-empty array when used as the audience |
| `companyWide` | Conditional* | |
| `audienceDepartmentId` | Conditional* | |
| `managerEmployeeId` | ❌ | `undefined` = resolve from subject · `null` = no manager audience |
| `title` | ✅ | Frozen |
| `meta` | ❌ | Frozen |
| `href` | ❌ | Frozen, **role-agnostic** |
| `payload` | ❌ | JSON facts behind the strings |

\* **At least one** audience is required, enforced by the `EventAudience` union — a compile error, not a runtime check.

### Query parameters (`GET /api/events`)

| Parameter | Format | Default |
| --- | --- | --- |
| `limit` | integer 1–100 at the schema; **capped at 50** in the service | 20 |
| `cursor` | The id of the last item on the previous page | — |
| `entity` | ≤ 64 chars | — |
| `entityId` | ≤ 64 chars | — |

---

## Outputs

### `EventPage`

```text
{ items: [ { id, type, severity, entity, entityId,
             title, meta, href, createdAt } ],
  nextCursor: string | null }
```

**Deliberately narrower than the row.** `payload`, `actorUserId` and every audience column are absent, because they are how the log decides who sees what rather than something a client needs — and `payload` can carry figures that `title` was written to keep off an open-plan screen. Two tests assert this.

`nextCursor` is null on the last page.

### Stored `Event` row

Adds `actorUserId`, `subjectEmployeeId`, `managerEmployeeId`, `targetRoles[]`, `companyWide`, `audienceDepartmentId` and `payload`.

---

## Validation Rules

| Rule | Enforcement | Failure |
| --- | --- | --- |
| At least one audience | `EventAudience` union type | **Compile error** |
| Transaction client only | `EventTx` with `$connect?: never` | **Compile error** |
| `limit` 1–100 | Zod | `400` |
| `limit` capped at 50 | `Math.min` in the service | Silently capped |
| `entity` / `entityId` ≤ 64 chars | Zod | `400` |
| Authentication | `requireAuth` | `401` |
| Visibility | `visibleToFilter`, unavoidable | Empty page, never `403` |

**The `$connect?: never` brand is load-bearing rather than decorative.** `PrismaClient` is structurally assignable to `Prisma.TransactionClient` (the deny-list only removes members), so without the brand the signature would document an intent the compiler never enforced. It is `$connect` and not `$transaction` because Prisma 7 kept `$transaction` on the interactive-transaction client, so branding on that one collapses the whole intersection to `never`.

Two tests are **compile-time** assertions: the global prisma client is rejected, and an event with no audience is rejected.

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Auth** | `requireAuth`, `AccessTokenPayload` |
| **Employee** | `Employee.reportingManagerId` and `departmentId` lookups — by id only, never by FK |
| `config/prisma` | The client singleton |

That is the whole list. The event module imports no feature module.

### Modules that depend on this one

Every module that changes something a person should know about:

| Emitter | Events |
| --- | --- |
| **Leave** | 4 — see [leave.md](leave.md) |
| **Attendance** | 4 — see [attendance.md](attendance.md) |
| **Payroll** | 7 — see [payroll.md](payroll.md) |
| **Employee** | 3 — see [employee.md](employee.md) |
| **Expense** | 4 |
| **Settlement** | 3 |
| **Asset** | 9 |
| **Announcement** | 1, with `publishAt` in the payload |
| **Dashboard** | **Reads only** — `listEvents` for every role's feed. See [dashboard.md](dashboard.md) |

### Database entities

| Table | Role |
| --- | --- |
| `Event` | The log. **No foreign keys.** Five indexes: `createdAt`, `(subjectEmployeeId, createdAt)`, `(managerEmployeeId, createdAt)`, `(audienceDepartmentId, createdAt)`, `(entity, entityId, createdAt)` |
| `EventSeverity` enum | `INFO` \| `SUCCESS` \| `WARNING` \| `ERROR` |

Migration: `20260801123706_event_log_and_announcements` · `20260801134305_event_department_audience` (added `audienceDepartmentId`).

The four compound indexes exist because `visibleToFilter` is a four-clause `OR` — each clause needs its own index or the feed degrades to a table scan as the log grows.

### API endpoints

| Method | Path | Role gate | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/events` | *any authed* — **no role gate** | The caller's own feed, or one entity's timeline |

There is **no write endpoint**. Events are emitted only from inside service transactions.

---

## Edge Cases

### Emitting

| Case | Handling |
| --- | --- |
| The surrounding transaction rolls back | The event goes with it — the signature makes this impossible to get wrong |
| Someone passes the global `prisma` client | **Compile error** |
| An event with no audience | **Compile error** |
| The subject has no reporting manager (the CEO filing leave) | `null`, not an error |
| An event that must **not** reach the subject's manager | Pass explicit `null` — payroll's `payslip.published` does |
| A bulk action over 160 records | One event, 160 audit rows |
| An announcement to a 200-person department | **One** row with `audienceDepartmentId` |
| A seeded or system action | `actorUserId: null`, which reads as "the system did it" |
| The actor is later deleted | The row survives — no FKs, and `title` was frozen |
| The leave type is renamed after emit | The feed row still reads what it read |

### Reading

| Case | Handling |
| --- | --- |
| An administrative account with no employee row | Subject/manager clauses **dropped**, not compared against null — otherwise `subjectEmployeeId = null` would match every event that has no subject |
| An account with no department | Department clause dropped |
| Two events sharing a `createdAt` | The `id` tiebreak stops cursor pages duplicating them |
| A scheduled announcement before its publish time | Held back |
| Every other event type while that filter is active | **Still visible** — the first clause exempts them |
| An announcement scheduled for 14:00 | Instant comparison, so it does not go live at midnight |
| `limit=500` | `400` from Zod (max 100), and the service caps at 50 regardless |
| A non-numeric limit | `400` |
| Asking for an entity the caller cannot see | **Empty page**, not `403` |
| The last page | `nextCursor: null` |
| The cursor row itself | Skipped |
| A brand-new employee | Empty feed, rendered as an empty state |

---

## Technical Notes

### Architecture

```text
server/src/modules/event/
  event.routes.ts       1 route, requireAuth only
  event.controller.ts   One handler
  event.validators.ts   The query schema
  event.types.ts        ★ EventType union, EventTx brand, EventAudience union
  event.emit.ts         ★ emitEvent — the only writer
  event.service.ts      ★ visibleToFilter + listEvents — the only readers
  *.test.ts             3 files, ~680 lines
```

Four source files, ~250 lines. The design lives in the type system as much as in the code.

### Design decisions worth knowing before changing anything

1. **One row per action.** If you find yourself emitting inside a loop, ask whether the caller knows it is one action.
2. **`emitEvent` takes only a transaction client**, enforced by the `$connect?: never` brand.
3. **At least one audience, enforced in the type.** An event with no audience is written, invisible, and silent about it — that failure has to be impossible to write rather than caught late.
4. **Audience is a rule on the row**, evaluated at read. Never fan out.
5. **The manager is frozen at emit.** Do not join it at read.
6. **`undefined` ≠ `null`** for `managerEmployeeId`.
7. **No foreign keys.** The log outlives its subjects.
8. **Presentation is frozen.** Never re-render a feed row from live data.
9. **`href` is role-agnostic**; the client prefixes its route group.
10. **No unfiltered read exists.** Do not add one "for internal use".
11. **No blanket admin clause.**
12. **No figures in payroll or settlement titles.**
13. **`EventType` is a union over a `String` column** — a new type is a deploy, not a migration.

### Constants

| Constant | Value | File |
| --- | --- | --- |
| `MAX_LIMIT` | 50 | `event.service.ts:22` |
| `DEFAULT_LIMIT` | 20 | `event.service.ts:23` |
| Zod `limit` max | 100 | `event.validators.ts` |
| Event types | 34 | `event.types.ts` |

Note the mismatch: Zod accepts up to 100 and the service caps at 50. A request for 80 succeeds and returns 50 rather than erroring.

### Frontend

`client/lib/api/events.ts` exposes `listEvents` with the same four query parameters. Its doc comment states the contract plainly: *scoping is entirely server-side — there is no way to ask for somebody else's events, and an entity id the caller cannot see returns an empty page rather than a 403.*

The dashboard consumes events through its own payload rather than calling this endpoint directly for the landing page; see [dashboard.md](dashboard.md).

`NotificationBell` is **not** driven by the event log. It derives a preview from leave data already in the React Query cache, fetches nothing, and deliberately has **no unread badge** — *a count implies something was delivered, and HR must never believe an employee was told when no email left the system.*

### Known gaps / limitations (as implemented)

- **No read/unread state.** Events have no per-user read tracking, so there is no unread count anywhere.
- **No delivery.** The log is a feed, not a notification system. Emails are sent separately by the modules that need them (attendance digests, payslips, credentials) and are not driven by events.
- **No retention policy.** Nothing prunes the table. Not identifiable from current implementation whether one is planned.
- **No write API.** Deliberate, but it means there is no way to backfill or correct an event.
- **`limit` bounds disagree** between the validator (100) and the service (50) — benign, but a request for 80 silently returns 50.
- **No event for a leave revert**, and none for asset fulfilment or repairs. All three are documented decisions, not oversights.

---

## Files Reviewed

### Server — the module

- [server/src/modules/event/event.types.ts](../../server/src/modules/event/event.types.ts) — the `EventType` union, `EventTx` brand, `EventAudience` union
- [server/src/modules/event/event.emit.ts](../../server/src/modules/event/event.emit.ts) — the only writer
- [server/src/modules/event/event.service.ts](../../server/src/modules/event/event.service.ts) — `visibleToFilter`, `listEvents`
- [server/src/modules/event/event.routes.ts](../../server/src/modules/event/event.routes.ts)
- [server/src/modules/event/event.controller.ts](../../server/src/modules/event/event.controller.ts)
- [server/src/modules/event/event.validators.ts](../../server/src/modules/event/event.validators.ts)

### Server — tests (3 files, ~680 lines)

`event.emit.test.ts` (includes two compile-time assertions) · `event.routes.test.ts` · `event.service.test.ts`

### Server — emitters

- [server/src/modules/leave/leave.events.ts](../../server/src/modules/leave/leave.events.ts)
- [server/src/modules/attendance/attendance.events.ts](../../server/src/modules/attendance/attendance.events.ts) — *"the module the whole event/audit separation exists for"*
- [server/src/modules/payroll/payroll.events.ts](../../server/src/modules/payroll/payroll.events.ts)
- [server/src/modules/employee/employee.events.ts](../../server/src/modules/employee/employee.events.ts)
- `server/src/modules/{expense,settlement,asset,announcement}/*.events.ts`

### Server — consumers

- [server/src/modules/dashboard/dashboard.feed.ts](../../server/src/modules/dashboard/dashboard.feed.ts) — *"a mapper, not a merger"*
- [server/src/modules/dashboard/dashboard.admin.ts](../../server/src/modules/dashboard/dashboard.admin.ts) · `dashboard.employee.ts` · `dashboard.manager.ts`

### Database

- [server/prisma/schema.prisma](../../server/prisma/schema.prisma) — `Event` (850–896), `EventSeverity`
- Migrations: `20260801123706_event_log_and_announcements` · `20260801134305_event_department_audience`

### Client

- [client/lib/api/events.ts](../../client/lib/api/events.ts)
- [client/components/dashboard/activity-feed.tsx](../../client/components/dashboard/activity-feed.tsx)
- [client/components/dashboard/notification-bell.tsx](../../client/components/dashboard/notification-bell.tsx) — **not** event-driven

### Existing documentation consulted

- [docs/features/attendance.md](attendance.md) · [leave.md](leave.md) · [employee.md](employee.md) · [payroll.md](payroll.md) — the emitters
- [CLAUDE.md](../../CLAUDE.md)
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary)

---

## Testing Checklist

### Emitting

- [ ] Every field maps through to the row
- [ ] `severity` defaults to `INFO` and the audience columns default to empty
- [ ] The manager is resolved from the subject **inside the same transaction**
- [ ] A subject with no manager writes `null` rather than throwing
- [ ] An explicit `null` manager means "no manager audience" and performs **no lookup**
- [ ] A manager passed explicitly is used without a lookup
- [ ] A null actor is accepted and means the system did it
- [ ] The global prisma client is **rejected at compile time**
- [ ] An event with no audience is **rejected at compile time**
- [ ] A rolled-back transaction writes no event

### Visibility

- [ ] An employee sees events they are the subject of
- [ ] A manager sees their reports' events but not a peer's
- [ ] HR sees only what was targeted at HR
- [ ] HR does **not** see a leave rejection aimed at the subject and their manager
- [ ] A Super Admin does **not** see everything
- [ ] Everyone sees a company-wide event
- [ ] The employee clauses are dropped entirely for an account with no employee row
- [ ] A department-scoped event reaches only that department
- [ ] The department clause is dropped for an account with no department
- [ ] Two employees get different feeds, overlapping only on company-wide rows
- [ ] Finance sees a payroll run and not an employee's leave rejection
- [ ] A manager sees a report's event and not the payroll run

### Reading

- [ ] The visibility filter is **always** applied
- [ ] Ordering is `createdAt desc, id desc`
- [ ] Cursor pages do not duplicate rows sharing a `createdAt`
- [ ] The cursor row itself is skipped
- [ ] `nextCursor` is present only when another page exists, and null on the last page
- [ ] The limit is capped server-side
- [ ] A limit above the Zod cap returns `400`
- [ ] A non-numeric limit returns `400`
- [ ] A scheduled announcement is held back until its publish time
- [ ] **Every other event type stays visible** while that filter is active
- [ ] The publish check compares instants, not calendar dates
- [ ] `entity` narrows to one entity
- [ ] An entity the caller cannot see returns an **empty list, not `403`**
- [ ] That entity's timeline is returned to somebody who may see it
- [ ] The response **never** carries audience columns, `payload` or `actorUserId`
- [ ] An account with no employee row does not crash the read
- [ ] Unauthenticated requests return `401`

### Cross-module emission

- [ ] Bulk-approving 14 attendance records writes 14 audit rows and **1** event
- [ ] A single attendance decision writes 1 audit row and 1 event
- [ ] The bulk event's payload lists every id
- [ ] A batch of 14 with 2 failures announces **12**
- [ ] A batch where every id fails emits nothing
- [ ] `payslip.published` carries an explicit null manager
- [ ] No payroll or settlement event carries a figure in `title` or `meta`
- [ ] `employee.bank_changed` carries field names, never values
- [ ] `leave.rejected` is `WARNING`, not `ERROR`
- [ ] `payroll.run.submitted` is `WARNING`
- [ ] A leave revert emits **no** event
- [ ] Asset fulfilment emits no event of its own
- [ ] Asset repairs emit no events

### Client

- [ ] The feed renders an empty state, not a spinner, for a new employee
- [ ] `href` is prefixed with the reader's own route group
- [ ] The initial comes from the event type's area, never a name lookup
- [ ] Severity maps to a tone
- [ ] A null `meta` renders as an empty string, not the word "null"
- [ ] The notification bell shows **no unread badge**
