# Performance optimization plan

**Written:** 2026-09-17. **Status:** investigation only. No code was changed.

This plan is evidence-first. Every finding names the file and line that proves
it. Where I could not measure something, I say so and put the measurement in
Phase 1 instead of guessing.

---

## 1. How the system is put together

Two separate projects, deployed apart.

```
Browser
  → Vercel (Next.js 16, App Router, 129 routes)
      → /api/auth/* only: rewritten through the Next server (next.config.ts)
      → everything else: straight to Heroku with a Bearer token
  → Heroku (Express 5, hr-payroll-server, 1 web dyno)
      → Prisma 7 + pg adapter, pool max 5
      → PostgreSQL on Supabase
  → Cloudinary (file uploads)
  → Brevo SMTP (all outbound email)
  → node-cron inside the web dyno (5 schedules)
```

There is **no Redis, no queue, no CDN in front of the API, and no worker dyno**.
Background work runs on timers inside the same process that serves requests.

### The request flow for a normal page

This is the path that matters most, and it is longer than it looks:

1. Browser loads the Vercel HTML and the JS bundle.
2. React hydrates.
3. `SessionProvider` fires `refreshSession()` in a `useEffect`
   (`client/lib/auth/session-context.tsx:27`).
4. That call goes browser → Vercel → Heroku → back. **Two network hops**,
   because auth is proxied.
5. Only when the access token lands does `status` become `authenticated`.
6. Every page query is gated on that (`enabled: isAuthed` — 77 files do this),
   so **nothing starts until step 5 finishes**.
7. Each query hits Heroku, which makes between 1 and 15 database round trips.

Steps 3 to 6 are a serial waterfall with no data on the screen.

### Server layout

21 modules under `server/src/modules/`. Largest by non-test lines:

| Module | Files | Lines | Prisma call sites |
|---|---|---|---|
| sales | 39 | 10,360 | 83 |
| attendance | 19 | 4,974 | 42 |
| asset | 21 | 4,744 | 28 |
| payroll | 15 | 3,254 | 29 |
| accounting | 14 | 3,284 | 22 |
| employee | 14 | 2,930 | 34 |
| auth | 14 | 2,143 | 43 |
| dashboard | 17 | 1,762 | 32 |

Schema: **71 models, 100 `@@index`, 17 `@@unique`, 42 migrations**.

### Client layout

- 342 `.tsx` files; **186 carry `"use client"`**.
- **162 `useQuery` call sites**.
- **0 `next/dynamic` or `React.lazy` calls**.
- **0 list virtualization** of any kind.
- Built output: **4.0 MB of JavaScript across 110 chunks** (uncompressed, on
  disk after `npm run build`, which exited 0).

---

## 2. The baseline, honestly

### What is already measured

One real measurement exists, and it is in a code comment
(`server/src/config/prisma.ts:8-12`):

> "The dev Supabase project is in Seoul: from Dhaka, opening a connection took
> about a second and each query 120 to 250 ms (measured 2026-09-14)."

Read that carefully. It is **a developer's laptop in Dhaka talking to Seoul**.
It is *not* Heroku talking to Supabase. Those are different numbers and nobody
has taken the second one. That single unknown decides how much the rest of this
plan is worth, which is why it is the first task in Phase 1.

### What is not measured

Everything else. Specifically:

- No request timing. `morgan("dev")` prints a response time to stdout and
  nothing reads it (`server/src/app.ts:56`).
- No Prisma query logging. The client is built with no `log` option
  (`server/src/config/prisma.ts:31`).
- No p50/p95/p99 anywhere.
- No count of database round trips per request.
- No `pg_stat_statements` use in the repo.
- No `EXPLAIN` or `EXPLAIN ANALYZE` run against anything.
- No bundle analyzer. `next build` printed route names but no sizes.
- No Lighthouse or Web Vitals numbers.

A grep for `console.time|performance.now` across the server returns only
business-logic uses of `Date.now()`. There is no instrumentation at all.

**So this plan ranks findings by the size of the mechanism, not by measured
milliseconds.** Phase 1 exists to replace that ranking with a measured one.

---

## 3. Findings

---

### F1. The API sends every response uncompressed

**Area:** Backend / Network

**Current behavior:** Express serves plain JSON with no compression. Heroku's
router does not gzip for you.

**Evidence:** `server/package.json` dependencies are `@prisma/adapter-pg,
@prisma/client, bcrypt, cloudinary, cookie-parser, cors, dotenv, exceljs,
express, helmet, jsonwebtoken, morgan, multer, node-cron, nodemailer, pg,
prisma, puppeteer, zod`. There is **no `compression`**. A grep for
`compression` across `server/src` returns nothing. The only cache headers in the
codebase are three `Cache-Control: no-store` lines (`sales.controller.ts:442`,
`weekly.controller.ts:30`, `weekly.controller.ts:78`).

The payloads that suffer are the big ones: the org attendance grid (roster ×
days, built by `attendance.grid.ts:170-195`), the accounting ledger, the
employee list, and every dashboard payload. These are highly repetitive JSON —
the same keys on every row — which is exactly what gzip is good at.

**Impact:** Critical

**Expected benefit:** JSON of this shape typically compresses 70–85%. On a
300 KB attendance grid that is roughly 300 KB → 50 KB. On a mobile or hotel
connection that is seconds.

**Recommended optimization:** Add `compression()` middleware in
`server/src/app.ts`, after `helmet()` and before the routes. Set a threshold
around 1 KB so tiny responses are not wrapped for nothing.

**Relevant ECC skills:** `backend-patterns`, `latency-critical-systems`,
`production-audit`

**Risks / trade-offs:** A little CPU per response on a dyno already shared with
cron jobs and puppeteer. Compression and streaming interact badly in some
setups, but nothing here streams. Very low risk.

**How to measure before:** `curl -s -o /dev/null -w '%{size_download}\n'` on the
three biggest endpoints with a real token.

**How to verify after:** The same command with `-H 'Accept-Encoding: gzip'`.
Compare `size_download` and confirm `content-encoding: gzip` comes back.

---

### F2. TanStack Query runs with no defaults, so nothing is ever cached

**Area:** Frontend

**Current behavior:** The QueryClient is created bare:

```tsx
// client/lib/query/query-provider.tsx:7
const [queryClient] = useState(() => new QueryClient())
```

No `defaultOptions`. That means `staleTime: 0` and `refetchOnWindowFocus: true`
for all 162 queries. Every query is stale the instant it arrives. Every mount
refetches. Every time the user clicks back into the tab, everything refetches.

**Evidence:** Across the whole client there is **1** occurrence of `staleTime`,
**5** of `refetchOnWindowFocus` and **3** of `refetchInterval`, against **162**
`useQuery` call sites. The data being fetched is HR data — leave types, shifts,
departments, the employee directory, the chart of accounts. None of it changes
minute to minute.

**Impact:** Critical

**Expected benefit:** Removes most repeat network traffic. A user who moves
between `/hr/leave` and `/hr/employees` and back currently pays full latency
three times for the same list.

**Recommended optimization:** Set defaults on the QueryClient — a global
`staleTime` of 30–60 seconds and `refetchOnWindowFocus: false`. Then raise
`staleTime` per query for reference data that barely moves (shifts, leave types,
departments, chart of accounts): 5–15 minutes is defensible. Leave it low only
where freshness genuinely matters, such as the attendance punch state.

**Relevant ECC skills:** `react-patterns`, `react-performance`

**Risks / trade-offs:** Stale reads. The honest mitigation is that mutations
already invalidate — the codebase uses `useQueryClient` and invalidation
consistently — so the staleness window only affects data changed by *someone
else*. Decide the window per query where it matters, not only globally.

**How to measure before:** DevTools Network tab — count XHRs for one
navigate-away-and-back cycle on `/hr/leave`.

**How to verify after:** Same cycle, same count. Expect zero on the second visit
inside the stale window.

---

### F3. Nothing can load until a client-side auth refresh completes

**Area:** Frontend / Network

**Current behavior:** The access token is fetched in a `useEffect` after
hydration, and 77 files gate their queries on it.

**Evidence:**

```tsx
// client/lib/auth/session-context.tsx:27-42
useEffect(() => {
  refreshSession().then(res => { setAccessToken(...); setStatus("authenticated") })
}, [])
```

