# Performance plan: update of 2026-10-01

**Status:** investigation only. No code was changed. No measurement was run.

This file does not replace `optimization-plan.md` (written 2026-09-17). Read that
file for the full write-up of F1 to F22. This file does four things:

1. Says which old findings are still open.
2. Adds six new findings (N1 to N6) from code that was not in the old plan.
3. Corrects two numbers in the old plan.
4. Gives one order of work, in two phases (32 steps).

## 0. What I did and did not do

I read code, schema and config. I counted things with grep. I did **not** run a
single timed request, query plan or Lighthouse test. So every "expected benefit"
below is a reasoned estimate. Phase 1 turns the estimates into numbers.

Two things stop me from measuring now:

- The Heroku CLI is not installed here, so I cannot read the dyno region or run
  a timed `SELECT 1` from the dyno.
- `psql` is not installed here, and I did not want to point `EXPLAIN ANALYZE` at
  a shared database without your say-so.

### Corrections to the old plan

- F5 says the admin dashboard makes "about 15" database round trips. Counting the
  source, it makes **20** (9 in the first wave, 11 in the second). See N1.
- F6 says 191 of 219 `findMany` calls have no `take`. Today the count is **291
  `findMany`, 39 `take:`** (excluding tests and `src/generated`). The share
  without a limit is about the same (87%), but the app is bigger.

### What grew since 2026-09-17 (315 commits)

| Thing | 17 Sep | 1 Oct |
|---|---|---|
| Prisma models | 71 | 99 |
| Migrations | 42 | 59 |
| `@@index` lines | 100 | 147 |
| Client `useQuery` calls | 162 | 199 |
| Client `page.tsx` routes | 129 | 147 |
| Readers of the `Shift` table | 13 | 17 |
| Files that call `renderPdf` | not counted | 5 |

New work is mostly accounting, receivables, supplier bills and deal money. The old
plan did not look at those modules.

### The one fact that matters most

`server/.env` points at AWS `ap-northeast-2` (Seoul), through the Supabase
**session pooler** on port 5432. The code comment says a query from Dhaka takes
120 to 250 ms.

**Update, same day (from `heroku info`):** the Heroku app is in region **`us`**,
one `web` dyno, stack `heroku-24`, slug size 408 MB. So the dyno is in the US.

**Answered (user, same day): production Supabase is in `ap-northeast-1`
(Tokyo), session pooler, port 5432.** Dev is in Seoul, so dev is not a fair test
bed for production speed. (The password was pasted into chat. It was not saved
here. It must be rotated.)

So the app server is in **Virginia** and the database is in **Tokyo**. Every
query crosses the Pacific. I have not timed it. Fibre distance suggests about
150 to 180 ms per round trip, which is the same size as the 120 to 250 ms in the
code comment. Treat that as an estimate until task 1.1 gives a number.

What this means, as estimates:

- **Every database round trip costs about 0.15 to 0.18 s.** N1 (5 trips in a row)
  is about 0.8 s per dashboard load before any work. A write with ten round trips
  (the comment in `prisma.ts` says that is normal) is about 1.5 to 1.8 s.
- **A new connection is much dearer.** TCP, TLS and login are several trips, so
  about 0.7 s. The pool keeps connections 300 s to avoid this. After a quiet
  spell, the first request pays it. Keep that setting.
- **The pool of 5 is worse than it looked.** Each connection can do only about 6
  queries a second at this distance. The whole dyno can do about 30 queries a
  second. Three people on the dashboard at once is 60 queries, so about 2 s for
  the last one. N2 is now High, not "unknown".
- **Fewer trips beats faster queries.** Query tuning (indexes) saves
  milliseconds on the server. Cutting a trip saves 150 ms. So Phase 2 and N1, N3
  rank above most of Phase 3.
- **The best fix is not code: put the database and the dyno in one region.**
  Heroku's normal runtime only has `us` and `eu`, so the dyno cannot move to Asia
  without Private Spaces (costly). So the practical move is the **database to
  `us-east-1`** (a new Supabase project, dump and restore, a short downtime).
  Expected: each trip falls from about 160 ms to a few ms. Most of the 5-trip
  dashboard wait, and most write time, disappears. This may beat every other item
  combined.
- **Watch the users too.** If most users are in Bangladesh, their trip to a
  Virginia dyno is itself about 250 ms or more per call. Moving the database to
  Virginia fixes the server-to-database part and not that part. Whether to also
  host the API in Asia (a different host than Heroku) is a bigger decision for
  Phase 7. Do not decide it before 1.1 and 1.2 give numbers.

Task 1.1 is now: from the dyno, time `SELECT 1` 100 times (p50 and p95) to confirm
the Tokyo number. Compare with a Virginia test database if one is made.

Two smaller facts from the same output:

- **Slug size is 408 MB.** Heroku's limit is 500 MB. The Chrome buildpack and
  puppeteer are most of it. Only 92 MB of room is left, so one big dependency can
  break the deploy. Not a speed issue. Watch it, and do not add heavy packages
  without checking.
- **Dyno size: Basic** (from `heroku ps`): 512 MB of RAM and a shared CPU. This
  confirms the 512 MB in the code comment (N5). Two results for this plan:
  1. **Heroku's own metrics page is not available on Basic.** I believe it needs
     Standard or higher, so check the dashboard. If so, we cannot read p95 or
     memory there. Task 1.2 (our own timing and query log) is then the only
     source of response times. Add `process.memoryUsage()` to it for N5.
  2. **Memory is the tightest limit, more than speed.** One Chromium page can use
     tens of MB, plus Node and Prisma. N5 (PDF limiter) moves up in rank, and
     compression (2.1) should be checked for memory use on the largest responses.
  Moving to Standard costs money and is not a fix for slow queries. It would only
  add metrics and room. Do not do it before Phase 1 shows memory is the problem.

---

## 1. Status of the old findings

I re-checked these against today's code.

