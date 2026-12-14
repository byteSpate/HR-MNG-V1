# Roadmap — deferred work

Last updated 2026-08-05.

Built and merged into `origin/main` (`byteSpate/HR-MNG-V1`): auth/RBAC, employee, leave,
attendance, payroll, expenses, settlements, announcements, events, media, dashboards,
**asset management phase 1** (PR #13), **operating costs** (PR #14).

Everything below is designed but not built. Each piece is independent and can be picked
up on its own.

---

## User review backlog — 2026-08-25

A full pass over the system by the user on 2026-08-25 produced ~40 further items
across every module. They are triaged by size, and by whether they need a
decision, in **`BACKLOG-2026-08-25.md`** (same folder). Read that before picking
up anything below — two of its large tracks (the accounting workflow write-up
and the central Reports tab) overlap with the total-spend report described here.

---

## Piece 3 — Historical expense importer

**Status:** deferred by the user, 2026-08-05. Not started.

Bulk import of previous months' employee expense claims, over the shared kernel at
`server/src/utils/import/` (already merged — parsing, per-row preview, all-or-nothing
commit). Would be a thin `expense.import.ts` supplying a column spec, a row validator and
a writer.

**The one real design problem, and why it is not trivial:** `ExpenseStatus.REIMBURSED` is
documented in `schema.prisma` as *"a transition the system makes when a run or a
settlement consumes the claim, never one a human sets by hand"*, and every claim records
which `payslipId` or `settlementId` cleared it. Historical claims arrive **already paid**,
with no payslip in this system to point at. Importing them as `REIMBURSED` with null
references breaks the invariant that makes `REIMBURSED` checkable against a bank file.

Options when this is picked up: import them as `APPROVED` and accept they never show as
reimbursed; add a nullable `importedAsPaidAt` so a migrated claim is visibly migrated
rather than passing as a settled one (the same posture the asset importer took with
`acknowledgedAt: null`); or leave historical expenses out of the system entirely and let
the total-spend report read them from a spreadsheet.

---

## Piece 4 — Asset management phase 2

**Status: superseded 2026-08-14 by two written specs.** Split in two and designed in
`specs/asset/` — see `specs/asset/README.md` for the slice map and why the split. Build 4a
first; it closes a hole visible in a filed statement today.

| Slice | Spec |
|---|---|
| 4a — Asset accounting: capitalisation, depreciation runs that post, disposal, book value | `specs/asset/2026-08-14-asset-accounting-design.md` |
| 4b — Asset recoveries: `AssetRecovery`, waivers, `asset.sweep.ts`, exit checklist | `specs/asset/2026-08-14-asset-recoveries-design.md` |

**The three open questions below are answered in those specs**, by me at the user's
direction rather than by the accountants: recoveries reach payroll by an explicit act
(4b Decision 3), the book-value report is per currency while the ledger uses a rate frozen
on the asset (4a Decision 7), and marking an asset lost offers to price a recovery in the
same dialog (4b Decision 4).

**Two decisions below are reversed** by 4a, with reasoning: depreciation is **reducing
balance at a rate per class**, not straight-line over `usefulLifeMonths`, because the
audited accounts use reducing balance and a straight-line figure can never agree with them;
and it is a **run that posts and records its charges**, not a formula derived on read,
because you cannot ask a formula whether it has already charged March. The rates are
already in the chart on `Account.depreciationRate` — no new column is needed for them.

The original write-up follows, kept because the parts the specs did not change are still
the clearest statement of them.

Phase 1 answers *who holds what*. Phase 2 makes it have consequences. Four parts:

**1. `AssetRecovery` — pricing a missing or damaged item as a debt.** Which asset, whose
custody it arose under, kind (`NOT_RETURNED` / `DAMAGED` / `LOST`), amount, mandatory
reason, and a waiver path recording who waived it and why. A waived recovery is kept, not
deleted: "we chose not to charge her" is precisely what an auditor asks about.

**The amount is typed by a person, never computed.** Depreciated book value, replacement
cost and original cost are three defensible answers to "what is this laptop worth", and
which one applies depends on circumstances the system cannot see. The book-value report
*informs* the figure; it must not decide it. A formula here silently arbitrates a dispute
about somebody's money.

**2. Wiring a recovery to money.** Mid-employment it becomes a `PayrollAdjustment`
deduction; at exit it folds into `Settlement.outstandingDeductions`. Both models exist and
are live. The recovery records which payslip or settlement collected it, so `RECOVERED` is
checkable rather than a label somebody set.

**The dependency must stay one-directional: payroll reads assets, assets never writes into
payroll.** `server/src/modules/expense/expense.sweep.ts` is the precedent — it lives in the
expense module but is called by payroll and settlement, deliberately, to keep the import
cycle open. An `asset.sweep.ts` should take the same shape.

Phase 1 left `AssetRecovery.recoveredVia` / `recoveredRefId` out entirely; when added they
can be real relations now that payroll is finished, which needs a one-line back-relation
field on `PayrollAdjustment` and on `Settlement`.

**3. The book-value report.** Straight-line, no residual value:

```
monthsElapsed = whole months from purchaseDate to asOf
bookValue     = max(0, purchaseCost × (1 − monthsElapsed / usefulLifeMonths))
```

`AssetCategory.usefulLifeMonths` is already a column and already seeded. Derived on read,
never stored — no depreciation run, no month-end job, nothing that can drift out of step
with the purchase cost.

**A null cost, date or useful life reports as `unknown`, never as zero.** Zero and "we do
not know" are different answers and conflating them makes the total wrong.

**Open question:** currency. Assets bought in USD cannot be summed with BDT ones. The
operating-costs module hit exactly this and settled on per-currency totals with no
conversion — worth matching, since a valuation converted at today's rate will not
reconcile month to month.

**4. The settlement exit checklist.** The settlement preflight calls
`openAssignmentsFor(employeeId)` — already exposed and unused, waiting for this — and
renders the leaver's unreturned assets.

**A warning, never a blocker.** Unapproved attendance blocks a payroll run because the
salary figure itself would be wrong; an unreturned laptop does not block a settlement,
because the figure is right and the asset is a separate debt. Hard-blocking would leave
someone unpayable over a mislaid charger, and withholding a statutory settlement as
leverage over company property is contentious in Bangladesh besides. Name the debt, price
it, deduct it, pay them.

**Three design questions that were never answered** (asked and set aside on 2026-08-05):
what triggers a pending recovery becoming a payroll deduction — an explicit HR action or
an automatic sweep at run processing; whether the book-value report converts to BDT or
reports per currency; and whether marking an asset lost offers to price a recovery in the
same dialog or leaves it a separate action.

---

## Piece 5 — Total-spend report

**Status:** not started. This is the piece that answers the question that started all of
it — *what does the company actually spend?*

Reads four sources, none of which need to change:

| Source | What it contributes | Ready? |
| --- | --- | --- |
| Payroll | Salaries paid per month | ✅ built |
| `GET /api/costs/summary` | Rent, utilities, cleaning per month | ✅ built |
| `Asset.purchaseCost` | Capital purchases | ✅ built |
| `ExpenseClaim` | Employee reimbursements | ✅ built for current claims; historical depth needs piece 3 |

**Three of the four sources exist today.** Piece 3 only deepens the expense history; piece
4 contributes nothing to this report at all.

**The distinction that has to hold:** an asset register reports what you *own* and what it
is *worth*; this report covers what you *spent*. `Asset.purchaseCost` belongs here as a
capital cost in the month of purchase — reading it for a spend report is fine. Storing
rent as an asset, which was the original instinct, is not.

Also inherits the currency problem: the cost summary already returns per-currency totals
(`CostSummary.totals`), so this report must not flatten them into one figure. That bug was
found and fixed in operating costs — see commit `1875245`.

---

## Smaller outstanding items

- **Cost UI discoverability.** `label` on the bill and commitment dialogs is a required
  field with a one-word heading and no hint, and the commitments tab never explains what a
  commitment is for or that it drives the missing-bill prompt. Both were asked about in
  use, which is the signal. Placeholder plus one line of help text on each.
- **Deferred minors from asset phase 1**, all judged non-blocking at final review: the
  `AuditLog` constraint/index `RENAME` statements landed inside the asset-management
  migration rather than their own follow-up, so that migration covers two features;
  `updateAsset`, `listAssets`, `listCategories`, `createCategory` and `updateCategory` have
  no dedicated unit tests; `asset.requests.ts` performs read-only employee lookups on the
  base Prisma client inside `$transaction` callbacks.
- **Prisma `partialIndexes`.** Prisma 7.9 supports native partial unique indexes only
  behind that preview flag. The `AssetAssignment_open_per_asset` index is hand-written raw
  SQL instead. Revisit if the flag goes stable.

## Piece 6 — Sales sub-modules (Sales Hub phase 7)

Settled 2026-09-17. Full write-up: `docs/features/sales-hub-revision.md` section 28.

The sales module is 71 files in one flat folder; `sales.controller.ts` (531 lines) and
`sales.validators.ts` (452) have grown with every phase because they belong to no feature.
The client has 26 components in one folder, four of them over 900 lines. Phase 7 moves the
existing code into per-feature folders and deletes those two shared files by splitting them
per folder.

Phase 6 does not do this work. It only establishes the pattern in `modules/sales/funnel/`
and `components/sales/funnel/`, so phase 7 has a template to copy rather than a shape to
invent.

Moves only, one folder per commit, the suite run after each, and no API path changes. Read
section 28 for the folder map and the rules before starting.

**Status: DONE and merged 2026-09-21** (PRs #56 server, #57 client, #58 the `__all__` fix; main @
`b9253b7`). Plan: `docs/superpowers/plans/2026-09-20-sales-hub-phase-7.md`; evidence:
`docs/testing/sales-hub-phase-7.tdd.md`; gate scripts: `docs/superpowers/tools/sales-phase7/`.

- Server: ten per-feature folders under `modules/sales/`; `sales.controller.ts` and
  `sales.validators.ts` deleted; the module root keeps nine shared files (`sales.margin` stays and
  `sales.primitives` is new); `minutes.waiting` lives in `meetings/`; the phase-named route tests
  moved into their folders. Merged main: 201 files / 3361 tests, 80 routes identical, none shadowed.
- Client: nine component folders (incl. a new `settings/`), and `lib/api/sales.ts` split into
  `lib/api/sales/<feature>.ts` (`salesKeys` moved whole, not split). `tsc` and `eslint` clean.
  Checked in a browser as a Sales User and a Sales Admin (read-only).
- **Dropped (owner decision):** splitting the four components over 900 lines (`minutes-editor`,
  `weekly-page`, `account-detail`, `opportunity-detail`). Do not propose it again unless a concrete
  problem with one of those files comes up.
- Known leftovers: one opportunity test sits in `tasks/task.routes.test.ts`; no `dashboard/` or
  `weekly/` route test; `server/` has no ESLint config. Nothing that writes was exercised in a browser.

## Piece 7 — Performance optimization

Written up in full in `docs/performance/optimization-plan.md` (2026-09-17). Investigation
only; no code has been changed.

Twenty-two findings across the client, the API, the database and the infrastructure, each
naming the file and line that proves it. Eight phases, verification gates, and a list of
things that must **not** be optimized yet.

The headline: **nothing is instrumented**. There is no request timing, no Prisma query log,
no p95, no bundle sizes. So the plan ranks findings by mechanism, not by measured
milliseconds, and Phase 1 exists to replace that ranking with a measured one.

The single most important unknown is the Heroku → Supabase round-trip time. A code comment
in `server/src/config/prisma.ts` records 120-250 ms per query, but that was measured from a
laptop in Dhaka, not from the dyno. One page makes up to 15 database round trips, so that
one number decides how much of the rest of the plan is worth doing.

The first five, in order: measure that round trip; turn on response compression (there is
none); give TanStack Query a `staleTime` (162 queries currently refetch on every mount);
stop the sidebar refetching the whole dashboard on every page; and move the payroll
monthly summary out of its transaction, which is an availability bug rather than a slow
path — a pool of five, a transaction holding one connection and reaching for a second.

## Repo hazard worth knowing

Local `main` tracks **`reza/main`** (`rezaulrht/hr`), not **`origin/main`**
(`byteSpate/HR-MNG-V1`), and the two have diverged — `git pull` on `main` is a no-op that
leaves it behind the real repo. Branch new work from `origin/main` explicitly, or repoint
the upstream. There is also a `heroku` remote, so the multi-remote setup may be deliberate.

## Sales permissions
- 2026-10-05: Phase 1 built on branch `feat/sales-permissions` (not merged). The migration file is written but not applied. Phase 2 plan: `docs/superpowers/plans/2026-10-05-sales-permissions-phase-2.md`. Start it only after Phase 1 is merged.