and 77 files containing `enabled: Boolean(accessToken)` or `enabled: isAuthed`.
The refresh call is also the one route that is **proxied** through Vercel
(`client/next.config.ts`), so it pays browser → Vercel → Heroku rather than
browser → Heroku.

**Impact:** Critical

**Expected benefit:** This is dead time on every page load, before any data
request has even been sent. Removing one full round trip from the critical path
of every page is the largest structural frontend win available.

**Recommended optimization:** Three options, best first.

1. Do the refresh in the Next server (a Server Component or route handler in the
   dashboard layout) and hand the token down, so the browser never pays for it.
   This is the real fix and it fits the App Router.
2. Keep the client refresh but start the independent queries in parallel with
   it, accepting a 401 retry once the token lands.
3. At minimum, `preconnect` to the API origin so the TCP and TLS handshake to
   Heroku is warm when the first real query fires.

**Relevant ECC skills:** `react-performance` (waterfalls are its rule 1),
`latency-critical-systems`

**Risks / trade-offs:** Option 1 touches the auth design, which the codebase has
clearly thought hard about (see the cookie notes in `CLAUDE.md`). It must not
break the first-party cookie arrangement. This is a design change, not a tweak,
and deserves its own spec.

**How to measure before:** DevTools waterfall on a cold `/hr` load. Record the
gap between navigation start and the first non-auth API request.

**How to verify after:** The same gap. Target: the first data request starts
within a few hundred ms of hydration, not after a full round trip.

---

### F4. The sidebar refetches the entire dashboard payload

**Area:** Frontend / Backend

**Current behavior:** `Sidebar` is rendered by `DashboardShell`, which every
role layout uses. It runs the same `["dashboard"]` query the landing page runs,
in order to get nav badge counts.

**Evidence:**

```tsx
// client/components/dashboard/sidebar.tsx:250-255
const { data } = useQuery({
  queryKey: ["dashboard"],
  queryFn: () => getDashboard(accessToken!),
  enabled: externalBadges === undefined && status === "authenticated" && !!accessToken,
})
const badges = externalBadges ?? data?.badges ?? {}
```

The dashboard payload is expensive. `buildAdminDashboard`
(`server/src/modules/dashboard/dashboard.admin.ts:159-207`) makes roughly 15
database round trips. With F2 in force this refetches on window focus and
whenever the shell remounts — for example moving between route groups, `/admin`
→ `/sales`.

The comment in the file explains *why* the key is shared: so a badge and the
card it mirrors never disagree. That reasoning is sound and should be kept. The
problem is the cost, not the sharing.

**Impact:** High

**Expected benefit:** The sidebar needs about eight integers. It currently pays
for four stat cards, a six-month chart series and a six-row table to get them.

**Recommended optimization:** Two steps.

1. Immediately: give `["dashboard"]` a `staleTime` of a minute or two. One line,
   and it removes most of the waste.
2. Properly: add a small `GET /api/dashboard/badges` returning only the counts.
   `buildAdminDashboard` already computes them in a dedicated `Promise.all`
   block (`dashboard.admin.ts:161-172`) separate from the cards, so the split is
   clean. The sidebar uses that; the landing page keeps the full payload and can
   seed the badge cache from it.

**Relevant ECC skills:** `react-patterns`, `backend-patterns`

**Risks / trade-offs:** Step 2 creates a second source for the same numbers,
which is exactly what the existing comment warns against. Mitigate by deriving
both from one function on the server, so there is still one calculation.

**How to measure before:** Count `GET /api/dashboard` calls over a ten-minute
session moving between pages.

**How to verify after:** The same count, plus server time in
`buildAdminDashboard`.

---

### F5. The admin dashboard runs the same two counts twice

**Area:** Backend / Database

**Current behavior:** `approvalQueue()` runs two `count` queries. It is called
once in `buildAdminDashboard`, and then `awaitingApprovalCard` calls it again
even though it is handed the total.

**Evidence:**

```ts
// dashboard.admin.ts:36-37
async function awaitingApprovalCard(count: number): Promise<DashboardStat> {
  const { runs, settlements } = await approvalQueue()   // second call
```

```ts
// dashboard.admin.ts:161-163
const [queue, attendanceBacklog, assetQueue] = await Promise.all([
  approvalQueue(),                                      // first call
```

`approvalQueue` is two `count` queries (`dashboard.admin.ts:29-32`). So the
dashboard does four counts where two would do.

**Impact:** Medium

**Expected benefit:** Two fewer round trips on the most-loaded endpoint in the
system. If the Heroku → Supabase hop turns out to be ~100 ms, that is ~200 ms
off every admin page load, since F4 makes this run on every page.

**Recommended optimization:** Pass the whole `queue` object into
`awaitingApprovalCard` instead of just `count`. It already has it.

**Relevant ECC skills:** `backend-patterns`

**Risks / trade-offs:** None. This is a pure simplification.

**How to measure before:** Prisma query log — count queries per
`GET /api/dashboard` as SUPER_ADMIN.

**How to verify after:** The same count. Expect exactly two fewer.

---

### F6. 87% of list queries have no row limit

**Area:** Database

**Current behavior:** Most `findMany` calls fetch every matching row.

**Evidence:** A script walking every non-test `.ts` file under `server/src`
(excluding `generated/`) and reading each `findMany` block:

- **28** `findMany` calls carry a `take`.
- **191** do not.
- Only **4 files** in the entire server use `skip:` —
  `accounting.journal.service.ts`, `event.service.ts`,
  `notification.service.ts`, `opportunity.service.ts`.
- `cursor:` appears 8 times.

Most are correct today because the table is small or the `where` is tight. The
ones that are not:

| Site | Query | Grows with |
|---|---|---|
| `dashboard.series.ts:83` | every Employee row, no `where` | headcount, forever |
| `sales/dashboard.service.ts:137-163` | every communication + audit + meeting row in scope | activity, forever |
| `attendance.grid.ts:172` | every Attendance row for roster × window | headcount × days |
| `sales-daily-email.job.ts:41` | every PENDING task due today or earlier | the overdue backlog |
| `payroll.service.ts:522,531` | every unswept adjustment and claim for the roster | headcount |
| `weekly.service.ts:170` | every SalesAccount in scope | accounts, forever |

**Impact:** High — but as a *trend*, not as today's number.

**Expected benefit:** Bounded memory and bounded response time as the data set
grows. The company is small now, so most of these are fine. They will not stay
fine.

**Recommended optimization:** Do **not** add `take` everywhere. That would break
correctness where the full set is genuinely needed — payroll must see every
claim. Instead:

1. Split the list into three groups: *must be complete* (payroll, accounting
   runs), *should be paginated* (user-facing lists), *should be an aggregate*
   (see F7).
2. Add cursor pagination only to the user-facing lists, following the pattern
   `event.service.ts` already uses — it has a `MAX_LIMIT` of 50 and a
   `DEFAULT_LIMIT` of 20 and is a good model.
3. Leave the rest alone and write down why.

**Relevant ECC skills:** `postgres-patterns`, `backend-patterns`

**Risks / trade-offs:** Pagination changes API shapes and the client must
follow. Doing it wholesale is a large, risky change for little present benefit.
Doing it to the handful of tables that actually grow is cheap.

**How to measure before:** For each candidate endpoint, `SELECT count(*)` on the
driving table and record the JSON response size.

**How to verify after:** Response size stops tracking table size.

---

### F7. Sums and distinct counts are computed in JavaScript after loading every row

**Area:** Database

**Current behavior:** Several places load full row sets only to reduce them to
one number.

**Evidence:** Three concrete cases.

1. **Pipeline value.** `sales/dashboard.service.ts:192` fetches every ongoing
   deal's `amount` and sums it in `money()` (`dashboard.service.ts:95-102`):

   ```ts
   prisma.opportunity.findMany({ where: { ...owned, status: "ONGOING" }, select: { amount: true } })
   ```

   This should be `aggregate({ _sum: { amount: true }, _count: true })`. The
   only reason it is not is that `money()` also counts unpriced deals — which a
   second `count` with `amount: null` gives you.

2. **Accounts worked on.** `sales/dashboard.service.ts:133-163` fetches every
   `salesCommunication`, every matching `auditLog` and every completed
   `salesMeeting` row in the window, purely to build a `Set` of account ids and
   return `ids.size`. Three unbounded reads to produce one integer. Postgres
   does `COUNT(DISTINCT)` for this without moving the rows.