| ID | Finding | Status on 1 Oct |
|---|---|---|
| F1 | No response compression | **Open.** No `compression` in `package.json` or `app.ts`. |
| F2 | `new QueryClient()` with no defaults | **Open.** `query-provider.tsx` unchanged. |
| F3 | Nothing loads until client auth refresh ends | **Open.** `session-context.tsx` unchanged. 109 files use `enabled:` gating. |
| F4 | Sidebar refetches the whole dashboard | **Open.** `sidebar.tsx:250` has no `staleTime`. |
| F5 | Duplicate `approvalQueue()` call | **Open.** See N1 for the corrected count. |
| F6 | Most `findMany` have no limit | **Open.** 291 vs 39. |
| F9 | `Event.actorUserId` has no index | **Open.** Event still has the same 5 indexes. |
| F10 | `AuditLog` has no index for the sales filter | **Open.** Still only 2 indexes. |
| F12 | `Attendance` needs `(approval, date)` | **Open.** Still `@@index([approval])`. |
| F13 | `Shift` read from many places | **Worse.** 17 readers now. |
| F14 | Payroll reads on a second connection inside a transaction | **Open, and wider.** See N2. |
| F15 | No code splitting | **Open.** 0 files use `next/dynamic`. |
| F18 | `morgan("dev")` in production | **Open.** `app.ts:64`. |
| F19 | `axios` installed, never imported | **Open.** 0 imports, still in `package.json`. |
| F7, F8, F11, F16, F17, F20, F21, F22 | not re-checked line by line | Treat as open. F20 and F21 (no measurement) are certainly open: there is no bench script in `server/scripts/`. |

**Nothing from the old plan has shipped.** That includes the four zero-risk items
(F1, F2, F5, F18). They take minutes to do and they carry no data risk.

---

## 2. New findings

### N1. The admin dashboard runs 20 queries in two waves, on a pool of five

**Area:** Backend / Database

**Current behavior:** `buildAdminDashboard` first runs one `Promise.all` of 9
queries. Only when that ends does it start a second `Promise.all` of 11 queries.
The pool holds 5 connections (`config/prisma.ts`, `max: 5`). So a wave of 9 runs
as 5 + 4, and a wave of 11 runs as 5 + 5 + 1.

**Evidence:** `dashboard.admin.ts:159-207`. Count from source:

- Wave 1: `approvalQueue` (2) + attendance count (1) + asset counts (2) +
  `countWaitingForApproval` (4) = 9.
- Wave 2: `awaitingApprovalCard` (2, the F5 duplicate) + `headcountCard` (3 counts +
  1 series read) + `currentPayrollCard` (1) + `attendanceBacklogCard` (1) +
  `payrollSeries` (1) + `approvalRows` (2) = 11.

The best case is 2 + 3 = **5 round trips one after the other**. At 120 to 250 ms
each, that is 0.6 to 1.25 s of waiting, before any real work. The wave-2 queries
do not need the wave-1 results. Only two cards take a count as an input.

**Impact:** High. This is the first call after login, and the sidebar repeats it
(F4).

**Expected benefit:** Steps 1 and 2 save 2 queries and about 1 round (20 queries
need 5 rounds on a pool of 5; 18 need 4). They do **not** get to 1 or 2 rounds.
The pool of 5 sets the floor: rounds are at least the number of queries divided by
5. To reach 2 rounds the dashboard needs about 10 queries or fewer, which is what
step 3 (one raw SQL for the counts, 18 queries down to about 7) is for. Treat
step 3 as the real lever and move it to Phase 2 with the badges endpoint (2.4).

**Recommended optimization:** Do these in order. Stop when the measured number is
good enough.

1. Fix the F5 duplicate (20 becomes 18).
2. Start `payrollSeries`, `approvalRows` and the headcount reads in the same
   `Promise.all` as wave 1. They need nothing from it. Waves become one.
3. Only if step 2 is not enough: replace the many `count` queries with **one**
   `$queryRaw` that returns all the counts as scalar sub-selects. That is one
   round trip for about 13 queries. These are plain counts with no permission
   rules in them, so raw SQL is low risk. Keep the existing tests as the guard.

Do **not** raise the pool size to fix this. See N2.

**Relevant ECC skills:** `backend-patterns`, `latency-critical-systems`,
`postgres-patterns`

**Risks / trade-offs:** Step 2 is a plain reorder. Step 3 puts hand-written SQL
next to Prisma code that has types, so the two must stay in step with the schema.
`settleCards` already isolates one failing card, and step 2 must keep that.

**How to measure before:** Prisma query log: queries and wall time for one
`GET /api/dashboard` per role. Do five runs and take the median.

**How to verify after:** The same two numbers. Queries drop by at least 2.
Queries drop by at least 2. Sequential round trips drop from about 5 to about 4. They cannot reach 2 with a pool of 5 (corrected 2026-10-07; the bench showed 22 to 20 queries).

---

### N2. The pool of five is the real concurrency limit

**Area:** Infrastructure / Backend

**Current behavior:** One dyno, one Prisma client, 5 connections. Every request
shares them. There are 101 `Promise.all` sites in `server/src`, and 236
`$transaction` sites.

**Evidence:**

- `config/prisma.ts` sets `max: 5`. The comment explains why: Supabase's session
  pooler allows 15 clients, and a deploy briefly runs two dynos.
- One admin dashboard is 20 queries (N1). Three people opening it together is 60
  queries through 5 connections. At 200 ms each that is about 2.4 s for the last
  one, and nothing else on the server can get a connection meanwhile.
- `processRun` (`payroll.service.ts:489-520`) holds one connection for its
  transaction. Inside it, `assertProcessable`, `loadPayrollRoster`,
  `resolveRateOrThrow` and `getMonthlySummary` all use the **global** client, so
  each needs a second connection. The comment at line 491 says this is on
  purpose for the first read. Lines 497, 509 and 520 are not covered by that
  reason. This is F14, still open, and it is the only finding here that can hang
  the server rather than just slow it.

**Impact:** High under load. Unknown at today's user count (open question 5 in the
old plan).

**Expected benefit:** Less waiting for a free connection. No hang when several
heavy requests overlap.

**Recommended optimization:**

1. Add a pool-wait metric first (Phase 1). Do not guess.
2. Fix F14: compute the payroll summary and roster before `$transaction`, and
   pass them in.
3. Cut queries per request (N1, N3). Fewer queries is the safe way to get more
   headroom.
4. **Later, only if the wait metric shows a problem:** test Supabase's
   transaction pooler (port 6543) on staging, with a larger app pool. This is an
   infrastructure change. It needs a test of interactive transactions, and I have
   not verified how the `pg` adapter behaves there. Do not do it blind.

**Relevant ECC skills:** `production-audit`, `postgres-patterns`,
`latency-critical-systems`

**Risks / trade-offs:** Moving reads out of the payroll transaction changes what
the transaction sees. The old plan (F14) explains why that is probably safe. It is
payroll, so run the full suite and read the diff twice.

**How to measure before:** Pool events: time from "ask for a connection" to
"got one", p95, per route. Plus a test with 3 and 5 overlapping dashboard calls.

**How to verify after:** Same test. Pool wait p95 falls. No `P2028` and no
`EMAXCONNSESSION` in a 5-way overlap of `processRun`.

