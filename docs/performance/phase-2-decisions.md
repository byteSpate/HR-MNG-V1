# Phase 2 decisions

Written 2026-10-07. Task 0, **first pass** (Stage A). Only row 11 is filled.
The other rows wait for the second pass, after the database move.

## Production round trip, dyno to database (measured 2026-10-07, release v36)

Command: `heroku run node scripts/perf/db-latency.mjs -a hr-payroll-server`
(the owner ran it; 100 runs of `SELECT 1`).

| host | connect | min | p50 | p95 | p99 | max |
|---|---|---|---|---|---|---|
| `aws-0-ap-northeast-1.pooler.supabase.com:5432` (Tokyo) | 633.7 ms | 152.9 ms | **153.2 ms** | 153.6 ms | 156.7 ms | 156.7 ms |

p50 before the move: **153.2 ms**. p50 after the move: not measured yet.

The host confirms production is in **Tokyo** (`ap-northeast-1`). The dev database is
in Seoul (`ap-northeast-2`).

## Decision table (first pass)

| Task | Gate | Measured | Decision |
|---|---|---|---|
| 11 Database move runbook (runs first, Stage A) | Production round trip p50 is 100 ms or more | p50 = 153.2 ms | **RUN** |
| 1 to 10 | decided in the second pass, after the move | n/a | not decided yet |

## What happens next

1. The runbook is written: `docs/performance/runbook-move-database-to-virginia.md`.
   The owner runs it. Expect 15 to 30 minutes with the app off.
2. After the move, the owner runs `db-latency` on the dyno again. Put the new p50 and
   p95 here as "after the move".
3. Second pass: fill every other row. Rows 2 and 7 use the new p50, so they will
   probably say `SKIP`.
4. Ask the owner for the production row counts (Attendance, Journal, JournalLine,
   Event, AuditLog, Payslip) and how many people get a payslip each month. The dev
   tables are too small to decide the row-count gates.

## After the move (2026-10-08)

The owner approved the cutover. Done in this order, app off 10:28 to 10:42 Dhaka (about 14 minutes):

1. `maintenance:on`, `ps:scale web=0` (10:28).
2. Fresh `pg_dump` of the old Tokyo database: 53 seconds, 104 tables.
3. Emptied the new schema, `pg_restore`: 272 seconds. One harmless message.
4. Checked: 104 tables, 2,931 rows, **row contents (checksums) equal on every table**, 65 migrations the same, indexes 336, constraints 264, enums 68, JournalLine debit = credit = 1,326,145.00 on both sides. `prisma migrate status`: up to date.
5. `config:set DATABASE_URL` (release v37; release step: "No pending migrations to apply"), `ps:scale web=1`, `maintenance:off`.

| | Before (Tokyo) | After (Virginia) |
|---|---|---|
| Host | `aws-0-ap-northeast-1` | `aws-0-us-east-1` |
| p50 | 153.2 ms | **2.1 ms** |
| p95 | 153.6 ms | 2.2 ms |
| connect | 633.7 ms | 28.6 ms |

About 73 times faster per query. The old Tokyo project is untouched: it is the way back.
Delete it after about 2026-10-15, once nothing has gone wrong. Backups: `~/hr-backups/`.

**Rollback** (if needed in the first days): set `DATABASE_URL` back to the old string
(with `?schema=public`). Anything saved after 10:42 on 2026-10-08 exists only in the new
database, so decide early.

## Second pass (Task 0): to do next

Rows 2 and 7 now use p50 = 2.1 ms, so they probably say SKIP. Still needed from the owner:
production row counts and how many people get a payslip each month.

---

# Second pass (Task 0), 2026-10-08

Numbers used. Dyno to database, **after the move**: p50 **2.1 ms**, p95 2.2 ms.
Production row counts, read-only, taken 2026-10-08 (6 employees, 104 tables):

| Table | Rows | Gate asks about |
|---|---|---|
| Attendance | 220 (dates 2026-08-16 to 2026-10-08) | more than 10,000 |
| Journal / JournalLine | 22 / 59 | plan shows time above 20 ms |
| Event | 222 | more than 10,000 |
| AuditLog | 224 | more than 20,000 |
| Payslip | 5 (one DRAFT run, 2026-07) | more than 5,000 |
| Employee | 6 | |

Biggest tables: RefreshToken 860, AttendanceAudit 670, AuditLog 224, Event 222,
Attendance 220, EmailDispatch 177. Total 2,932 rows, 19.6 MB.
N for Task 2 (payslips in a run) = 5.

| Task | Gate | Measured | Decision |
|---|---|---|---|
| 1 Payroll reads before the transaction | Always | n/a | **RUN** (it is about a hang under load, not speed) |
| 2 Payroll batch writes | seconds = (13 + 3 x N) x p50 round trip; RUN if above 8 | N = 5: 28 trips x 2.1 ms = **0.06 s** (before the move 4.3 s, also below 8) | **SKIP** |
| 3 Admin dashboard counts in one query | dashboard-admin queries above 10 | 20 queries, but at 2.1 ms a trip the whole read is about 4 rounds, tens of ms | **Gate met on paper. Recommend SKIP** (rule 17: the code costs more than the ms it saves). Owner decides. Measure first with `PERF_LOG=on` |
| 4 EXPLAIN tool | Always (measures only) | no index task runs | **SKIP for now** (nothing to explain at this size) |
| 5a Attendance (approval, date) | Sort or Seq Scan **and** more than 10,000 rows | 220 rows | **SKIP** |
| 5b Journal (status, date) | filter removes above 10x, or time above 20 ms | 22 rows | **SKIP** |
| 5c Event (actorUserId, createdAt) | Sort or filter above 10x | 222 rows | **SKIP** |
| 5d AuditLog (entity, changedBy, changedAt) | filter above 10x, or more than 20,000 rows | 224 rows | **SKIP** |
| 5e Event.targetRoles GIN | Seq Scan **and** more than 10,000 rows | 222 rows | **SKIP** |
| 6 Payroll chart in SQL | Payslip rows above 5,000 | 5 rows | **SKIP** |
| 7 Shift cache | production p50 is 50 ms or more | 2.1 ms | **SKIP** |
| 8 Longer cache time for settings lists | Always | n/a | **RUN** (small client change) |
| 9 Lazy editor | editor chunk 200 KB or more | 478,689 bytes | **RUN** (client bundle, not related to the database) |
| 10 findMany audit | Always | n/a | **RUN** (a list; changes no code) |
| 11 Database move | p50 100 ms or more | 153.2 ms | **DONE 2026-10-08** |

## When to look again

These tasks are skipped for size, not cancelled. Check the row counts again in about 6
months, or when one table passes the number in its gate:
Attendance 10,000 (about 4 rows a day now, so a year or more at this headcount),
Event 10,000, AuditLog 20,000, Payslip 5,000.

## Open question for the owner

Task 3 passes its gate but the gain is small now. To decide with a real number, turn
`PERF_LOG=on` for a day. It writes one JSON line per request (time, queries, database ms)
to the Heroku log. That is a config change on production, so it needs the owner's yes.
