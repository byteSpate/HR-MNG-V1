# Performance work: safety rules and deferred work

**Written:** 2026-10-01. Read this before you start any performance task.
It gathers two lists that are also inside the Phase 1 and Phase 2 plans, so
nobody has to open a 1,500 line plan to find them.

- Phase 1 plan: `docs/superpowers/plans/2026-10-01-performance-phase-1.md`
- Phase 2 plan: `docs/superpowers/plans/2026-10-01-performance-phase-2.md`
- The reasons and the measurements: `docs/performance/optimization-plan-update-2026-10-01.md`
  (and the older `optimization-plan.md`)

---

## 0. Order of work (decided 2026-10-07)

The database is in Tokyo and the server is in Virginia. The move is the biggest
gain for the least code, so it comes **early**, and it can make other tasks
unnecessary.

1. **Finish Phase 1.** It measures and makes quick wins. The owner merges and
   deploys it, so `db-latency.mjs` exists on the dyno.
2. **The owner times the dyno:** `heroku run node scripts/perf/db-latency.mjs -a hr-payroll-server`.
3. **If p50 is 100 ms or more, move the database** (Phase 2 Task 11, the runbook,
   run by the owner). If it is under 100 ms, skip the move.
4. **Time the dyno again.** Write down the new p50.
5. **Judge the rest of Phase 2 with the new number** (Phase 2 Task 0, second
   pass). Several tasks will probably say `SKIP`. Payroll safety (Task 1) always
   runs.
6. **Do not merge a branch with a migration before the move is done.** The
   release step runs `prisma migrate deploy` on whichever database is set.

This is still two phases. The reorder is inside Phase 2.

---

## 1. Safety rules

These apply to every performance task, by a person or by an agent.

### Production

1. **An agent asks permission before it touches production.** That covers any
   `heroku` command, any deploy or push to Heroku, and any query against the
   production database. It says what it will run and why, and waits for a yes.
   One yes covers that one action.
2. **The owner can run production steps by hand.** The runbook for moving the
   database is written for the owner. An agent runs a step of it only after the
   owner says yes to that step.
3. **Local means the dev database in `server/.env`.** The benchmark script
   refuses to run against anything that is not `localhost`.
4. **Merging a branch can change production.** The `Procfile` release step runs
   `npx prisma migrate deploy`. So any migration in a performance branch reaches
   production when that branch is merged. Say so in the pull request.

### Git

5. **Work on a branch.** Phase 1 uses `perf/phase-1-measure-and-quick-wins`.
   Phase 2 uses `perf/phase-2-fixes`. Never commit to `main` or `bugfixes`.
6. **Add files by path.** Never `git add .` or `git add -A`. The owner may have
   other work in progress in the same folder.
7. **Do not touch the owner's uncommitted files.** Ask before stashing them.
8. **Most docs are in git now** (since 2026-12-14). Private notes stay local: see the
   "Docs kept on this computer only" block in `.gitignore`.

### Money and data

9. **Payroll is money.** Any change to payroll code needs a parity check (the
   same payslips as before, using `scripts/perf/dump-payslips.mjs`) and the full
   payroll tests before the commit.
10. **Migrations must be safe on a live database and reversible by a new
    migration.** Never edit a migration that was applied. Prisma refuses to
    continue if a file changed.
11. **No change to API response shapes** in a performance task. If a task needs
    one, it needs its own design first.
12. **No index without an `EXPLAIN` plan that shows a gain.** Keep an index only
    if the plan after is clearly better. Prefer replacing an index to adding one,
    because every extra index makes every write dearer.
13. **Never cache posting rules in the posting path.** A stale rule posts money
    to the wrong account. A cache for a read-only report filter is a different
    question, and it needs proof first.

### How to measure

14. **Measure before and after, the same way.** Run each benchmark three times
    and keep the median. Compare with the accepted baseline, not with the last
    run.
15. **Trust query counts and ratios, not local milliseconds.** Local timing is a
    laptop talking to Seoul. Production is Virginia talking to Tokyo.
16. **Never fake a number.** A value that was not measured is `n/a`, not `0`.
    If a number did not improve, write what it says. Do not write that it
    improved.
17. **Stop a step when** the gain is inside the noise, a correctness test fails
    and the fix would make the code harder to follow, or the code costs more than
    the milliseconds it saves.

### Code

18. **Env vars only through `server/src/config/env.ts`.** The one existing
    exception is `process.env.NODE_ENV`.
19. **One Prisma client and one pool**, in `server/src/config/prisma.ts`. The pool
    stays at 5 connections: Supabase allows 15 clients and a deploy runs two
    dynos for a moment. Cut the number of queries instead.