3. **Payroll chart.** `dashboard.series.ts:110-118` fetches six months of runs
   with **every payslip nested inside**, then sums `netPayableBdt` in JS. For
   200 employees that is 1,200 payslip rows serialized over the wire to produce
   six numbers. A `groupBy` on `payrollRunId` with `_sum` returns six rows.

**Impact:** High

**Expected benefit:** Each becomes a constant-size response instead of one that
grows with the business. Case 3 is clearest: ~1,200 rows → 6 rows.

**Recommended optimization:** Replace each with `aggregate` or `groupBy`. These
are localized changes with existing tests around them
(`dashboard.series.test.ts`, the sales dashboard tests), so they are safe.

**Relevant ECC skills:** `postgres-patterns`, `backend-patterns`

**Risks / trade-offs:** `Decimal` handling changes shape — `_sum` returns a
Decimal or null, and null (no rows) must not become `0` on a screen. The
codebase is already strict about this: "a month with no run is a zero-height bar
with an empty display, not an omitted entry" (`dashboard.series.ts:100`). Keep
that rule.

**How to measure before:** Row counts returned by each of the three queries, and
the wall time of the endpoint.

**How to verify after:** The same numbers. Row counts should become constant.

---

### F8. The headcount sparkline reads the whole Employee table

**Area:** Database

**Current behavior:**

```ts
// dashboard.series.ts:83-86
const employees = await prisma.employee.findMany({
  select: { joiningDate: true, lastWorkingDay: true },
})
```

No `where`, no `take`. Six months are then counted by filtering the array in JS.

**Evidence:** The code above. It runs inside `headcountCard`
(`dashboard.admin.ts:57`), which runs on the admin and HR dashboards — which,
per F4, run on every page.

**Impact:** Medium

**Expected benefit:** Small today (a few hundred rows), and it is honestly a
reasonable trade: six `count` queries would be six round trips, and one read of
two small columns may well be faster against a distant database.

**Recommended optimization:** Leave it until Phase 3, then replace with one
grouped query — or accept it and add a comment saying the trade was deliberate.
Do **not** "fix" it into six round trips.

**Relevant ECC skills:** `postgres-patterns`

**Risks / trade-offs:** Turning one query into six would make it worse on a
high-latency link. That is the trap here.

**How to measure before:** `SELECT count(*) FROM "Employee"` and the wall time
of `headcountSeries`.

**How to verify after:** Wall time, with the row count held constant.

---

### F9. `Event.actorUserId` has no index, and the weekly report filters on it

**Area:** Database

**Current behavior:** The `Event` table has five indexes, none on `actorUserId`.

**Evidence:** Schema (`prisma/schema.prisma`, `model Event`):

```prisma
@@index([createdAt])
@@index([subjectEmployeeId, createdAt])
@@index([managerEmployeeId, createdAt])
@@index([audienceDepartmentId, createdAt])
@@index([entity, entityId, createdAt])
```

The query (`sales/weekly.service.ts:198-206`):

```ts
prisma.event.findMany({
  where: { type: { in: DEAL_CHANGE_EVENTS }, actorUserId: actor.sub,
           createdAt: { gte: fromInstant, lte: toInstant } },
})
```

Postgres will use `@@index([createdAt])` for the range and then filter every row
in that week by `actorUserId` and `type`. Acceptable for one week today; worse
as the event log grows, which it does on every action in the system.

**Impact:** Medium

**Expected benefit:** Turns a range-scan-then-filter into a direct index lookup.
The weekly report page is opened by every sales user every week.

**Recommended optimization:** Add `@@index([actorUserId, createdAt])` — equality
column first, range column second. **Confirm with `EXPLAIN ANALYZE` first**: if
the weekly window is small the planner may already be fine, and the index would
only cost writes.

**Relevant ECC skills:** `postgres-patterns`

**Risks / trade-offs:** One more index on a table written to on nearly every
action. `Event` is append-only, so the cost is one index insert per event —
small but real, on a hot write path.

**How to measure before:** `EXPLAIN ANALYZE` with a realistic window. Record the
node type and actual rows.

**How to verify after:** The same `EXPLAIN ANALYZE`. Expect an index scan on the
new index and a lower "Rows Removed by Filter".

---

### F10. `AuditLog` has no index for the sales dashboard's filter

**Area:** Database

**Current behavior:** `AuditLog` is the polymorphic audit table for payroll,
expenses, settlements, employees, assets, costs **and** sales. It has two
indexes: `(entity, entityId, changedAt)` and `(changedAt)`.

**Evidence:** The sales dashboard filters on a combination neither index serves
(`sales/dashboard.service.ts:144-155`):

```ts
prisma.auditLog.findMany({
  where: { entity: "OPPORTUNITY", changedBy: ..., changedAt: window },
  select: { entityId: true },
})
```

`entityId` is not in the filter, so `(entity, entityId, changedAt)` helps only
on its first column. `changedBy` is not indexed at all.

**Impact:** Medium, rising

**Expected benefit:** `AuditLog` receives a row for every audited write across
seven modules. It will be one of the largest tables in the database. This query
runs on the sales dashboard, which the whole sales team opens daily.

**Recommended optimization:** Add `@@index([entity, changedBy, changedAt])` —
equality, equality, range, the right order. Again, **`EXPLAIN ANALYZE` first**.

**Relevant ECC skills:** `postgres-patterns`

**Risks / trade-offs:** A third index on a heavily-written table. `writeAudit`
(`server/src/utils/audit.ts:120`) is called inside almost every transaction in
the system, so this cost is paid on every write. Justify it with a measured read
improvement, or do not do it.

**How to measure before:** `EXPLAIN ANALYZE` the query with a realistic
`AuditLog` row count.

**How to verify after:** The same plan, plus write latency on a representative
transaction before and after.

---

### F11. The activity feed's permission filter is a five-clause OR over unindexed columns

**Area:** Database

**Current behavior:** Who can see an event is expressed as an `OR` resolved at
read time.

**Evidence:** `server/src/modules/event/event.service.ts:61-74`:

```ts
const clauses = [
  { companyWide: true },
  { targetRoles: { has: actor.role } },
]
if (who.employeeId) clauses.push({ subjectEmployeeId: ... }, { managerEmployeeId: ... })
if (who.departmentId) clauses.push({ audienceDepartmentId: ... })
return { OR: clauses }
```

Three of those columns have a composite index with `createdAt`. Two do not:

- `companyWide` is a plain `Boolean` with no index.
- `targetRoles` is `Role[]` — a Postgres array — with no GIN index, so `has` is
  a containment scan.

Combined with `ORDER BY createdAt DESC LIMIT 20`, this is the classic query
where Postgres cannot use one index for both the filter and the ordering, and
falls back to a BitmapOr plus a sort of the whole matching set.

The design note above the function is right that fan-out-at-write would be worse
for a 1,248-person announcement. The read side just needs index support.

This page is reachable from four role dashboards (`/admin/activity`,
`/hr/activity`, `/finance/activity`, `/manager/activity`).

**Impact:** High

**Expected benefit:** The feed is the one screen whose cost grows with total
system activity rather than with any one user's data.

**Recommended optimization:** **Measure first — this one genuinely needs
`EXPLAIN ANALYZE` before anything changes.** Then, based on what it says:

- A GIN index on `targetRoles` to make `has` an index lookup.
- A partial index `(createdAt DESC) WHERE "companyWide" = true` — partial,
  because only the true rows are ever selected by that clause.
- If the plan is still bad, consider rewriting the `OR` as a `UNION ALL` of five
  indexed queries each with its own `LIMIT`, merged and re-sorted. Prisma cannot
  express that, so it would be `$queryRaw`.

**Relevant ECC skills:** `postgres-patterns`, `backend-patterns`

**Risks / trade-offs:** The `UNION ALL` rewrite drops out of Prisma's type
safety into raw SQL, on a query whose correctness is a **permission boundary**.
The file itself warns: "a read that forgets it leaks a leave rejection to the
whole company and looks exactly like a read that remembered." Do not take that
option unless the indexes fail and the tests are strong.

**How to measure before:** `EXPLAIN (ANALYZE, BUFFERS)` for each role, with a
realistic `Event` row count. Record plan type and execution time.