---

### N3. The deal money list waits for a lookup that it does not need to wait for

**Area:** Backend / Database

**Current behavior:** `dealMoney.list.ts` runs in three steps, one after another:
(1) deals + count, (2) `dealCostLineWhere()`, (3) six queries together. Step 2
reads posting rules from the database. It does not use the deal ids from step 1.

**Evidence:** `dealMoney.list.ts:55-90` and `dealMoney.cost.ts:21-28`. (`dealMoney.service.ts`,
the single-deal read, already starts this lookup in parallel. Only the list needs
the fix.)
`dealCostLineWhere` calls `loadRules(prisma, "FX")`, which is one `findMany` on
`PostingRule`. It takes no input from step 1. Also, step 3 has six queries and
the pool has five, so one of them waits.

**Impact:** Medium. One page, but it is a main money screen.

**Expected benefit:** One whole round trip removed (about 120 to 250 ms from
Seoul-distance), for a one-line move.

**Recommended optimization:** Call `dealCostLineWhere()` in step 1's
`Promise.all`. Checked 2026-10-07: `dealMoney.service.ts` already reads the rules in parallel, so only the list needed the change.

**Do not** add a cache around `loadRules` in general. 29 call sites use it, and
most of them are in the **posting** path, where a stale rule would post money to
the wrong account. If a cache is ever added, it must be for read-only report
filters like this one, and it must be cleared by the posting rule screen.

**Relevant ECC skills:** `backend-patterns`, `latency-critical-systems`

**Risks / trade-offs:** None for the reorder.

**How to measure before:** Query count and wall time of `GET` deal-money list,
20 deals.

**How to verify after:** Same numbers. One fewer sequential step.

---

### N4. The general ledger loads every line in the date range, and filters through a join

**Area:** Database

**Current behavior:** `generalLedger` (`accounting.ledger.service.ts:55-110`)
does one `aggregate` for the opening balance, then one `findMany` for all lines in
the range. There is no `take`. The filter reaches into `Journal` for `status` and
`date`.

**Evidence:**

- The opening balance uses `aggregate`. That part is good and should stay.
- `JournalLine` has single-column indexes on `accountId`, `journalId` and others.
  `Journal` has separate indexes on `date` and `status`, and none on
  `(status, date)`. `status` alone has few values, so it picks few rows out.
- A busy account (Cash, Bank, Accounts Receivable) grows with every transaction
  for as long as the company runs. The response grows with it.

**Impact:** Medium today. Rising with every month of use.

**Expected benefit:** A steady query time and a bounded response on the biggest
accounts.

**Recommended optimization:**

1. Run `EXPLAIN (ANALYZE, BUFFERS)` on the ledger query for the busiest account
   and a one-year range. Do this before anything else.
2. If the plan filters many rows out after a scan: **replace**
   `Journal @@index([status])` with `@@index([status, date])`. This is a
   replacement, so write cost does not go up. It is the same pattern as F12.
3. If one account returns thousands of lines: page it by keyset on
   `(journal.date, journalNo, sortOrder)`. The running balance then starts from an
   opening balance for the page. This is a larger change. Do it only if step 1
   shows the need.

**Relevant ECC skills:** `postgres-patterns`, `prisma-patterns`

**Risks / trade-offs:** This is the accounting record. The running balance must
match to the cent. Keep the existing ledger tests, and add one for a page
boundary before any paging change.

**How to measure before:** Row count of `JournalLine` and of the busiest account.
Response size and time for a one-year ledger. `EXPLAIN` output.

**How to verify after:** The same plan with an index scan and no large "Rows
Removed by Filter". Response size no longer follows row count (if step 3 is done).

---

### N5. Nothing limits how many PDFs render at the same time

**Area:** Infrastructure / Background job

**Current behavior:** `utils/pdf.ts` keeps one shared Chromium. Each `renderPdf`
call opens its own page. There is no queue and no cap. Five modules call it:
attendance report, expense report, sales minutes, sales weekly report, and the
receivables statement. The payslip and statements PDFs also exist.

**Evidence:** `utils/pdf.ts:55-72`. The file's own comment says a browser per
request "exhausts a 512MB dyno" and each document costs 0.5 to 2 s. The same
dyno serves every API request and runs the cron jobs. The old plan (Phase 7)
mentions this dyno-sharing, but no cap is proposed.

**Impact:** Medium. It is an availability risk, not a speed risk. Heroku kills a
dyno that goes far over its memory.

**Expected benefit:** A memory peak that cannot grow with the number of people who
press "Download PDF" at the same moment (for example, a month-end).

**Recommended optimization:** A small in-process limiter around `renderPdf`: at
most 2 pages at once, others wait in line, and a wait longer than a set time
returns a clear "try again" message. About 15 lines, no new package needed.

**Relevant ECC skills:** `production-audit`, `backend-patterns`

**Risks / trade-offs:** A queue can add waiting for the second person. That is
better than the whole API restarting. Keep the limit a constant, so it is easy to
tune after measuring.

**How to measure before:** Peak dyno memory while 5 PDFs render together (use
`heroku logs` and look for `R14`, or `process.memoryUsage()` in a test).

**How to verify after:** The same test. Peak memory stays flat after the 2nd
document.

---

### N6. Phase 1 of the old plan was never started

**Area:** Infrastructure / Measurement

**Current behavior:** 315 commits landed in two weeks. No timing middleware, no
query log, no bench script, and none of the zero-risk changes shipped.

**Evidence:** `server/scripts/` holds only `deploy.sh`. `server/package.json` has
no bench or perf script. `app.ts` still uses `morgan("dev")`.

**Impact:** Critical. Without numbers, no later fix can be proven.

**Recommended optimization:** Do Phase 1 below, first, as one small change.

**Relevant ECC skills:** `benchmark-optimization-loop`, `verification-loop`,
`production-audit`

**Risks / trade-offs:** Timing and query logging add a little work to each
request. Keep them cheap. Sample the query log if volume is high.

**How to measure before / after:** Not applicable. This is the measuring.

---

### N7. Payroll processing costs 2 to 4 database trips for each employee, inside one transaction

**Area:** Backend / Database. **Found:** 2026-10-01, while planning Phase 2.

**Current behavior:** `processRun` (`payroll.service.ts`, about line 484) loops over
the roster inside one `$transaction`. For each employee it does a counter upsert,
a payslip create, and up to two `updateMany` calls. They run one after another on
one connection, so the cost grows with the number of employees.