20. **Easy English** in every comment, message and doc line. Short sentences.
    No em-dashes. An error says what went wrong and what to do next.
21. **Next.js 16 differs from older versions.** Read the matching guide in
    `client/node_modules/next/dist/docs/` before writing Next-specific code.
22. **Tests stay green after every task.** Server: `cd server && npm test`.
    Client: `npm run lint`, `npx tsc --noEmit`, `npm run build`, and
    `npx tsx --test <file>` for pure helpers.

---

## 2. Deferred work

Each item says why it was left out, and what must be true before anyone picks it
up. None of these is cancelled. They wait for a number.

| Item | Why it is not in the plans | Pick it up when |
|---|---|---|
| `/api/dashboard/badges` for all roles (spec 2.4b) | Each role's badges are computed inside its own dashboard builder, so a new endpoint means changing five builders. Phase 2 Task 3 already makes the admin dashboard cheap. | After Task 3, `GET /api/dashboard` is still the top call by total time for HR, finance or manager. Do the counts-in-one-query change for that role first. |
| Flatten the HR, finance and manager dashboards | They have a different shape from the admin one: a prelude of counts that feed the cards, then one `Promise.all`. | The benchmark shows one of them with more than 10 queries or a high `dbMs`. |
| Ledger paging (spec 2.9) | It changes the API shape and the running balance rule. The client ledger page changes too. | `EXPLAIN` and the ledger benchmark show the busiest account returns thousands of lines. Design first: paging by `(date, journalNo, sortOrder)`, with an opening balance for each page. Add a page-boundary test before any code. |
| Session waterfall (spec 2.13) | Nothing loads until the browser has refreshed its access token. Fixing it touches the cookie and refresh design in `CLAUDE.md`. | Lighthouse shows a long gap before the first data request. Write a design spec first (use the brainstorming skill). It must not break the first-party cookie arrangement. A cheap first step is `preconnect` to the API origin. |
| `content-visibility` on tables (spec 2.15) | `DataTable` draws cells as a flat grid with no row element, so the CSS has nothing to attach to. | INP is poor on a wide grid. Then add a row wrapper to `DataTable` first. |
| Advanced options (spec 2.16) | A Supabase transaction pooler (port 6543) with a larger app pool, a worker dyno for PDFs and cron, batching the daily sales email, hosting the API in Asia. All are big or costly. | After the database move, the numbers still show a problem. The transaction pooler also needs a test of interactive transactions on staging. |
| Sales dashboard sums | About ten tests are tied to the exact `findMany` call shape. | The sales dashboard is slow in the benchmark. Plan: pipeline value with one `aggregate` using `_sum.amount` and `_count: { _all, amount }` (one query, so no extra trip); accounts worked on with `groupBy` instead of `findMany`. |
| Pagination by table | Paginating everything changes API shapes for little gain today. | Phase 2 Task 10 (the audit) shows a model that grows and is a list a person scrolls. |
| Move the production database to Virginia | It changes production data and needs a backup, downtime and the owner. | `db-latency` from the dyno shows p50 of 100 ms or more. The runbook is Phase 2 Task 11. **It runs first in Phase 2** (see section 0). |

### Things to leave alone for now

- **Redis, a CDN, or HTTP caching.** There is one dyno and every response is for
  one person. A call to a cache costs the same trip it would save.
- **`useMemo` and `useCallback` everywhere.** No render profile exists.
- **Paginating every list.** Payroll must see every claim.
- **More than 5 pool connections.** See rule 19.
- **Turning the headcount read into six counts.** It would add trips.
- **Splitting `client/lib/api/types.ts`.** It is a correctness choice, not a
  speed one. It is the hand-copied mirror of the server types.
- **Rewriting the activity feed's permission filter in raw SQL.** It is a
  permission boundary. Only an index may be added (Phase 2 Task 5e).
- **Parallel sending of the daily sales email.** At today's size it takes
  seconds, and the serial loop keeps failure handling simple.

---

## 3. Where things are

| What | Where |
|---|---|
| Measuring scripts | `server/scripts/perf/` (`bench.mjs`, `compare.mjs`, `db-latency.mjs`, `db-baseline.mjs`, `explain.mjs`, `dump-payslips.mjs`, `findmany-audit.mjs`) |
| Results of runs | `server/perf-results/` (ignored by git) |
| Which Phase 2 tasks run | `docs/performance/phase-2-decisions.md` (made in Phase 2 Task 0) |
| Table of what is not cached and why | The update file, section 5, and rule 13 above |