**How to verify after:** The same plans. Look for index scans replacing
sequential scans, and lower shared-buffer reads.

---

### F12. The attendance backlog card sorts an unsorted index

**Area:** Database

**Current behavior:**

```ts
// dashboard.admin.ts:80-84
prisma.attendance.findFirst({
  where: { approval: "PENDING" },
  orderBy: { date: "asc" },
  select: { date: true },
})
```

`Attendance` has `@@index([approval])` and `@@index([date])`, but not both
together.

**Evidence:** Schema, `model Attendance`: `@@unique([employeeId, date])`,
`@@index([date])`, `@@index([approval])`. `approval` is an enum with few values,
so an index on it alone is not selective. Postgres must find the PENDING rows
and then sort them by date to take the first.

**Impact:** Low today, Medium when the backlog is large

**Expected benefit:** A composite `(approval, date)` makes this "read the first
entry of the index" — constant time regardless of backlog size.

**Recommended optimization:** Replace `@@index([approval])` with
`@@index([approval, date])`. The composite also serves every query that filters
on `approval` alone, so nothing is lost. **This is the cleanest index change in
the plan: it replaces rather than adds, so write cost does not go up.**

**Relevant ECC skills:** `postgres-patterns`

**Risks / trade-offs:** Almost none, given it is a replacement.

**How to measure before:** `EXPLAIN ANALYZE` with a few thousand PENDING rows.

**How to verify after:** Expect "Index Scan ... Limit 1" with no Sort node.

---

### F13. A reference table with a handful of rows is read from 13 different places

**Area:** Cache / Backend

**Current behavior:** `prisma.shift.findMany()` — no `where`, whole table — is
called from 13 sites, including the punch path, the attendance grid, the weekly
report and four cron jobs.

**Evidence:**

```
jobs/attendance-autoclose.job.ts:39      jobs/attendance-digest.job.ts:51
jobs/sales-daily-email.job.ts:53         jobs/sales-weekly-reminder.job.ts:37
attendance/attendance.approval.ts:220    attendance/attendance.corrections.ts:37
attendance/attendance.grid.ts:192        attendance/attendance.punch.ts:54
attendance/attendance.recompute.ts:44    attendance/attendance.service.ts:125
attendance/attendance.shifts.ts:53       leave/leave.service.ts:256
sales/weekly.service.ts:161
```

The `Shift` model's own comment says what it holds: "Null/null is the standing
default", plus dated company-wide overrides such as Ramadan hours. That is a
table with single-digit rows that changes a few times a year.

`attendance.punch.ts:54` means **every check-in and check-out pays a round trip
to read it**.

**Impact:** Medium

**Expected benefit:** One round trip removed from the punch path, the grid, the
weekly report and four jobs. If the Heroku → Supabase hop is ~100 ms, that is
~100 ms off each.

**Recommended optimization:** An in-process cache with a short TTL — a module
holding the rows and a timestamp, 60 seconds, invalidated by the shift mutations
in `attendance.shifts.ts`. **Not Redis.** There is one web dyno; a network hop
to a cache to avoid a network hop to a database is not a trade.

**Relevant ECC skills:** `redis-patterns` (for the cache-aside shape and
invalidation discipline, not for Redis itself), `backend-patterns`

**Risks / trade-offs:** A stale shift definition for up to 60 seconds would
derive attendance against the wrong hours. That is a real correctness risk in a
payroll system, so the mutation path **must** clear the cache, and the TTL is
the backstop, not the mechanism. If the team is not comfortable with that, skip
this finding — it is an optimization, not a defect.

**How to measure before:** Prisma query log — count `SELECT ... FROM "Shift"`
per minute under normal use.

**How to verify after:** The same count. Expect near zero.

---

### F14. Payroll opens a transaction and then queries on a second connection, from a pool of five

**Area:** Backend / Infrastructure

**Current behavior:** `processRun` opens an interactive transaction and, inside
it, calls `getMonthlySummary`, which uses the **global** Prisma client rather
than the transaction client.

**Evidence:**

```ts
// payroll.service.ts:488
return prisma.$transaction(async (tx) => {
  ...
  await tx.payslip.deleteMany({ where: { payrollRunId: id } })
  const summaries = await getMonthlySummary(SYSTEM_ACTOR, run.month, run.year)   // :512
```

`getMonthlySummary` (`attendance/attendance.summary.ts:459-475`) calls
`rosterFor` and `buildDayGrid`, both of which use the imported `prisma`
singleton, not `tx`. Verified: `attendance.summary.ts:66-93` uses `prisma.`
throughout.

The pool is capped at five:

```ts
// config/prisma.ts:24-28
const adapter = new PrismaPg({ connectionString: env.DATABASE_URL,
  max: 5, idleTimeoutMillis: 300_000, connectionTimeoutMillis: 10_000 })
```

So one payroll process holds one connection for the transaction and needs a
second for the summary. Three concurrent payroll processes hold three and each
wait for a fourth and fifth; five concurrent ones deadlock until
`connectionTimeoutMillis` fires at 10 seconds.

The transaction timeout is 15 seconds (`config/prisma.ts:37`), and everything
`getMonthlySummary` does — full roster, full day grid, derived per employee per
day — happens inside that budget while holding locks on `Payslip`.

**Impact:** Critical (an availability risk, not only a speed one)

**Expected benefit:** Removes a deadlock class and shortens the longest
lock-holding transaction in the system.

**Recommended optimization:** Two steps, in order.

1. Compute `getMonthlySummary` **before** opening the transaction and pass the
   result in. The attendance data it reads is not modified by the payroll write,
   so moving it out does not change what the transaction sees in any way that
   matters. This also shrinks the transaction.
2. Separately, audit every `$transaction` callback (178 call sites across the
   server) for other uses of the global `prisma` instead of `tx`.

**Relevant ECC skills:** `backend-patterns`, `postgres-patterns`,
`production-audit`

**Risks / trade-offs:** Moving the read outside the transaction means it is no
longer in the same snapshot. Confirm with the payroll tests that nothing depends
on that. Given `deleteMany` runs first and the summary is derived from
attendance rather than payslips, it should be safe — but this is payroll, so it
needs a careful read and the full suite.

**How to measure before:** Run two concurrent `processRun` calls against a
staging database and watch for P2028 or connection timeouts. Record transaction
duration from the Prisma log.

**How to verify after:** The same test with five concurrent runs. Transaction
duration should drop by the summary's share, and no timeouts should occur.

---

### F15. No code splitting anywhere; one route ships 468 KB of editor

**Area:** Frontend

**Current behavior:** Zero `next/dynamic` and zero `React.lazy` in the client.
All splitting is whatever the bundler does per route automatically.

**Evidence:** Built output measured on disk after a successful `npm run build`:

- 4.0 MB of JavaScript across 110 chunks.
- Largest chunk: **468 KB**, which greps as tiptap (30 matches) and prosemirror
  (7 matches).
- Second: 224 KB, which is react-dom — the framework, unavoidable.

The good news, which I checked rather than assumed: tiptap is reached only from
`components/sales/rich-text-editor.tsx`, imported only by
`components/sales/minutes-editor.tsx`, imported only by
`app/(sales)/sales/meetings/minutes/[id]/page.tsx`. **It is already confined to
one route.** So this is much less serious than the raw number suggests.

**Impact:** Medium (one route), not Critical

**Expected benefit:** The minutes route currently downloads a 468 KB editor
before it can show anything, including the read-only view of minutes already
written. `next/dynamic` with a skeleton defers it until the editor mounts.

**Recommended optimization:** Wrap the editor in `next/dynamic` with
`ssr: false` and a skeleton. Also check whether the read-only minutes view needs
tiptap at all, or whether it renders stored HTML.

**Relevant ECC skills:** `react-performance` (bundle rules), `nextjs-turbopack`

**Risks / trade-offs:** A loading flash where the editor appears. Reserve the
space to avoid layout shift.

**How to measure before:** `next build` with `@next/bundle-analyzer` installed,
or the on-disk chunk sizes above. Record first-load JS for
`/sales/meetings/minutes/[id]`.

**How to verify after:** The same number for that route.

---

### F16. No virtualization on grids that render thousands of cells

**Area:** Frontend

**Current behavior:** Long tables render every row and cell.