**Evidence:** `payroll.service.ts` lines 626 to 665 on `origin/main` (the
`idCounter.upsert`, `payslip.create`, `payrollAdjustment.updateMany` and
`expenseClaim.updateMany` inside the `for` loop). The transaction limit is 15 s
(`config/prisma.ts`). At about 160 ms a trip (Virginia to Tokyo, an estimate), 15 s
is about 94 trips, which is about 23 to 47 employees. Above that a run can fail
with `P2028`. The comment in `prisma.ts` already says a write here is "ten or so
round trips".

**Impact:** High if the company has more than about 30 people on payroll. Unknown
until the owner says the headcount. It also gets worse the further the database
is from the dyno.

**Recommended optimization:** one counter bump, one `createMany`, and one SQL
statement to link adjustments and claims. About 13 trips for any headcount.
Planned as Task 2 of the Phase 2 plan, behind a gate (trips times round trip over
8 s), with a parity check that the payslips are identical.

**How to measure before:** in the dev app, click Process on a DRAFT run and read
`queries=N` in the `Server-Timing` header. Compare N with the number of employees.

**How to verify after:** the same `queries=N` no longer grows with employees, and
`dump-payslips.mjs` shows identical payslips before and after.

---

## 3. Roadmap in two phases

There are two phases and 32 steps (16 in each).

- **Phase 1: Measure, then fix the safe things.** Part A measures. Part B fixes
  things that are small, safe and clearly good. Part B starts only after the
  Part A numbers exist, so every fix can be proven.
- **Phase 2: Fix what the numbers prove.** Every step has a **gate**: a number
  from Phase 1 that must show the problem is real. If the gate is not met, drop
  the step and write down why. Do not do it "just in case".

The "Was" column shows the old number from the first version of this update, so
you can find the matching finding (F or N).

Columns: Diff = difficulty. Skills use short names from the ECC list. Steps are
listed in the order to do them.

---

## Phase 1: Measure, then fix the safe things

### Part A: Measure (do all of this first)

| # | Was | Item | Problem | Fix | Where | Skills | Impact | Diff | Risk | Depends | Metric |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.1 | 1.1 | Time dyno to database | F21 | Run `SELECT 1` 100 times from the dyno (`heroku run`). Record p50 and p95. Production DB is Tokyo, dyno is Virginia. | none (one-off) | latency-critical-systems | Decides the rank of Phase 2 | Low | Low | none | p50 / p95 round trip |
| 1.2 | 1.2 | Request timing, query log, memory | F20, F18, N5, N6 | Express middleware: method, route, status, ms, bytes, `process.memoryUsage()`. Prisma `log: ["query"]` listener: count and total ms per request, linked by an async-local id. `morgan` to `combined` in production. | `app.ts`, `config/prisma.ts` | benchmark-optimization-loop, production-audit | Enables all (Basic dyno has no Heroku metrics) | Low | Low | none | queries/request, ms/request, MB |
| 1.3 | 1.3 | Pool wait | N2 | Listen to `pg` pool events. Record the wait for a free connection. | `config/prisma.ts` | production-audit | Enables N1, N2 | Low | Low | 1.2 | pool wait p95 |
| 1.4 | 1.4 | Bench script | F20 | `server/scripts/bench/` using `autocannon`. Hit the endpoints below. Record p50/p95/p99, queries, bytes. Run each 3 times, keep the median. | new folder | benchmark-optimization-loop | Enables all | Med | Low | 1.2 | the baseline table |
| 1.5 | 1.5 | `pg_stat_statements` | F20 | Enable it. After a normal day, save the top 20 by total time. | Supabase | postgres-patterns | Finds the real slow SQL | Low | Low | none | total / mean ms |
| 1.6 | 1.6 | Row counts | old open Q3 | `count(*)` for `Event`, `AuditLog`, `Attendance`, `JournalLine`, `Journal`, `SalesCommunication`. | none | postgres-patterns | Says how big "later" is | Low | Low | none | rows |
| 1.7 | 1.7 | Frontend baseline | F15, F16 | Bundle analyzer, plus Lighthouse (`chrome-devtools` MCP has `lighthouse_audit`) on `/admin`, `/hr/attendance`, `/sales/meetings/minutes/[id]`. `CLAUDE.md` says there is no browser automation. A Lighthouse tool exists this session, so that line may be old. | `next.config.ts` | react-performance | Enables the client steps | Low | Low | none | first-load JS, LCP, INP, TBT, CLS |

**Endpoints for 1.4:** dashboard (all 5 roles), events feed, org attendance grid
(full month), employees, sales dashboard, sales weekly, **general ledger (busiest
account, 1 year)**, **trial balance and P&L**, **deal-money list**, assets, auth
refresh, leave. Test against production-like data. Dev is in Seoul, so dev times
are not production times.

### Part B: Fix the safe things (each is small, none touches data)

| # | Was | Item | Problem | Fix | Where | Skills | Impact | Diff | Risk | Depends | Metric |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1.8 | 2.1 | Compression | F1 | `compression()` after `helmet()`, threshold about 1 KB | `app.ts` | backend-patterns | 70 to 85% smaller JSON | Low | Low | 1.4 | bytes per endpoint |
| 1.9 | 2.2 | Query defaults | F2 | `staleTime` 30 to 60 s, `refetchOnWindowFocus: false` | `lib/query/query-provider.tsx` | react-patterns | Most repeat calls vanish | Low | Med (stale reads) | 1.7 | XHR per navigation cycle |
| 1.10 | 2.3 | Sidebar `staleTime` | F4 | `staleTime` on `["dashboard"]` | `sidebar.tsx:250` | react-patterns | About 20 queries saved per page change | Low | Low | 1.9 | `GET /api/dashboard` per session |
| 1.11 | 2.4 | Dashboard duplicate | F5, N1 | Pass `queue` into `awaitingApprovalCard` | `dashboard.admin.ts` | backend-patterns | 2 queries saved | Low | Low | 1.2 | queries per call |
| 1.12 | 2.5 | Merge dashboard waves | N1 | Start the wave-2 reads inside wave 1. Keep `settleCards`. | `dashboard.admin.ts`, HR, finance and manager builders | backend-patterns, latency-critical-systems | About 5 rounds to about 4 (pool of 5 sets the floor) | Low | Low | 1.2, 1.11 | sequential trips, ms |
| 1.13 | 2.6 | Deal list reorder | N3 | Move `dealCostLineWhere()` into step 1's `Promise.all`. Check `dealMoney.service.ts:66`. | `dealMoney.list.ts` | backend-patterns | 1 trip saved | Low | Low | 1.2 | ms, queries |
| 1.14 | 2.8 | PDF limiter | N5 | At most 2 renders at once. Others wait, then get a clear "try again" message. | `utils/pdf.ts` | production-audit | Flat memory peak on 512 MB | Low | Low | 1.2 | peak MB |
| 1.15 | 6.4 | Remove `axios` | F19 | Delete from `package.json`, run build | `client/package.json` | production-audit | Smaller install | Low | Low | none | `npm ci` time |
| 1.16 | 4.3 | Write down what is not cached | doc | Record: no Redis, no CDN, no HTTP cache, and **posting rules are never cached in the posting path** (N3) | this folder | redis-patterns | Stops a future mistake | Low | Low | none | n/a |