**Evidence:** A grep for `virtual`, `windowing` or `react-window` across
`client/components` returns nothing. The candidates:

- `components/attendance/org-sections.tsx` (1,013 lines) — the org attendance
  grid, roster × days. 200 employees × 31 days is 6,200 cells.
- `components/employees/employees-page.tsx` (713 lines).
- `components/asset/asset-page.tsx` (1,524 lines, 7 `useQuery` calls).
- the `components/accounting` ledger pages.

**Impact:** Medium

**Expected benefit:** Smoother scrolling and lower INP on the widest screens.

**Recommended optimization:** Start with the cheap version:
`content-visibility: auto` with `contain-intrinsic-size` on table rows. It is a
CSS-only change, needs no library, and the browser then skips offscreen layout
and paint. Only reach for a virtualization library if that is not enough.

**Relevant ECC skills:** `react-performance`

**Risks / trade-offs:** `content-visibility` can interfere with in-page find and
with sticky headers. Test both. A virtualization library is a much bigger change
and would fight the existing `PanelTable` kit in `record-kit.tsx`.

**How to measure before:** Chrome Performance panel — record a scroll on
`/hr/attendance` with a full roster; read scripting + rendering time and INP.

**How to verify after:** The same recording with the same roster.

---

### F17. The daily sales email sends one message at a time

**Area:** Background job

**Current behavior:**

```ts
// jobs/sales-daily-email.job.ts:110-111
for (const digest of digests) {
  await sendSalesDailyEmail(digest, today)
```

Fully serial. SMTP through Brevo is typically 300–800 ms per message.

**Evidence:** The loop above. Also `prisma.salesTask.findMany` at line 41 has no
`take` and fetches every PENDING task due today or earlier — the overdue
backlog, which only grows.

**Impact:** Low

**Expected benefit:** For 20 sales people the job takes roughly 6–16 seconds.
That is fine. It becomes a problem at 200 people, or if it ever needs to run
inside a request.

**Recommended optimization:** Nothing yet. Note it and revisit if the sales team
grows. If it does, send in small batches with `Promise.all` over chunks of five,
not all at once — Brevo will rate-limit an unbounded fan-out.

**Relevant ECC skills:** `data-throughput-accelerator`, `backend-patterns`

**Risks / trade-offs:** Parallel SMTP risks rate limits and partial-failure
handling that the serial loop makes trivial. Not worth it at this scale.

**How to measure before:** The job already logs a count. Add a duration to the
`guard()` wrapper in `jobs/index.ts:17-24` — one line, and the right place.

**How to verify after:** The same log line.

---

### F18. `morgan("dev")` runs in production

**Area:** Backend

**Current behavior:** `app.use(morgan("dev"))` — `server/src/app.ts:56`.

**Evidence:** The line itself. The `dev` format is built for a terminal: it
colorizes output with ANSI escapes. On Heroku that goes to the log drain as
escape codes.

**Impact:** Low

**Expected benefit:** Marginal on speed. The real benefit is that `combined`
format logs are machine-readable, which Phase 1 needs anyway.

**Recommended optimization:** Use `combined` (or a JSON format) when
`NODE_ENV === "production"`, `dev` otherwise. Do this as part of Phase 1, since
it is the same edit as adding response-time logging.

**Relevant ECC skills:** `production-audit`

**Risks / trade-offs:** None.

**How to measure before / after:** Not a performance metric. Verify by reading a
Heroku log line.

---

### F19. `axios` is installed and never imported

**Area:** Frontend

**Current behavior:** `axios@^1.18.1` is in `client/package.json` dependencies.
A grep for `from "axios"` across the client returns nothing — everything uses
`fetch` through `lib/api/client.ts`.

**Impact:** Low

**Expected benefit:** Nothing at runtime — the bundler tree-shakes it out, so
this does **not** affect the 4.0 MB figure. It affects install time, the
lockfile and the dependency surface for security updates.

**Recommended optimization:** Remove it, after a clean `npm run build` confirms
nothing transitively needs it.

**Relevant ECC skills:** `production-audit`

**Risks / trade-offs:** None, if the build passes.

**How to measure before / after:** `npm ci` wall time and `node_modules` size.

---

### F20. There is no way to know if any of this worked

**Area:** Infrastructure / Measurement

**Current behavior:** No timing, no query counting, no percentiles, no
instrumentation of any kind.

**Evidence:** Set out in section 2. In short: `morgan("dev")` writes a response
time nobody reads; the Prisma client is constructed with no `log` option; there
is no `pg_stat_statements` use in the repo; no bundle analyzer; no Web Vitals.

**Impact:** Critical — this blocks every other finding

**Expected benefit:** Turns this document from a ranked list of mechanisms into
a ranked list of measured milliseconds. Several findings here may turn out to be
worth almost nothing, and one nobody has thought of may dominate. Without
measurement nobody will know which.

**Recommended optimization:** Phase 1, below.

**Relevant ECC skills:** `benchmark-optimization-loop`, `verification-loop`,
`production-audit`, `latency-critical-systems`

**Risks / trade-offs:** Instrumentation has its own cost. Keep it to a timing
middleware and a Prisma event listener, both cheap, and sample rather than log
every query if volume becomes a problem.

**How to measure before / after:** Not applicable; this *is* the measurement.

---

### F21. The distance between the app server and the database is probably the biggest number, and nobody has measured it

**Area:** Infrastructure

**Current behavior:** Heroku runs the API. Supabase hosts the database. The one
recorded measurement says the dev Supabase project is **in Seoul**.

**Evidence:** `server/src/config/prisma.ts:8-12`, quoted in full in section 2.
It records 120–250 ms per query and about a second to open a connection — **from
Dhaka**. The Heroku → Supabase number is not recorded anywhere.

Why this matters more than anything else here: a typical page makes several API
calls, and each API call makes between 1 and 15 database round trips. The admin
dashboard alone makes about 15. If the server-to-database hop is 100 ms, that
endpoint spends 1.5 seconds purely on network, and no amount of query tuning
changes it. If it is 5 ms, it spends 75 ms and most of this document is about
the frontend instead.

**Impact:** Critical, or negligible. That is exactly the point.

**Expected benefit:** If the two are in different regions, co-locating them is
plausibly a 5–10× cut in p95 across every endpoint, for no code change at all.

**Recommended optimization:**

1. **Measure it.** `heroku run bash -a hr-payroll-server`, then time a trivial
   query in a loop. Also check `heroku regions` and the Supabase project region.
2. If they are far apart, moving the Supabase project (or the Heroku app) to the
   same region is the highest-value change available, and it is configuration,
   not code.
3. Only after that does query-level tuning have a stable baseline.

**Relevant ECC skills:** `latency-critical-systems`, `production-audit`,
`postgres-patterns`

**Risks / trade-offs:** Moving a production database is a migration with
downtime and a restore step. It is a real project, not a config toggle. But it
may be worth more than every other item here combined, so it should be
*measured* before anything else is *built*.

**How to measure before:** `SELECT 1` timed in a loop from a Heroku one-off
dyno. Record p50/p95 over 100 iterations.

**How to verify after:** The same loop from the same place.

---

### F22. The connection pool is five, on a dyno that also runs cron and Chrome

**Area:** Infrastructure

**Current behavior:** `max: 5` connections, `connectionTimeoutMillis: 10_000`.
The same dyno runs five cron schedules and launches a shared Chromium for PDFs.

**Evidence:** `config/prisma.ts:24-28` for the pool. `jobs/index.ts:26-58` for
the crons. `utils/pdf.ts:25-38` for the browser. `Procfile` confirms a single
`web:` process and no worker.

The comment explains the five: "Supabase's session pooler allows 15 clients in
all", and room is needed for a second process and for an old and a new dyno
during a deploy. That reasoning is sound.

But the combination is worth stating plainly: a cron job at 09:00 competes with
live requests for the same five connections, and a PDF render holds a Chromium
page on the same 512 MB dyno.

**Impact:** Medium

**Expected benefit:** Removing background work from the request path makes p99
predictable, which is the whole point of p99.

**Recommended optimization:** Do not change the pool number — the comment shows
it was reasoned about. Instead, in Phase 7 and only if measurement justifies it:

1. Move cron to the Heroku Scheduler or a separate worker dyno, so jobs and
   requests do not share a pool.
2. Check whether the Supabase connection string uses the transaction pooler
   (port 6543) or the session pooler (5432). With Prisma's own pool in front,
   the transaction pooler allows far more clients — but it does not support
   prepared statements, so this needs testing, not assuming.

**Relevant ECC skills:** `production-audit`, `postgres-patterns`

**Risks / trade-offs:** A worker dyno costs money. Switching pooler modes can
break Prisma in subtle ways. Neither is free.

**How to measure before:** Log pool wait time. Sample `EMAXCONNSESSION` and
P2028 occurrences from the Heroku logs at 09:00 and 00:01.

**How to verify after:** The same samples during job windows.

---

## 4. Roadmap

Every item carries: priority, problem, solution, file, ECC skills, expected
impact, difficulty, risk, dependency, and the metric to take before and after.

---

## Phase 1 — Measurement and baseline

**Nothing else starts until this phase is done.** Its whole purpose is to find
out which of the 22 findings above actually matter.

### 1.1 Measure the Heroku → Supabase round trip

- **Priority:** 1 (highest in the document)
- **Problem:** F21. The dominant latency term is unknown.
- **Solution:** From `heroku run bash -a hr-payroll-server`, time `SELECT 1`
  100 times and record p50/p95. Record the Heroku region and the Supabase
  region.
- **File:** none — a one-off script in the scratchpad
- **ECC skills:** `latency-critical-systems`, `production-audit`
- **Expected impact:** Decides the priority of everything else
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** p50/p95 of a trivial query, server-side

### 1.2 Add request timing and a Prisma query log

- **Priority:** 2
- **Problem:** F20, F18.
- **Solution:** A small Express middleware recording method, path, status and
  duration. A Prisma `log: ["query"]` event listener counting queries and total
  DB time per request, correlated by an async-local request id. Switch morgan to
  `combined` in production.
- **File:** `server/src/app.ts`, `server/src/config/prisma.ts`
- **ECC skills:** `benchmark-optimization-loop`, `production-audit`
- **Expected impact:** None directly; enables everything
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** every later metric

### 1.3 Record the per-endpoint baseline

- **Priority:** 3
- **Problem:** No p50/p95/p99 exists.
- **Solution:** Drive the ten endpoints below with `autocannon` or `k6` against
  staging, with a real token. Record p50/p95/p99, query count and response size
  for each.
  1. `GET /api/dashboard` (each of the 5 roles)
  2. `GET /api/events` (the activity feed)
  3. `GET /api/attendance/...` org grid, full month
  4. `GET /api/employees`
  5. `GET /api/sales/dashboard`
  6. `GET /api/sales/weekly`
  7. `GET /api/accounting/ledger`
  8. `GET /api/assets`
  9. `POST /api/auth/refresh`
  10. `GET /api/leave`
- **File:** a new `server/scripts/bench/` directory
- **ECC skills:** `benchmark-optimization-loop`, `verification-loop`
- **Expected impact:** None directly
- **Difficulty:** Medium · **Risk:** Low · **Depends on:** 1.2
- **Metric:** the baseline table itself

### 1.4 Turn on `pg_stat_statements` and capture the top 20

- **Priority:** 4
- **Problem:** No slow-query list exists.
- **Solution:** `CREATE EXTENSION IF NOT EXISTS pg_stat_statements;` then
  `SELECT query, calls, mean_exec_time, total_exec_time FROM pg_stat_statements
  ORDER BY total_exec_time DESC LIMIT 20;` after a representative day.
- **File:** none — a query, recorded in this doc
- **ECC skills:** `postgres-patterns`
- **Expected impact:** None directly
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** total and mean exec time per statement

### 1.5 Record the frontend baseline

- **Priority:** 5
- **Problem:** No bundle sizes, no Web Vitals.
- **Solution:** Install `@next/bundle-analyzer` as a dev dependency and record
  first-load JS per route. Take a Lighthouse run on `/hr`, `/hr/attendance` and
  `/sales/meetings/minutes/[id]`. Record LCP, INP, TBT and CLS.
- **File:** `client/next.config.ts` (dev-only wrapper)
- **ECC skills:** `react-performance`
- **Expected impact:** None directly
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** first-load JS per route; LCP / INP / TBT / CLS
- **Note:** `CLAUDE.md` says there is no browser automation in this environment.
  A `chrome-devtools` MCP with a `lighthouse_audit` tool is now present in the
  session, so that line may be out of date — worth checking before doing this by
  hand.

---

## Phase 2 — Critical bottlenecks

Everything here is cheap, safe and large. Do it in this order.

### 2.1 Turn on response compression

- **Priority:** 1
- **Problem:** F1
- **Solution:** `compression()` in `app.ts`, threshold ~1 KB
- **File:** `server/src/app.ts`
- **ECC skills:** `backend-patterns`, `latency-critical-systems`
- **Expected impact:** 70–85% smaller responses on list endpoints
- **Difficulty:** Low · **Risk:** Low · **Depends on:** 1.3
- **Metric:** `size_download` per endpoint; p95 on a throttled connection

### 2.2 Give TanStack Query sane defaults

- **Priority:** 2
- **Problem:** F2
- **Solution:** `defaultOptions.queries` with `staleTime` 30–60 s and
  `refetchOnWindowFocus: false`; then per-query `staleTime` for reference data
- **File:** `client/lib/query/query-provider.tsx`, then individual components
- **ECC skills:** `react-patterns`, `react-performance`
- **Expected impact:** Most repeat requests disappear
- **Difficulty:** Low · **Risk:** Medium (stale reads) · **Depends on:** 1.5
- **Metric:** XHR count per navigation cycle

### 2.3 Stop the sidebar refetching the whole dashboard

- **Priority:** 3
- **Problem:** F4
- **Solution:** step 1 only for now — `staleTime` on `["dashboard"]`. The
  `/badges` endpoint is Phase 5.
- **File:** `client/components/dashboard/sidebar.tsx`
- **ECC skills:** `react-patterns`
- **Expected impact:** ~15 DB round trips removed per page navigation
- **Difficulty:** Low · **Risk:** Low · **Depends on:** 2.2
- **Metric:** `GET /api/dashboard` call count per session

### 2.4 Fix the duplicate approval-queue call

- **Priority:** 4
- **Problem:** F5
- **Solution:** pass `queue` into `awaitingApprovalCard`
- **File:** `server/src/modules/dashboard/dashboard.admin.ts`
- **ECC skills:** `backend-patterns`
- **Expected impact:** 2 fewer round trips on the hottest endpoint
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** query count per `GET /api/dashboard`

### 2.5 Move the payroll summary out of the transaction

- **Priority:** 5
- **Problem:** F14
- **Solution:** compute `getMonthlySummary` before `$transaction` and pass it in
- **File:** `server/src/modules/payroll/payroll.service.ts:488-512`
- **ECC skills:** `backend-patterns`, `production-audit`
- **Expected impact:** Removes a pool-deadlock class; shorter lock hold
- **Difficulty:** Medium · **Risk:** Medium (payroll correctness)
- **Depends on:** 1.2 · **Metric:** transaction duration; P2028 count under
  concurrent runs

---

## Phase 3 — Database query optimization

Every item here starts with `EXPLAIN ANALYZE`. None of these indexes goes in on
theory.

### 3.1 Profile the activity feed and index it

- **Priority:** 1
- **Problem:** F11
- **Solution:** `EXPLAIN (ANALYZE, BUFFERS)` per role; then a GIN index on
  `targetRoles` and a partial index on `companyWide`; `UNION ALL` only as a last
  resort
- **File:** `server/prisma/schema.prisma`, `modules/event/event.service.ts`
- **ECC skills:** `postgres-patterns`
- **Expected impact:** High on the one screen that scales with total activity
- **Difficulty:** Medium · **Risk:** Medium (permission boundary)
- **Depends on:** 1.4 · **Metric:** plan type and execution time per role

### 3.2 Replace JS aggregation with `aggregate` / `groupBy`

- **Priority:** 2
- **Problem:** F7 (three cases)
- **Solution:** `aggregate({_sum})` for pipeline value; `COUNT(DISTINCT)` or
  `groupBy` for accounts-worked-on; `groupBy` for the payroll series
- **File:** `modules/sales/dashboard.service.ts`,
  `modules/dashboard/dashboard.series.ts`