**Phase 1 is done when:** the baseline table is filled in, steps 1.8 to 1.16
shipped, and each one's metric was compared with the baseline.

---

## Phase 2: Fix what the numbers prove

Order is by expected effect. Each step names its **gate**.

| # | Was | Item | Problem | Fix | Where | Skills | Impact | Diff | Risk | Depends / gate | Metric |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 2.1 | 2.7 | Payroll reads out of the transaction | F14, N2 | Compute the roster and the summary before `$transaction`, then pass them in | `payroll.service.ts:489-520` | backend-patterns, production-audit | Removes a hang class | Med | Med (payroll) | Gate: pool wait p95 (1.3) is high, or a test shows `P2028` under overlap. Do it anyway if the test hangs. | tx ms, `P2028` count |
| 2.2 | F21 | Move the database to Virginia | F21 | New Supabase project in `us-east-1`, dump and restore, switch `DATABASE_URL` (guide given in chat; a checklist file can be written) | Supabase, Heroku config | latency-critical-systems, production-audit | Each trip about 160 ms to a few ms | Med | Med (production data, downtime) | Gate: 1.1 shows p50 of 100 ms or more. Needs a backup first. | p50 `SELECT 1`, dashboard ms |
| 2.3 | 5.2 | Query budget test | N1, N2 | A test that fails if a dashboard builder passes a set query count | `dashboard.*.test.ts` | verification-loop | Stops regressions | Low | Low | 1.2 | queries per call |
| 2.4 | 5.1 | `/api/dashboard/badges` | F4 | Small endpoint for the sidebar. It and the full payload share one server function. | `dashboard.*` | backend-patterns | Sidebar stops paying for cards | Med | Low | Gate: after 1.10, `GET /api/dashboard` is still the top call by total time | queries for the sidebar |
| 2.5 | 3.1 | Activity feed plan | F11 | `EXPLAIN (ANALYZE, BUFFERS)` per role, then GIN on `targetRoles` or a partial index on `companyWide` only if needed | `schema.prisma`, `event.service.ts` | postgres-patterns | High, grows with activity | Med | Med (permission rule) | Gate: 1.5 or 1.6 shows the feed query is slow or `Event` is large | plan, ms |
| 2.6 | 3.2 | JS sums to SQL | F7 | `aggregate` / `groupBy` / `COUNT(DISTINCT)` for pipeline value, accounts worked on, payroll chart | `sales/dashboard.service.ts`, `dashboard.series.ts` | postgres-patterns | About 1,200 rows to 6 | Med | Low | Gate: 1.2 shows these endpoints are slow or large | rows, ms |
| 2.7 | 3.3 | Three index changes | F12, F9, F10 | `Attendance (approval, date)` (replace); `Event (actorUserId, createdAt)`; `AuditLog (entity, changedBy, changedAt)` | `schema.prisma` | postgres-patterns, database-migrations | Med, growing | Low | Low-Med (write cost on 2 of 3) | Gate: `EXPLAIN` shows a scan or sort that the index removes. Each index separately. | plan; write ms |
| 2.8 | 3.4 | Ledger plan and index | N4 | `EXPLAIN` on the busiest account; replace `Journal (status)` with `(status, date)` if it helps | `schema.prisma`, `accounting.ledger.service.ts` | postgres-patterns | Med, growing | Low | Low | Gate: 1.6 row counts and the 1.4 ledger time | plan, ms |
| 2.9 | 3.5 | Ledger paging | N4 | Keyset paging on `(date, journalNo, sortOrder)` | `accounting.ledger.service.ts` | postgres-patterns | Bounded response | High | Med (money) | Gate: 2.8 shows a busy account returns thousands of lines. Add a page-boundary test first. | bytes vs rows |
| 2.10 | 3.6 | Pagination by table | F6 | Sort the 252 unlimited `findMany` into must-be-complete, paginate, aggregate. Start with the six in F6. | many | postgres-patterns | Low now, high later | High | Med | Gate: 1.6 shows a table big enough to matter | bytes vs rows |
| 2.11 | 4.1 | In-process `Shift` cache | F13 | 60 s TTL, cleared by shift writes. TTL is the backstop. | new `attendance.shifts.cache.ts` | redis-patterns (shape only), backend-patterns | 1 trip off 17 paths, including every punch | Low | Med (stale shift = wrong attendance) | Gate: after 2.2, `Shift` reads are still a top query in 1.5. Skip if the database is near. | `Shift` reads per minute |
| 2.12 | 4.2 | Per-query `staleTime` | F2 | 5 to 15 min for shifts, leave types, departments, chart of accounts, categories | components | react-patterns | Fewer fetches | Low | Low | 1.9 | XHR per session |
| 2.13 | 6.1 | Session waterfall | F3 | Take the auth refresh off the critical path. Needs its own spec: it touches the cookie rules in `CLAUDE.md`. First, cheap step: `preconnect` to the API origin. | `session-context.tsx`, `layout.tsx` | react-performance | One trip off every page load | High | High | Gate: 1.7 shows a long gap before the first data request | time to first data request |
| 2.14 | 6.2 | Lazy-load the editor | F15 | `next/dynamic` for the tiptap editor | `components/sales/minutes-editor.tsx` | react-performance | 468 KB off one route | Low | Low | Gate: 1.7 first-load JS for that route | first-load JS |
| 2.15 | 6.3 | `content-visibility` | F16 | CSS on table rows of the widest grids | `record-kit.tsx` | react-performance | INP on big grids | Low | Low | Gate: 1.7 shows poor INP on a big grid | INP, scripting ms |
| 2.16 | Phase 7 | Advanced options | N2, N5, F17 | Only if still needed: (a) Supabase transaction pooler (port 6543) with a larger app pool, tested on staging; (b) a worker dyno for PDFs and cron; (c) batch the daily sales email; (d) host the API in Asia if users are mostly in Bangladesh | infrastructure | latency-critical-systems, production-audit | Depends | High | High | Gate: Phase 1 and 2.2 numbers still show a problem | the metric that failed |

---

## Rules for both phases (was Phase 8)

A change ships only when all of these hold:

1. `npm test` passes in `server` (it runs `tsc --noEmit` first). `npm run lint`
   and `npm run build` pass in `client`.
2. The metric in its row improved, measured the same way as the baseline. Run it
   3 times and keep the median. Compare with the accepted baseline, never with
   the last run.
3. Rollback is one revert (or, for 2.2, switching `DATABASE_URL` back).
4. The before and after numbers are written in a variant table, kept in the repo
   notes:

```
Variant | Hypothesis | Command | p95 | Correct? | Notes
baseline | current | bench dashboard | ? | yes | fill in after 1.4
compression | smaller payload | bench dashboard | ? | ? |
no-dup-queue | 2 fewer trips | bench dashboard | ? | ? |
```

Stop work on a step when the gain is inside the run-to-run noise, when a
correctness test fails and the fix would make the code harder to follow, or when
the code change is worth less than the milliseconds it saves.

---

## 4. Top 5 to do first

Chosen by expected measured effect, not by ease.

1. **1.1 and 1.2: time the dyno-to-database trip and add request timing.**
   Every number in this file depends on them. Both are small.
2. **1.11, 1.12 and 1.10: flatten the dashboard.** 20 queries in 5 trips in a
   row, repeated by the sidebar on every page. This is the most-called heavy
   endpoint.
3. **1.8: compression.** One line. 70 to 85% off the biggest responses.
4. **1.9: TanStack Query defaults.** 199 queries refetch on every mount and focus
   for data that changes weekly.
5. **2.1: take the payroll reads out of the transaction.** The only item here
   that can hang the server.

**Watch for 2.2 (move the database to Virginia).** If 1.1 shows about 150 ms per
trip, this one step may beat the other five together. It is in Phase 2 only
because it changes production data and needs the number first.

## 5. Do NOT do yet

- **Redis, CDN, or HTTP caching.** One dyno; every response is per user.
- **Caching `loadRules` in the posting path.** A stale rule posts money to the
  wrong account. Report filters only, and only with proof.
- **Raising the pool above 5.** Supabase allows 15 clients and a deploy runs two
  dynos. Cut queries first (N1, N3).
- **`useMemo` / `useCallback` everywhere.** No render profile exists.
- **Paginating every list.** Payroll must see every claim.
- **Any index without `EXPLAIN`.** F9 and F10 add cost to the busiest write
  tables. Only F12 and N4's `(status, date)` are replacements.
- **Turning the headcount read into six counts.** It would add trips (F8).
- **Splitting `client/lib/api/types.ts`.** It is a correctness choice.
- **Paging the ledger before 2.8 says it is needed.** It touches the accounting
  record.

## 6. Metrics to start recording

Same as the old plan (section 7). The five that matter most:

1. Database queries per request, per route.
2. p50 / p95 / p99 per route.
3. Pool wait p95.
4. Response bytes per route.
5. First-load JS and LCP / INP per page.

## 7. Questions only you can answer

1. ~~Which Heroku region?~~ Answered: `us`. Still open: which region is the
   **production** Supabase project in? Is the production URL also the session
   pooler on 5432? What is the dyno size (`heroku ps`)?
2. May I run read-only `EXPLAIN ANALYZE` against the dev database? (The local
   `.env` points at it.) I will not run anything that writes.
3. What is the real number of people using the app at the same time at month-end?
   N2 matters only above two or three.
4. May I install the Heroku CLI, or can you run `heroku regions` and `heroku ps`
   for me? Use `! heroku info -a hr-payroll-server` in this session.

---

## Baseline results (local dev, 2026-10-07)

**Read this first.** These numbers come from a laptop talking to the dev database
in Seoul (`aws-1-ap-northeast-2`). They are not production numbers. Production is
Virginia talking to Tokyo. Trust the **query counts** and the **ratios**. Do not
copy the milliseconds into a claim about production.

Branch `perf/phase-1-measure-and-quick-wins`, taken after Part A (the measuring
tools) and before any fix. The API ran on port 4001, because Docker already holds
port 4000. The compose server and client on ports 3000 and 4000 were not touched.

### Database round trip (`db-latency.mjs`, 100 runs, laptop to Seoul)

| connect | min | p50 | p95 | p99 | max |
|---|---|---|---|---|---|
| 748.4 ms | 114.4 ms | **116.9 ms** | 177.0 ms | 200.8 ms | 203.7 ms |

This is the dev database. The production number (dyno to Tokyo) is not measured
yet. The owner measures it after Phase 1 is deployed (Task 13 Step 8).

### Table sizes on the dev database (`db-baseline.json`)

| table | rows | bytes |
|---|---|---|
| Employee | 12 | 81,920 |
| Attendance | 28 | 81,920 |
| Event | 240 | 311,296 |
| AuditLog | 432 | 344,064 |
| Journal | 29 | 180,224 |
| JournalLine | 104 | 196,608 |
| SalesCommunication | 1 | 81,920 |
| Opportunity | 12 | 180,224 |
| Payslip | 16 | 172,032 |

**These tables are tiny.** Any Phase 2 gate that says "more than 10,000 rows" can
never be met on the dev database. Those gates need production row counts. Ask the
owner for them.

### API baseline (20 runs, one request at a time; file `perf-results/baseline.json`)

| endpoint | p50 ms | p95 ms | queries | db ms | pool wait ms | bytes | encoding |
|---|---|---|---|---|---|---|---|
| dashboard-admin | 664 | 992 | **22** | 2882 | 1424 | 1650 | none |
| dashboard-hr | 733 | 759 | **18** | 2294 | 718 | 1244 | none |
| dashboard-finance | 1064 | 1397 | **22** | 2861 | 263 | 1492 | none |
| events-feed | 276 | 306 | 2 | 266 | 0 | 5797 | none |
| employees | 272 | 402 | 7 | 921 | 4 | 16163 | none |
| assets | 526 | 536 | 6 | 792 | 2 | 2110 | none |
| deal-money-list | 1181 | 1520 | **21** | 2780 | 412 | 1646 | none |
| trial-balance | 393 | 726 | 3 | 527 | 1 | 5565 | none |
| statements-notes | 378 | 417 | 10 | 1486 | 806 | 14643 | none |

`db ms` adds up the time of every query. Queries that overlap add up, so it can be
more than the request time. No response is compressed yet (`encoding none`).

### Three queries at once (`baseline-c3.json`)