- **ECC skills:** `postgres-patterns`
- **Expected impact:** ~1,200 rows → 6 on the payroll chart alone
- **Difficulty:** Medium · **Risk:** Low (tests exist)
- **Depends on:** 1.2 · **Metric:** rows returned; endpoint wall time

### 3.3 The three index changes

- **Priority:** 3
- **Problem:** F12, F9, F10 — in that order, cheapest first
- **Solution:** replace `Attendance @@index([approval])` with
  `([approval, date])`; add `Event @@index([actorUserId, createdAt])`; add
  `AuditLog @@index([entity, changedBy, changedAt])`
- **File:** `server/prisma/schema.prisma`, plus a migration per the
  `migrate diff` → `migrate deploy` recipe in `CLAUDE.md`
- **ECC skills:** `postgres-patterns`, `database-migrations`
- **Expected impact:** Medium, growing with table size
- **Difficulty:** Low · **Risk:** Low, but two of the three add write cost
- **Depends on:** 3.1 (same `EXPLAIN` session) · **Metric:** `EXPLAIN ANALYZE`
  before and after; write latency on an audited transaction

### 3.4 Decide pagination, table by table

- **Priority:** 4
- **Problem:** F6
- **Solution:** classify the 191 unbounded `findMany` calls into *must be
  complete*, *paginate*, *aggregate*. Add cursor pagination only to the second
  group, following `event.service.ts`.
- **File:** many; start with the six named in F6
- **ECC skills:** `postgres-patterns`, `backend-patterns`
- **Expected impact:** Low now, High in two years
- **Difficulty:** High · **Risk:** Medium (API shape changes)
- **Depends on:** 1.4 · **Metric:** response size vs. table row count

---

## Phase 4 — Cache strategy

The short version: **do not add Redis**. The reasoning is in section 6.

### 4.1 Cache the `Shift` table in process

- **Priority:** 1
- **Problem:** F13
- **Solution:** module-level cache, 60 s TTL, cleared by the shift mutations
- **File:** a new `modules/attendance/attendance.shifts.cache.ts`
- **ECC skills:** `redis-patterns` (cache-aside shape), `backend-patterns`
- **Expected impact:** One round trip off 13 call paths, including every punch
- **Difficulty:** Low · **Risk:** Medium (stale shift = wrong attendance)
- **Depends on:** 1.2 · **Metric:** `SELECT ... FROM "Shift"` count per minute

### 4.2 Per-query `staleTime` for reference data

- **Priority:** 2
- **Problem:** F2, the second half
- **Solution:** 5–15 minute `staleTime` on shifts, leave types, departments,
  chart of accounts, expense categories, asset categories
- **File:** the components that query them
- **ECC skills:** `react-patterns`
- **Expected impact:** Those lists fetch once per session instead of per mount
- **Difficulty:** Low · **Risk:** Low · **Depends on:** 2.2
- **Metric:** XHR count per session for those endpoints

### 4.3 Write down where caching is deliberately NOT used

- **Priority:** 3
- **Problem:** Future readers will ask.
- **Solution:** a short section in this file recording that Redis was considered
  and rejected, that HTTP caching is not used because every response is per-user
  and mutable, and that the three `no-store` headers on the weekly report are
  deliberate.
- **File:** this document
- **ECC skills:** `redis-patterns`
- **Expected impact:** Prevents a future agent adding Redis "because caching"
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing

---

## Phase 5 — Backend and API optimization

### 5.1 A badges-only dashboard endpoint

- **Priority:** 1
- **Problem:** F4, step 2
- **Solution:** `GET /api/dashboard/badges`, derived from the same function that
  feeds the full payload
- **File:** `modules/dashboard/dashboard.routes.ts` and the five builders
- **ECC skills:** `backend-patterns`
- **Expected impact:** ~15 round trips → ~4 for the sidebar
- **Difficulty:** Medium · **Risk:** Low · **Depends on:** 2.3
- **Metric:** query count and p95 for the sidebar's request

### 5.2 Audit every transaction for global-client use

- **Priority:** 2
- **Problem:** F14, step 2
- **Solution:** grep the bodies of all 178 `$transaction` call sites for
  `prisma.` rather than `tx.`; fix each
- **File:** across `server/src/modules/`
- **ECC skills:** `backend-patterns`, `postgres-patterns`
- **Expected impact:** Removes the remaining pool-deadlock risk
- **Difficulty:** Medium · **Risk:** Medium · **Depends on:** 2.5
- **Metric:** connection-wait time; P2028 count

### 5.3 Trim the widest payloads

- **Priority:** 3
- **Problem:** 164 `include:` against 402 `select:` — most are already
  projected, but `payroll.service.ts` (12), `sales/opportunity.service.ts` (10)
  and `sales/meeting.service.ts` (9) pull whole related rows
- **Solution:** replace `include` with `select` where the caller uses a few
  fields
- **File:** the three files above
- **ECC skills:** `backend-patterns`, `postgres-patterns`
- **Expected impact:** Smaller payloads and less serialization
- **Difficulty:** Medium · **Risk:** Low (types catch mistakes)
- **Depends on:** 2.1 · **Metric:** response size per endpoint

---

## Phase 6 — Frontend optimization

### 6.1 Remove the auth waterfall

- **Priority:** 1
- **Problem:** F3
- **Solution:** server-side refresh in the dashboard layout, per F3 option 1;
  `preconnect` as an immediate stopgap
- **File:** `client/app/(dashboard)/layout.tsx`, `lib/auth/session-context.tsx`
- **ECC skills:** `react-performance`, `latency-critical-systems`
- **Expected impact:** One full round trip off every page load
- **Difficulty:** High · **Risk:** High (touches auth) · **Depends on:** 1.5
- **Metric:** time from navigation start to first data request

### 6.2 Defer the tiptap editor

- **Priority:** 2
- **Problem:** F15
- **Solution:** `next/dynamic` with `ssr: false` and a skeleton; check whether
  the read-only view needs the editor at all
- **File:** `components/sales/minutes-editor.tsx`
- **ECC skills:** `react-performance`
- **Expected impact:** 468 KB off the minutes route's first load
- **Difficulty:** Low · **Risk:** Low · **Depends on:** 1.5
- **Metric:** first-load JS for `/sales/meetings/minutes/[id]`

### 6.3 `content-visibility` on the big grids

- **Priority:** 3
- **Problem:** F16
- **Solution:** `content-visibility: auto` + `contain-intrinsic-size` on rows
- **File:** `components/attendance/org-sections.tsx` first
- **ECC skills:** `react-performance`
- **Expected impact:** Lower INP and scroll jank on the widest tables
- **Difficulty:** Low · **Risk:** Medium (find-in-page, sticky headers)
- **Depends on:** 1.5 · **Metric:** INP; scripting + rendering time on scroll

### 6.4 Remove `axios`

- **Priority:** 4
- **Problem:** F19
- **Solution:** delete the dependency; confirm the build
- **File:** `client/package.json`
- **ECC skills:** `production-audit`
- **Expected impact:** None at runtime; smaller dependency surface
- **Difficulty:** Low · **Risk:** Low · **Depends on:** nothing
- **Metric:** `npm ci` time; `node_modules` size

---

## Phase 7 — Advanced work

Only if Phase 1 says so.

### 7.1 Co-locate the app server and the database

- **Priority:** 1 — potentially the largest single win in this document
- **Problem:** F21
- **Solution:** move the Supabase project (or the Heroku app) so both sit in one
  region
- **File:** none — infrastructure
- **ECC skills:** `latency-critical-systems`, `production-audit`
- **Expected impact:** Plausibly 5–10× on p95 across every endpoint
- **Difficulty:** High · **Risk:** High (a real migration with downtime)
- **Depends on:** 1.1 — **do not start this without that number**
- **Metric:** p50/p95 of `SELECT 1` from the dyno; p95 of every endpoint

### 7.2 Move cron off the web dyno

- **Priority:** 2
- **Problem:** F22
- **Solution:** Heroku Scheduler or a worker dyno, so jobs and requests do not
  share five connections
- **File:** `Procfile`, `server/src/jobs/index.ts`
- **ECC skills:** `production-audit`
- **Expected impact:** Predictable p99 during job windows
- **Difficulty:** Medium · **Risk:** Medium · **Depends on:** 1.3
- **Metric:** p99 during 00:01, 00:05, 09:00, 09:30 and 16:00