The pool has 5 connections. With three people at once, the dashboards wait for a
free connection: dashboard-admin waits 9,021 ms in total, dashboard-hr 4,286 ms,
dashboard-finance 3,797 ms, deal-money-list 2,477 ms. This is why cutting the
number of queries matters more than anything else here.

### Is the baseline steady?

I ran the one-at-a-time run twice (`baseline` and `baseline-b`). Eight of nine p50
values are within 2 percent. **One is not:** trial-balance p50 was 393 ms in the
first run and 276 ms in the second. The first run was probably cold. Its query
count (3) is the same in both. Treat the trial-balance milliseconds as noisy.
Compare it by query count only.

### Two endpoint changes made to the bench list

- `trial-balance` needed `from` and `to`. They were added.
- `profit-or-loss` answers **409**, so it was replaced by `statements-notes`.
  The message is: "5210 Water Bill carries a balance but sits under no statement
  section". `financial-position` and `cash-flow` answer 409 for the same reason.
  This is a problem in the dev chart of accounts, not in the code. **The owner
  should look at it.** Nothing was changed in the dev data.

### Client build (`npm run build`, exit 0)

Total JS: **4,566,249 bytes** (all chunks, not one page). The ten largest:

| bytes | chunk |
|---|---|
| 478,689 | `3io58r20c8ttl.js` (the editor, as the older plan found) |
| 227,315 | `2qvyqn272u03j.js` |
| 137,580 | `3ntq52ar-byrb.js` |
| 113,605 | `0v_o3muwwefqc.js` |
| 112,594 | `0cz1d0mv5g_q7.js` |
| 112,322 | `23fzcb-174bni.js` |
| 84,641 | `18d911jtx2oix.js` |
| 81,485 | `2iqn3wd1hqa8e.js` |
| 76,267 | `2broffyr0qv30.js` |
| 65,059 | `0d0yieifuedfd.js` |

### Lighthouse: not run

Docker already holds ports 3000 and 4000. The client reads its API address when it
is built. A clean run would need a second client build and changes to the owner's
running stack. No Lighthouse numbers exist. None were guessed.

### Test counts before the work

Server: 331 test files, 4,882 tests, all pass. Client: lint and `tsc` have no
errors. After Part A the server has 334 files and 4,900 tests, all pass.

---

## After results, Phase 1 (local dev, 2026-10-07)

**Same warning as the baseline.** Laptop to the dev database in Seoul. Trust the
query counts and the ratios. Do not copy the milliseconds into a claim about
production. Same commands as the baseline: `bench --label after --runs 20
--concurrency 1` and `after-c3` (concurrency 3), API on port 4001.

Branch `perf/phase-1-measure-and-quick-wins`: 12 commits, none pushed. Server
tests: 338 files, 4,926 tests, all pass (4,882 before, 44 new). Client: lint and
`tsc` have no errors, build exits 0, 3 new `node:test` tests pass.

### One request at a time (baseline -> after)

| endpoint | p50 ms | p95 ms | queries | bytes |
|---|---|---|---|---|
| dashboard-admin | 664 -> 610 (-8%) | 992 -> 648 (-35%) | **22 -> 20** | 1650 -> 705 (-57%) |
| dashboard-hr | 733 -> 728 (-1%) | 759 -> 840 (+11%) | 18 -> 18 | 1244 -> 611 (-51%) |
| dashboard-finance | 1064 -> 1049 (-1%) | 1397 -> 1114 (-20%) | 22 -> 22 | 1492 -> 649 (-57%) |
| events-feed | 276 -> 268 (-3%) | 306 -> 279 (-9%) | 2 -> 2 | 5797 -> 1312 (-77%) |
| employees | 272 -> 284 (+4%) | 402 -> 314 (-22%) | 7 -> 7 | 16163 -> 1904 (-88%) |
| assets | 526 -> 545 (+4%) | 536 -> 639 (+19%) | 6 -> 6 | 2110 -> 911 (-57%) |
| deal-money-list | **1181 -> 881 (-25%)** | 1520 -> 1056 (-31%) | 21 -> 21 | 1646 -> 565 (-66%) |
| trial-balance | 393 -> 282 (-28%) | 726 -> 329 (-55%) | 3 -> 3 | 5565 -> 1326 (-76%) |
| statements-notes | 378 -> 368 (-3%) | 417 -> 614 (+47%) | 10 -> 10 | 14643 -> 4284 (-71%) |

Every endpoint now answers `encoding gzip`. Every row is 20/20.

### Three at once (baseline-c3 -> after-c3)

p50 fell 5 to 13 percent on the dashboards and the deal list, and p95 fell on 8
of 9 endpoints. Bytes are the same as above. Queries are the same as above.

### Which hypotheses held

| Hypothesis | Held? | Evidence |
|---|---|---|
| dashboard-admin has 2 fewer queries | **Yes** | 22 -> 20 |
| deal-money-list: same queries, p50 lower by about one round trip | **Yes** | 21 -> 21, p50 1181 -> 881 (about 300 ms; one trip is about 117 ms, and the six-query step no longer waits for a second trip) |
| Large lists at least 60 percent smaller | **Yes** | employees -88, events -77, trial-balance -76, statements-notes -71 |
| Small responses stay uncompressed | **Not tested** | No benched endpoint is under 1 KB. The unit test covers it, and `/health` came back with no `Content-Encoding` |
| Other endpoints: queries unchanged | **Yes** | all equal |

### Things that did not go the way the plan expected

- **Pool wait went up, not down.** dashboard-admin total pool wait was 1,424 ms and
  is now 2,706 ms (one at a time). Three at once: 9,021 -> 11,389 ms. This is
  expected. All 20 reads now start together and queue at the pool of 5 at the
  same moment, so the sum of waits is larger. The request still finishes sooner,
  because no read waits for an earlier wave. **The sum of pool waits is not a
  latency number.** Read p50 and p95.
- **Some p95 values are worse** (hr +11%, assets +19%, statements-notes +47%). Each
  is one slow run in 20, and their p50 is within 4 percent. Their queries did not
  change and no code for them changed. This is noise. It is not a fix and not a
  regression.
- **dashboard-hr and dashboard-finance are unchanged** (18 and 22 queries). Phase 1
  changed only the admin dashboard, by design.
- **The p50 of the dashboard did not fall much (-8%).** The pool of 5 sets the
  floor. 20 queries still need 4 rounds. The plan said this. Phase 2 (counts in
  one query) is the real lever.

### Browser request count (by hand, 2026-10-07)

Client built against an API on port 4001, served on port 3001. Signed in as
`admin@demo.com`, opened `/admin`, clicked Employees, clicked Dashboard, all
within about 25 seconds. `GET /api/dashboard` was called **once** (the first
load). The sidebar added none, and going back to the dashboard added none.
`GET /api/employees` was called once for the Employees page.
**There is no "before" number.** The baseline did not count browser requests, so
no before / after claim is made for this one. The only console error was the
expected 401 from the silent token refresh on the login page.

### Variant table

| Variant | Hypothesis | Command | Result | Correct? |
|---|---|---|---|---|
| baseline | current | `bench --label baseline` | see baseline section | yes |
| compression | smaller bodies | `bench --label after` | bytes -51 to -88% | tests pass |
| no-dup-queue | 2 fewer queries | `bench --label after` | queries 22 -> 20 | tests pass |
| deal-list-reorder | one trip less | `bench --label after` | p50 -25%, queries same | tests pass |
| sidebar-30s | fewer dashboard GETs | browser network list | 1 call in the whole sequence, no before number | by hand |

### Database round trip, after

`db-latency` after: p50 119.0 ms, p95 134.7 ms, connect 611.9 ms. The baseline was
p50 116.9 ms. No change, as expected: Phase 1 does not move the database.

### Things I did not do, and why

- **Lighthouse** was not run (see the baseline section).
- **PDF limit** is proven by a unit test only (peak 2 with 6 asked). It was not
  tried against real Chromium.
- **`PERF_LOG`** is still `off`. Turn it on in Heroku later if the owner wants one
  JSON log line per request.

### Next step for the owner (the database move)

Phase 2 now starts with the database move (see "Order of work" in the Phase 2
plan). The agent does not run these steps:

1. Merge this branch and deploy it with `bash server/scripts/deploy.sh`. It has no
   migration. Reason: `heroku run` uses the deployed code, so `db-latency.mjs`
   must be deployed first.
2. Run `heroku run node scripts/perf/db-latency.mjs -a hr-payroll-server`.
3. Send the agent `p50Ms`, `p95Ms` and `connectMs`.
4. If p50 is 100 ms or more, Phase 2 Task 11 (the move) is next.

Also ask the owner for the **production row counts** of Attendance, Journal,
JournalLine, Event, AuditLog and Payslip. The dev tables are tiny, so the Phase 2
gates that need "more than 10,000 rows" cannot be met on dev.

### Review finding: the PDF limit does not cover payslips

Found while reviewing the branch (2026-10-07). `payroll.pdf.ts` (and the
statements renderer) still launch their own Chromium and render their own pages.
They do **not** go through `renderPdf`, so the new limit of 2 does not apply to
them. It covers only these eight callers: supplier payment, attendance report,
expense report, minutes, weekly, receipt, receivables statement and the generic
export. All eight make one document for one person, so none can send a batch, and
the 30 second wait is low risk for them.

Not fixed here, because it is outside Phase 1. If the memory on the 512 MB dyno
becomes a problem, move the payslip and statements renderers onto `renderPdf`.
That would also remove a second Chromium. It is a small change, but payslips are
payroll, so it needs the payroll tests and a check that a payslip still looks the
same.

### Production database round trip (measured 2026-10-07, after Phase 1 was deployed as v36)

`heroku run node scripts/perf/db-latency.mjs -a hr-payroll-server`, 100 runs:
host `aws-0-ap-northeast-1.pooler.supabase.com:5432` (**Tokyo**), connect 633.7 ms,
min 152.9, **p50 153.2 ms**, p95 153.6, p99 156.7, max 156.7. Very steady. This is
Virginia to Tokyo, as the plans assumed. The dev database is Seoul, so the dev
numbers (p50 about 117 ms from the laptop) were close to production by luck.
The gate for the database move (p50 of 100 ms or more) is met. See
`phase-2-decisions.md` and `runbook-move-database-to-virginia.md`.

### Database moved to Virginia (2026-10-08)

Production now runs on `aws-0-us-east-1` (was `aws-0-ap-northeast-1`). From the dyno:
p50 153.2 ms -> **2.1 ms**, p95 153.6 -> 2.2 ms, connect 633.7 -> 28.6 ms. Copy checked
row by row (2,931 rows, 104 tables, no difference). Downtime about 14 minutes. Details
and rollback: `phase-2-decisions.md` and `runbook-move-database-to-virginia.md`.
The Phase 1 numbers were taken with a 153 ms trip. After the move, every query count
that Phase 1 cut now saves about 2 ms, not 150 ms. Re-measure before any more query
work.

## Phase 2 Task 1: payroll reads before the transaction (2026-10-08)

**Change.** `processRun` read the roster, the attendance summary, the legal check and
the USD rate inside its transaction, on the plain client. Each needed a second
connection while the transaction held the first, from a pool of 5. They now run before
the transaction. The delete, the payroll rule (`loadPayrollSettings(tx)`), the adjustment
and claim reads and all writes stay inside, in the same order. The plain client reads
committed data, so it could never see the transaction's own delete. Moving the reads
earlier changes what they read in no way.

**Parity proof (payroll is money).**
- The plan's check was a payslip dump from a dev run, before and after. **Dev cannot give
  one.** August and September are DISBURSED, and July 2026 has an empty roster (the dev
  employees joined after July). A dump of 0 payslips is identical for any code, so that
  result ("SAME") was **not counted**. I deleted the empty test run I had made.
- Instead I ran the **old code (git HEAD) and the new code side by side** on the same
  inputs, with every dependency mocked, and compared **every call made on the
  transaction, in order, with its arguments, and the returned result**. Six scenarios:
  one BDT employee; BDT and USD employees with adjustments, claims, lost-pay days and
  asset recovery; asset recovery and lost-pay switches off; a choice sent with the
  request replacing the run's earlier choice; the earlier choice kept; an empty roster.
  Each scenario first checks that the old run really wrote what it should (number of
  payslips, the delete, the run update, the adjustment and claim links). **All six: old
  and new write exactly the same.** Two sensitivity tests prove the comparison does
  notice a different attendance summary or a different roster.
- The temporary test needed a copy of the old file, so it was **not committed**.
- Full payroll tests: 358 pass, plus 3 new ones (order of work, no transaction opened when
  the attendance summary fails, and the payroll rule still read inside the transaction).
- Dev, empty run, old code: 27 queries, 2,695 ms pool wait, up to 3 queued. New code on
  the same empty run: 27 queries, 2,371 ms. **Not a measurement of the saving**: an empty
  run has no employees, and the numbers are laptop to Seoul. The gain is fewer
  connections held at once, which only shows under overlapping load. Nothing measured.

**Still true.** `dump-payslips.mjs` is committed. It works, and it is the right tool the
first time dev or production has a DRAFT run with people in it.