### 7.3 Batch the daily email, only if the team grows

- **Priority:** 3
- **Problem:** F17
- **Solution:** chunked `Promise.all`, five at a time
- **File:** `server/src/jobs/sales-daily-email.job.ts`
- **ECC skills:** `data-throughput-accelerator`
- **Expected impact:** Job duration falls roughly 5×
- **Difficulty:** Low · **Risk:** Medium (SMTP rate limits)
- **Depends on:** headcount growth · **Metric:** job duration from `guard()`

---

## Phase 8 — Verification

Follow `benchmark-optimization-loop`: nothing is promoted until it is measured,
correct and reversible.

### 8.1 The promotion gate

A change ships only when all five hold:

1. `npm test` passes in `server` (currently ~3,190 tests across 191 files) and
   `npx tsc --noEmit` passes in both projects.
2. The metric named in its roadmap row improved, measured the same way as the
   baseline.
3. The improvement repeats across three runs, or there is an explanation for why
   it varies.
4. Rollback is one revert.
5. The before and after numbers are written into the variant table below.

### 8.2 The variant table

Keep this in the repo and append to it. Never compare against the previous run —
always against the accepted baseline.

```
Variant        | Hypothesis                | Command                    | p95 | Correct? | Notes
baseline       | current                   | npm run bench -- dashboard | ?   | yes      | fill in Phase 1
compression    | smaller payload           | npm run bench -- dashboard | ?   | ?        |
staleTime-60   | fewer refetches           | npm run bench -- dashboard | ?   | ?        |
no-dup-queue   | 2 fewer round trips       | npm run bench -- dashboard | ?   | ?        |
```

### 8.3 Per-phase verification

| Phase | Proof it worked |
|---|---|
| 1 | The baseline table is filled in and the Heroku → Supabase number is known |
| 2 | p95 on the ten endpoints; XHR count per navigation cycle |
| 3 | `EXPLAIN ANALYZE` before/after per query; rows returned |
| 4 | `SELECT ... FROM "Shift"` per minute near zero; no stale-shift defect |
| 5 | Query count per request; connection-wait time |
| 6 | First-load JS per route; LCP / INP; time to first data request |
| 7 | p50/p95 of `SELECT 1` from the dyno; p99 during job windows |

### 8.4 Stop conditions

Stop optimizing an item when any of these is true:

- The improvement is within run-to-run noise.
- A correctness test fails and the fix would complicate the code.
- The change would make the system harder to reason about than the milliseconds
  are worth.

---

## 5. Top 5 optimizations to do first

Chosen by expected measured impact, not by ease.

1. **Measure the Heroku → Supabase round trip (F21 / 1.1).** Every other number
   in this plan is conditional on it. One page makes up to 15 round trips; if
   each is 100 ms, nothing else matters until that is fixed, and if each is
   5 ms, half this document drops in priority. It is also the cheapest task
   here.
2. **Turn on response compression (F1 / 2.1).** One line of middleware. 70–85%
   off the largest payloads in the system. Nothing else in this document has
   that ratio of benefit to effort or risk.
3. **Give TanStack Query defaults (F2 / 2.2).** 162 queries currently refetch on
   every mount and every window focus, for data that changes weekly. This is the
   largest reduction in total request volume available.
4. **Stop the sidebar refetching the full dashboard (F4 / 2.3 → 5.1).** The
   sidebar pays ~15 database round trips to render eight integers, on every page
   in the app.
5. **Move the payroll summary out of its transaction (F14 / 2.5).** The only
   finding here that is an availability bug rather than a slowness one: a pool
   of five, a transaction holding one connection and reaching for a second, and
   a 10-second timeout behind it.

---

## 6. Things we should NOT optimize yet

**Do not add Redis.** There is one web dyno. A Redis hop to avoid a Postgres hop
is only a win if Redis is closer than Postgres, and nobody has measured either
(F21). The one genuine caching candidate — the `Shift` table — is a handful of
rows that belong in process memory, not across a network. Revisit only if the
app scales past one dyno, at which point in-process caches stop being coherent
and Redis earns its place.

**Do not add a CDN in front of the API.** Every response is per-user and
mutable. There is nothing to cache at the edge.

**Do not memoize React components.** No profiling has been done, so there is no
evidence of a re-render problem. `react-performance` is explicit that `useMemo`
and `useCallback` are overhead until a profile says otherwise. Phase 1.5 comes
first.

**Do not paginate everything (F6).** 191 unbounded `findMany` calls sounds
alarming and mostly is not. Payroll genuinely needs every claim. Paginating
wholesale would change API shapes across the client for little present benefit
and real risk of dropping rows that matter.

**Do not add indexes on theory.** Three index changes are proposed (F9, F10,
F12) and each is gated on `EXPLAIN ANALYZE`. Two of them add write cost to
tables that are written on nearly every action. An index that does not turn up
in a query plan is pure overhead.

**Do not rewrite the activity feed's permission filter in raw SQL (F11)** unless
the indexes fail. It is a permission boundary and the file says so in as many
words.

**Do not change the connection pool size (F22).** The number was reasoned about
against Supabase's limits and a deploy's overlapping dynos. Changing it without
understanding those constraints will cause `EMAXCONNSESSION` rather than fix
anything.

**Do not parallelize the daily email (F17).** At current headcount it takes
seconds, in a cron job at 00:01, and the serial loop makes failure handling
trivial.

**Do not split `client/lib/api/types.ts`.** It is 2,830 lines, which looks like
a problem, but `CLAUDE.md` names it as the single hand-mirrored copy of the
server's types. Splitting it is a correctness decision, not a performance one.

---

## 7. Recommended performance metrics

Start recording these so future work is measurable.

### Backend, per request

| Metric | Where from | Why |
|---|---|---|
| p50 / p95 / p99 response time, per route | timing middleware (1.2) | the headline number |
| Database queries per request | Prisma `log: ["query"]` listener | catches N+1 and duplicates early |
| Database time per request | same listener | separates DB cost from app cost |
| Response size, per route | timing middleware | proves compression worked |
| Connection-pool wait time | pg pool events | early warning for F14 / F22 |
| 5xx rate, per route | timing middleware | guards against "fast but broken" |

### Database

| Metric | Where from |
|---|---|
| Top 20 statements by total exec time | `pg_stat_statements` |
| Mean exec time per statement | `pg_stat_statements` |
| Sequential scans on large tables | `pg_stat_user_tables` |
| Unused indexes | `pg_stat_user_indexes` where `idx_scan = 0` |
| Dead tuples / last vacuum | `pg_stat_user_tables` |
| Round-trip time from the dyno | a timed `SELECT 1` loop |

### Frontend

| Metric | Where from |
|---|---|
| First-load JS per route | `@next/bundle-analyzer` |
| LCP, INP, CLS, TBT | Lighthouse, or `web-vitals` reporting to the API |
| XHR count per navigation cycle | DevTools, or a fetch wrapper counter |
| Duplicate in-flight requests | TanStack Query devtools |

### Background jobs

| Metric | Where from |
|---|---|
| Duration per job | the `guard()` wrapper in `jobs/index.ts` |
| Rows processed per job | already logged as a count |
| Failure count | `guard()` already catches; add a counter |

### The two that matter most

If only two can be recorded, make them:

1. **Database round trips per request.** Almost every finding in this document
   is ultimately about this number.
2. **p95 per route.** It is what a user actually experiences on a bad day, and
   an average hides exactly the cases worth fixing.

---

## 8. Open questions

Things I could not settle without running against production or staging.

1. What region is the Heroku app in, and what region is the **production**
   Supabase project in? (F21 — the most important open question here.)
2. Does the production connection string use the session pooler (5432) or the
   transaction pooler (6543)? (F22)
3. What are the real row counts for `Event`, `AuditLog`, `Attendance` and
   `SalesCommunication`? Several findings are "fine now, not later", and these
   numbers say how much later.
4. Is browser automation actually available? `CLAUDE.md` says no; a
   `chrome-devtools` MCP with a Lighthouse tool appears in the session. That
   affects how Phase 1.5 is done.
5. What is the real concurrent-user count? Several pool and transaction findings
   only bite under concurrency.
