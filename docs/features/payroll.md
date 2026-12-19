# Payroll

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> **Every number in this document is taken from a passing test**, not invented. The BDT worked example comes from `payroll.calc.test.ts`; the USD one from `payroll.money.test.ts`. If the code changes, those tests fail before this document goes stale.
>
> Companion documents: [attendance.md](attendance.md) (supplies the monthly summary payroll divides by), [leave.md](leave.md) (unpaid leave is the deduction) and [employee.md](employee.md) (supplies the salary structure and bank details).

---

## Start here: one payslip, end to end

Before any of the machinery, here is the whole module in one worked example. These are the seed's real numbers and the test's real assertions.

**Setup.** Aisha is on the seeded *Standard (BDT)* structure and was paid for **July 2026** (31 calendar days, 26 working days). She was absent 1 day, took 2 days of unpaid leave, and had one approved 1,200 BDT travel claim.

```text
STRUCTURE — Standard (BDT), basic 50,000
  EARNINGS                                    DEDUCTIONS
    House rent   50% of basic                   Provident fund  10% of basic
    Medical      3,000 fixed                    Income tax      2,500 fixed
    Conveyance   2,000 fixed

STEP 1 — earnings at a FULL month
    Basic                                50,000.00
    House rent      50% × 50,000    =    25,000.00
    Medical                              3,000.00
    Conveyance                           2,000.00
                                       ───────────
    grossFull                            80,000.00

STEP 2 — loss of pay
    lopDays     = absent 1 + unpaid leave 2   =  3.00
    payableDays = 31 − 3                      = 28.00
        ↑ the denominator is CALENDAR days (31), not working days (26).
          A monthly salary covers the whole month including its Fridays,
          so one unpaid day costs 1/31 of a month, not 1/22.

STEP 3 — pro-rate the EARNINGS side only
    grossPay = 80,000.00 × 28 / 31       =    72,258.06

STEP 4 — deductions at a FULL month, NOT pro-rated
    Provident fund  10% × 50,000    =     5,000.00
        ↑ 10% of the FULL basic, not the pro-rated one
    Income tax                            2,500.00
                                       ───────────
    totalDeductions                       7,500.00

STEP 5 — net
    netPay = 72,258.06 − 7,500.00        =    64,758.06

STEP 6 — reimbursement, OUTSIDE gross
    reimbursements                            1,200.00
    netPayable = 64,758.06 + 1,200.00    =    65,958.06   ← what the bank pays
```

Three things in that example are deliberate policy choices, not arithmetic, and they are the three things people query most:

| What surprises people | Why it is that way |
| --- | --- |
| The denominator is 31, not 26 | A monthly salary covers the whole month, Fridays included. Dividing by working days would make a day of unpaid leave cost 1/22 of a month instead of 1/31 — about 40% more. |
| PF is charged on the **full** 50,000, not the pro-rated basic | A provident-fund contribution is defined on the salary. Pro-rating it would mean somebody who took three days of unpaid leave quietly contributes less to their own retirement. |
| The 1,200 reimbursement sits outside gross | A reimbursement returns money the employee already spent. It is not wages — so not pro-rated by attendance, not in the §119 leave-pay base, not in the §2(10) gratuity base, and not taxable if a tax engine ever arrives. |

And one line exists purely so the document reconciles: because the earnings lines above show a full month (80,000) while `grossPay` is pro-rated (72,258.06), the breakdown appends an explicit **"Loss of pay (3.00 of 31 days) − 7,741.94"** line. Without it the payslip shows earnings summing to 80,000 above a gross of 72,258.06 and invites exactly one question.

---

## Overview

The Payroll module turns **an approved month of attendance into money in a bank account**, and keeps a permanent, reproducible record of how it got there.

It covers eight capabilities:

1. **Salary structures** — named pay bands with a basic and optional earning/deduction components, owned by Finance.
2. **Exchange rates** — dated USD→BDT rates, resolved as at month-end.
3. **Preflight** — five blockers that must all clear before a month can be processed.
4. **The run lifecycle** — `DRAFT → SUBMITTED → APPROVED → DISBURSED`, with four distinct actors.
5. **Payslip computation** — the pure gross-to-net engine shown above.
6. **Adjustments** — one-off bonuses and recoveries, created by HR, paid by Finance.
7. **Bank file export** — per-currency BEFTN CSV with a completeness manifest.
8. **Payslip delivery** — cached PDFs and emailed payslips.

Four architectural facts matter more than the rest:

**`computePayslip` is the module; everything else is plumbing.** It is pure — no Prisma, no Express, **and no currency**. One employee has exactly one payment currency, so no payslip ever needs mixed-currency addition.

**Money is exact decimal, never float.** `0.1 + 0.2 !== 0.3` is not a curiosity in payroll: sum 500 payslips with floats and the bank file total disagrees with the run total by a few paisa, and somebody spends a day finding out why. `payroll.money.ts` is the only file touching `Prisma.Decimal` directly, and money leaves the process as a **string** — a JSON number would be a float again.

**A payslip is a frozen snapshot, not a view.** It stores its own basic, its own lines, its own totals, its own attendance inputs and its own FX rate. Nothing points a payslip at a `SalaryStructure`. This is what makes a paid month reproducible after the structure is edited, the rate changes, or a holiday is gazetted retroactively.

**Rounding happens once per line and once per total**, and every total is a sum of already-rounded lines — never a rounded sum of unrounded ones. The alternative is the single most-reported payroll bug and the least defensible: a document whose visible lines do not add up to its own total.

---

## Business Objective

**The problem.** Payroll is the one module where a bug is money that has left the building. It sits downstream of three other modules — attendance decides the payable days, leave decides which absences cost money, employee supplies the pay band and the bank details — so an error anywhere upstream arrives here as a wrong number on a document somebody signs. And unlike every other module, its output is irreversible: there is no un-disburse.

**What this module solves:**

| Business problem | How the module addresses it |
| --- | --- |
| Paying a month twice | `@@unique([month, year])` on `PayrollRun` — *"the most important line in this file"* |
| One person moving money alone | Four transitions, four actors; the approver's user id must differ from the submitter's |
| Paying on unreviewed attendance | Preflight blocker 2 names every employee with pending days |
| Silently paying a USD employee 122× too little | `resolveRateOrThrow` **throws** rather than defaulting to a rate of 1.0 |
| A payslip that doesn't add up | Round once per line, sum already-rounded lines, and show pro-ration as its own line |
| A paid month becoming unexplainable | Every figure frozen into the payslip, including the attendance inputs and the FX rate |
| A bank file that looks complete but omits everyone paid in USD | Every export carries a manifest of what it excluded, plus a summary asserting row counts equal the payslip count |
| A batch rejected by the bank for three bad rows | Validate the whole batch before emitting any of it |
| Half-processed runs after a crash | `process` is an idempotent rebuild inside one transaction |
| A festival bonus accidentally paid every month | Bonuses are `PayrollAdjustment` rows scoped to one month, not salary components |
| Finance approving its own inputs | HR creates adjustments; Finance cannot |
| An unexplained line on someone's pay | `reason` is mandatory on every adjustment |

---

## Functional Requirements

### Salary structures

| # | Requirement | Source |
| --- | --- | --- |
| FR-1 | Finance and Super Admin create, edit and delete structures; HR reads only | `FINANCE_ROLES`, `READ_ROLES` |
| FR-2 | A structure has a name (unique), a currency, a positive basic, an active flag and zero or more components | `salaryStructureBody` |
| FR-3 | **A structure with no components is valid and complete** — it simply pays `basic` | `components.default([])` |
| FR-4 | Component codes must be unique within a structure | schema refine + `@@unique` |
| FR-5 | A `PERCENT_OF_BASIC` value must be > 0 and ≤ 100; a `FIXED` value must be ≥ 0 | `componentBody` refine |
| FR-6 | Currency is **immutable** after creation (`409`) | `updateSalaryStructure:216` |
| FR-7 | A structure cannot be deactivated while employees are assigned (`409`) | `updateSalaryStructure:223` |
| FR-8 | A structure cannot be deleted while employees are assigned (`409`) | `deleteSalaryStructure:288` |
| FR-9 | Deleting is a **hard delete**, safe because payslips hold no reference to a structure | `deleteSalaryStructure` doc |
| FR-10 | Updates replace components wholesale rather than diffing | `updateSalaryStructure:239` |
| FR-11 | Every structure write is audited with the full before/after structure | `serializeStructure` |
| FR-12 | `countsAsWages` marks a component for the §119 leave-pay and §2(10) gratuity bases | `SalaryComponent` |

### Exchange rates

| # | Requirement | Source |
| --- | --- | --- |
| FR-13 | Rates are stored in one canonical direction only: base USD, quote BDT | `ExchangeRate` |
| FR-14 | `pickRate` returns the latest rate effective **on or before** the date, ties broken by newer `createdAt` | `pickRate` |
| FR-15 | A missing rate **throws a 409** — never defaults to 1.0 | `resolveRateOrThrow` |
| FR-16 | BDT→BDT returns exactly 1 without touching the database | `resolveRateOrThrow:52` |
| FR-17 | Rates are unique on `(base, quote, effectiveFrom)` | schema |
| FR-18 | Editing a rate row cannot corrupt history — every document freezes the value it used | `updateExchangeRate` doc |
| FR-19 | Rates are serialised at **6dp**, not 2 — a rate is a ratio, not money | `serializeRate` |
| FR-20 | Reading rates is open to **any authenticated role**, because an employee's payslip quotes the rate | `leave.routes`-style comment at `payroll.routes.ts:43` |

### Preflight

| # | Blocker | Condition | Source |
| --- | --- | --- | --- |
| FR-21 | `MONTH_NOT_OVER` | Office-local today is on or before month-end | `preflight:131` |
| FR-22 | `UNAPPROVED_ATTENDANCE` | Any employee has `pendingApproval > 0` | `preflight:144` |
| FR-23 | `MISSING_SALARY_STRUCTURE` | Any roster employee has no structure | `preflight:159` |
| FR-24 | `MISSING_EXCHANGE_RATE` | No rate covers month-end for a non-BDT currency in the roster | `preflight:177` |
| FR-25 | `NEGATIVE_NET_PAY` | Any payslip would compute a negative `netPay` | `preflight:215` |
| FR-26 | Preflight **returns a report and never throws**, so the UI renders a checklist | `preflight` doc |
| FR-27 | Blocker 5 runs **only when 1–4 are clear**, or it would report nonsense | `preflight:215` |
| FR-28 | Blockers name affected employees — *"a gate that says 'cannot process' gets worked around, one that names who gets cleared"* | `PreflightBlockerEmployee` |
| FR-29 | `assertProcessable` is the throwing wrapper `processRun` gates on, carrying the blockers in the error details | `assertProcessable` |
| FR-30 | The roster is `ACTIVE`/`ON_LEAVE` employees who joined on or before month-end — leavers' money is the settlement's | `loadPayrollRoster` |

### Run lifecycle

| # | Requirement | Source |
| --- | --- | --- |
| FR-31 | Exactly one run per `(month, year)` — a second is a `409` | `@@unique([month, year])` |
| FR-32 | A run cannot be created for a month that has not started | `createRun:381` |
| FR-33 | `process` is legal only from `DRAFT` | `requireStatus` |
| FR-34 | `process` is **idempotent**: it deletes the run's payslips, releases every adjustment and claim, and rebuilds | `processRun` doc |
| FR-35 | Deleting payslips releases adjustments and claims automatically via `ON DELETE SET NULL` | `processRun:478` |
| FR-36 | `process` resolves the USD rate **once** for the whole run, at month-end | `processRun:476` |
| FR-37 | Payslip numbers come from `IdCounter` key `PAY`, formatted `BS-PAY-000123` | `processRun:573` |
| FR-38 | `submit` requires the run to have been processed | `submitRun:658` |
| FR-39 | `approve` is **Super Admin only**, and the approver must differ from the submitter (`403`) | `approveRun:697` |
| FR-40 | `approve` emits one `payslip.published` event per payslip — the moment it becomes visible to its owner | `approveRun:726` |
| FR-41 | `reject` returns the run to **`DRAFT`**, not a terminal state, and requires a note | `rejectRun` |
| FR-42 | `disburse` is terminal — there is no un-disburse | `disburseRun` doc |
| FR-43 | `disburse` records the rate at disbursement if the run used a foreign one — reported, not posted | `disburseRun:791` |
| FR-44 | `disburse` sweeps the run's claims to `REIMBURSED` | `sweepClaimsReimbursed` |
| FR-45 | An `APPROVED` or `DISBURSED` month is locked against holiday edits, leave approvals, attendance corrections and rejections, adjustments and exit-detail changes. Leave or attendance found wrong later is settled by hand with an adjustment in the next payroll. Each of those holds its month open until it is saved, and approval waits for them | `holdOpenMonths`, `lockPayrollMonths` |
| FR-45a | Every run action locks the run and reads it again inside its transaction. When two people act at once, one succeeds and the other gets `409` with no effects | `lockRun` |
| FR-45b | `approve` and `reject` must send the `submittedAt` the approver saw. A missing or older one gets `409`, so an old tab cannot decide a run that was sent again | `requireReviewed` |

### Payslip computation

| # | Requirement | Source |
| --- | --- | --- |
| FR-46 | Earnings resolve at a full month; percentages use the full basic | `resolveComponent` |
| FR-47 | `lopDays = absent + onUnpaidLeave` — paid leave never deducts | `computePayslip:85` |
| FR-48 | The pro-ration denominator is **calendarDays**, not workingDays | `computePayslip:86` |
| FR-49 | Only the earnings side is pro-rated | `computePayslip:90` |
| FR-50 | Deductions are **not** pro-rated, and percentages use the full basic | `computePayslip:93` |
| FR-51 | Earning adjustments land **after** pro-ration | `computePayslip:108` |
| FR-52 | `netPay` may be **negative** and is returned rather than clamped — the caller rejects it | `computePayslip:126` |
| FR-53 | Reimbursements sit outside `grossPay`; `netPayable = netPay + reimbursements` | `computePayslip:130` |
| FR-54 | A `LOP_ADJUSTMENT` line is appended whenever pro-ration occurred, so the lines reconcile | `computePayslip:143` |
| FR-55 | Lines are ordered basic first, then components by `sortOrder`, ties by `code` | `byDisplayOrder` |
| FR-56 | Every money field in a breakdown is a **2dp string**, never a number | `toMoneyString`, `payroll.types.ts` |
| FR-57 | Attendance inputs are frozen into the breakdown, including the paid/unpaid split | `PayslipAttendance` |
| FR-58 | Each `*Bdt` total is converted from its own native figure, never derived from the other BDT columns | `bdtTotal` doc |
| FR-59 | An adjustment in a different currency from the employee's is converted at the run's frozen rate | `convertBetween` |
| FR-60 | A reimbursement keeps its **own spend-date rate**, frozen at claim approval — not the run's | `processRun:546` |

### Adjustments

| # | Requirement | Source |
| --- | --- | --- |
| FR-61 | **HR creates adjustments; Finance cannot** | `HR_ROLES` at `payroll.routes.ts:112` |
| FR-62 | Finance, Super Admin and HR can all read them | `READ_ROLES` |
| FR-63 | A `reason` is mandatory | `adjustmentBody` |
| FR-64 | An adjustment is scoped to one `(employee, month, year)` | `PayrollAdjustment` |
| FR-65 | Creating or deleting is refused in a locked month (`409`) | `assertMonthNotLocked` |
| FR-66 | An adjustment already consumed by a payslip cannot be deleted — reprocess to release it first | `deleteAdjustment:965` |
| FR-67 | An adjustment may be denominated in a different currency from the employee's pay | `PayrollAdjustment.currency` |

### Bank file

| # | Requirement | Source |
| --- | --- | --- |
| FR-68 | Export is per-currency; BEFTN is domestic and BDT-only | `isDomesticBeftn` |
| FR-69 | Export is refused for a run that is not `APPROVED` or `DISBURSED` (`409`) | `loadRunForExport:128` |
| FR-70 | A `DISBURSED` run can still be re-exported | test |
| FR-71 | **Validate the whole batch before emitting any of it** — one malformed beneficiary produces no file | `buildBankFile:143` |
| FR-72 | A blank routing number counts as missing, not present | `?.trim()` |
| FR-73 | Every response carries a manifest naming excluded currencies and their row counts | `BankFileManifest` |
| FR-74 | `bankFileSummary` asserts `totalRows === payslipCount` and reports `complete` | `bankFileSummary` |
| FR-75 | CSV follows RFC 4180 quoting | `csvCell` |
| FR-76 | The export route is `GET` — a pure read producing a file, so re-downloading works | `payroll.routes.ts:83` |

### Payslip access and delivery

| # | Requirement | Source |
| --- | --- | --- |
| FR-77 | Staff see a payslip only once its run is `APPROVED` or `DISBURSED` | `visibleRunFilter` |
| FR-78 | HR, Finance and Super Admin see drafts, because working the draft is their job | `PAYROLL_ADMIN_ROLES` |
| FR-79 | A staff member's own draft payslip returns **404, not 403** — they are entitled to it, it just does not exist yet as far as they are concerned | `getPayslip:894` |
| FR-80 | **A manager cannot see their reports' payslips** — diverging from leave and attendance | `getEmployeePayslips` doc |
| FR-81 | PDFs are **never rendered during `process`** — they are rendered on first request and cached | `payroll.pdf.ts` header |
| FR-82 | One lazily-launched browser is reused across renders | `getBrowser` |
| FR-83 | PDFs are stored as Cloudinary `authenticated` assets under a hashed key | `payroll.storage.ts` |
| FR-84 | Payslip emails carry the PDF; with no SMTP configured they log to console | `payroll.mailer.ts` |
| FR-85 | A bulk email records the last failure per payslip rather than failing all-or-nothing | `Payslip.emailError` |
| FR-86 | **No figures appear in any payroll event** — "Your June payslip is ready", never the amount | `payroll.events.ts` header |

---

## User Flow

### A. Finance — running a month

1. Opens **Payroll** (`/finance/payroll`). Sees every run with month, payslip count, net payable in BDT and status.
2. Clicks **Open a run for July 2026**. A `DRAFT` run is created — one per month, and a second attempt is a `409`.
3. The run detail page leads with the **preflight checklist**. Each open blocker names the people responsible:

```text
✗ MONTH_NOT_OVER          July 2026 has not finished yet
✗ UNAPPROVED_ATTENDANCE   3 employee(s) have unapproved attendance
                            Rahim Uddin    BS-EMP-00007   2 day(s) pending approval
                            Nusrat Jahan   BS-EMP-00012   1 day(s) pending approval
                            Karim Ali      BS-EMP-00019   5 day(s) pending approval
✗ MISSING_SALARY_STRUCTURE 1 employee(s) have no salary structure assigned
                            Tanvir Hasan   BS-EMP-00023   No salary structure
```

4. Finance chases HR and the managers. Once every blocker clears, **Process** becomes available.
5. Processing computes every payslip in one transaction. Reprocessing is normal and safe — HR adds a missing bonus, a manager finally approves a stuck record, someone fixes a rate — and each reprocess is a clean rebuild.
6. **Submit** hands the run to the Super Admin. Finance cannot approve it.

### B. Super Admin — approving

1. A `WARNING`-severity event — *"July 2026 payroll submitted for approval"* — appears on their dashboard.
2. They open the run, review the payslips, and click **Approve**. If they were also the submitter, they get `403 "You submitted this run and cannot also approve it"`. On a one-person deployment holding both roles that is the control working, not a bug.
3. Approving publishes every payslip: each employee gets a `payslip.published` event, and their payslip becomes visible for the first time.
4. If something is wrong they **Reject** with a mandatory note. The run returns to `DRAFT` — not a terminal `REJECTED` — because the month still has to be paid and `process` is an idempotent rebuild precisely so the cause can be fixed and the run resubmitted.

### C. Finance — paying

1. Downloads the **bank file** per currency. The response carries a manifest:

```text
manifest: { currency: "BDT", rows: 41, totalNative: "2,847,305.12",
            excluded: [{ currency: "USD", rows: 3 }] }
```

2. The **summary** endpoint asserts the identity that matters:

```text
payslipCount: 44,  totalRows: 44,  complete: true
  BDT   41 rows   2,847,305.12
  USD    3 rows       8,805.30  (1,078,649.25 BDT)
```

If `complete` were false, some payslip belongs to no file and that person does not get paid.

3. If anyone is missing bank details the export refuses **entirely** and names them — the bank rejects a batch as a whole, so a partial file is worse than useless because it looks like success.
4. After the transfer, **Disburse**. Terminal. Approved expense claims on those payslips flip to `REIMBURSED`, and the month locks.

### D. HR — adding a festival bonus

1. Opens the **Adjustments** panel on the payroll page.
2. Creates: employee, month, kind `EARNING`, code `FESTIVAL_BONUS`, label "Eid bonus", 50,000 BDT, and a mandatory reason.
3. Finance reprocesses the run; the bonus lands on the payslip **after** pro-ration — an illness in March must not reduce the Eid bonus.
4. HR cannot process, submit, approve or disburse. Finance cannot create the adjustment. That split is what stops Finance approving its own inputs.

### E. Employee — reading a payslip

1. Opens **Payroll** (`/employee/payroll`). Sees only their own payslips, and only from `APPROVED` or `DISBURSED` runs.
2. Opens one: earnings, deductions, adjustments, reimbursements and the frozen attendance figures, with the loss-of-pay line making the arithmetic visible.
3. Downloads the PDF. The first request renders it (0.5–2s) and caches it; later requests serve the cached copy.
4. A USD-paid employee also sees the frozen rate and the BDT equivalent. They can check that rate against `GET /exchange-rates`, which is open to every authenticated role precisely because *a figure they cannot check is a figure they will dispute*.

---

## System Flow

### Processing a run

```text
POST /api/payroll/runs/:id/process
  → requireRole(FINANCE_OFFICER, SUPER_ADMIN)
  → run must be DRAFT                                        else 409
  → TRANSACTION
        assertProcessable(month, year)          ← all five blockers, else 409
        roster   = loadPayrollRoster(...) filtered to those WITH a structure
        needsUsd = any structure is non-BDT
        usdRate  = needsUsd ? resolveRateOrThrow("USD", monthEnd) : null
                   ↑ ONE rate for the whole run, resolved at month-end

        payslip.deleteMany({ payrollRunId })
                   ↑ releases every PayrollAdjustment and ExpenseClaim that
                     pointed at them — both FKs are ON DELETE SET NULL

        summaries = getMonthlySummary(SYSTEM_ACTOR, month, year)   ← attendance
        adjustments = unconsumed ones for this month
        claims      = APPROVED, payslipId null AND settlementId null
                   ↑ a claim already on a settlement must never also be
                     swept onto a payslip

        for each roster employee:
            rate  = structure.currency === BDT ? 1 : usdRate
            result = computePayslip({ basic, components, adjustments,
                                      reimbursements, calendarDays,
                                      workingDays, present, absent,
                                      onPaidLeave, onUnpaidLeave })
            payslipNo = BS-PAY-{IdCounter("PAY")++ padded to 6}
            Payslip.create { …native totals…,
                             fxRateToBdt: rate,
                             grossPayBdt        = bdtTotal(grossPay, rate),
                             totalDeductionsBdt = bdtTotal(totalDeductions, rate),
                             netPayBdt          = bdtTotal(netPay, rate),
                             netPayableBdt      = bdtTotal(netPayable, rate),
                             breakdown: {…frozen document…} }
            mark this employee's adjustments and claims as consumed

        PayrollRun.update { fxRateToBdt, processedBy, processedAt }
        writeAudit(PROCESS) ; emitEvent(processed)
    COMMIT
```

### The lifecycle state machine

```text
                    ┌──────────────────────────────────────┐
                    │                                      │
                    ▼                                      │ reject (note required,
   create      ┌─────────┐   process    ┌─────────┐        │  Super Admin only)
  ───────────► │  DRAFT  │ ───────────► │  DRAFT  │        │
               │         │  (rebuild)   │processed│        │
               └─────────┘              └────┬────┘        │
                                             │ submit      │
                                        (Finance)          │
                                             ▼             │
                                       ┌───────────┐───────┘
                                       │ SUBMITTED │
                                       └─────┬─────┘
                                             │ approve  (Super Admin,
                                             │           ≠ submitter)
                                             ▼
                                       ┌───────────┐   ← payslips become visible
                                       │ APPROVED  │   ← month LOCKS
                                       └─────┬─────┘   ← bank file unlocks
                                             │ disburse (Finance)
                                             ▼
                                       ┌───────────┐
                                       │ DISBURSED │   terminal — no un-disburse
                                       └───────────┘
```

Four transitions, four actors, four `*By` / `*At` column pairs. One overwritable `processedBy` slot could not answer *"who approved this?"* once somebody had also disbursed it.

---

## Features

### 1. The calculation engine

Seven ordered steps, shown with the worked example above. The ordering is the design:

| Step | What | Why here |
| --- | --- | --- |
| 1 | Earnings at a full month | Percentages need the undiminished basic |
| 2 | Loss of pay | `absent + onUnpaidLeave` only |
| 3 | Pro-rate earnings | Over calendar days |
| 4 | Deductions at a full month | Deliberately after, and deliberately not pro-rated |
| 5 | Adjustments | Earnings ones land after pro-ration |
| 6 | Totals | Sums of already-rounded lines |
| 7 | Reimbursements | Outside gross entirely |

**Worked variant — a month of unpaid leave.** All 31 days unpaid, same structure:

```text
grossPay        = 80,000 × 0/31   =        0.00
totalDeductions = 5,000 + 2,500   =    7,500.00
netPay          = 0 − 7,500       =   −7,500.00   ← NEGATIVE, returned as-is
```

The engine does **not** clamp that to zero. Clamping would hide a real data error — a percentage entered as 50 instead of 5 — while quietly not deducting. Preflight blocker 5 catches it and names the employee before anything is written.

**Worked variant — February vs July.** The month length is the denominator, so the same one day of unpaid leave costs different amounts:

```text
July  (31 days):  80,000 × 30/31 = 77,419.35   → one day costs 2,580.65
Feb   (28 days):  80,000 × 27/28 = 77,142.86   → one day costs 2,857.14
```

That is correct: a monthly salary buys a month, and February's days are worth more.

### 2. Exact decimal money

`payroll.money.ts` is the only file touching `Prisma.Decimal` directly. Its rules:

- **`round2` is half-up**, and rounds a negative *away* from zero (−2.005 → −2.01) so a deduction rounds in the same direction as the equivalent earning.
- **`sum([])` is 0, never `NaN`** — a month with no components is legal.
- **Neither `toBdt` nor `fromBdt` rounds.** A conversion is an intermediate step; the caller rounds once at the point it stores or displays.
- **Money leaves the process as a string.** A JSON number would be a float again, handing the client the very error this module exists to avoid.

**The one consequence people try to "fix".** Each `*Bdt` total is converted from its own native figure:

```text
grossPay        0.02 × 122.5 = 2.45   → grossPayBdt        2.45
totalDeductions 0.01 × 122.5 = 1.225  → totalDeductionsBdt 1.23  (half-up)
netPay          0.01 × 122.5 = 1.225  → netPayBdt          1.23  (half-up)

grossPayBdt − totalDeductionsBdt = 2.45 − 1.23 = 1.22
netPayBdt                                      = 1.23   ← differs by 0.01
```

This is reachable at the ordinary 122.5 rate, roughly one two-decimal pair in five. Deriving `netPayBdt` by subtraction would make that one column add up and **break the invariant for every other figure on the payslip, including the one the bank file pays from**. Convert each total; do not reconcile them. A test asserts this explicitly so nobody "fixes" it.

**The USD worked example** (from `payroll.money.test.ts`, rate 122.5):

```text
native            → BDT
grossPay          3,060.00  →  374,850.00
totalDeductions     150.00  →   18,375.00
netPay            2,910.00  →  356,475.00
netPayable        2,935.10  →  359,549.75
```

### 3. Salary structures

Finance owns them: *a salary structure is a treasury fact, not a benefit decision.* HR assigns employees to them (see [employee.md](employee.md)), so neither role can define a salary and pay it alone.

The seeded structures:

| | Standard (BDT) | Standard (USD) |
| --- | --- | --- |
| Basic | 50,000 | 2,000 |
| House rent | 50% of basic | 50% of basic |
| Medical | 3,000 | 120 |
| Conveyance | 2,000 | 80 |
| Provident fund | −10% of basic | −10% of basic |
| Income tax | −2,500 | −100 |

**FIXED values are in the structure's own currency.** Entering the BDT figures on the USD structure would overpay by roughly 122×, which is the whole reason currency lives on the structure and is immutable after creation.

**A structure with no components is the ordinary case.** A private-sector salary in Bangladesh is normally one negotiated monthly figure; nothing is split into allowances. Such a structure pays `basic` and is complete — the engine already treats gross as basic plus zero earnings, so this needed no change, only the removal of a rule that forbade the simple case. Components remain for workplaces that do split pay: an opt-in, not a tax every structure pays.

**Deletion is a hard delete and that is safe.** A payslip is a frozen snapshot holding its own basic, its own lines and its own totals; nothing in the schema points a payslip at a `SalaryStructure`. So a June payslip stays fully explicable after the structure it was computed from is gone. The guard is the *assignment* count, because Prisma's default for an optional relation is `SetNull` — deleting a structure with people on it would silently un-assign them and surface a month later as preflight blocker 3.

### 4. Exchange rates

Stored in one canonical direction (base USD, quote BDT). Both directions come from the same number and can never disagree.

`pickRate` is deliberately separated from the database read *so the rule that actually decides what somebody gets paid is testable without a mock*. Rates **accumulate rather than being edited in place**, so "the rate in force then" is a question about history and must not be answered with today's row.

**The most expensive available bug, prevented.** A missing rate treated as 1.0 pays a USD-salaried employee about 122 times too little, **on a payslip that looks entirely ordinary**. `resolveRateOrThrow` therefore throws a `409` naming the currency and the date. The only safe handling is to stop.

### 5. Preflight

Five blockers, returned as a report rather than thrown, so the UI renders a checklist rather than a wall.

| Blocker | Catches | Cleared by |
| --- | --- | --- |
| `MONTH_NOT_OVER` | Paying days that have not happened | Waiting |
| `UNAPPROVED_ATTENDANCE` | Paying on unreviewed punches | Managers/HR working the attendance queue |
| `MISSING_SALARY_STRUCTURE` | Nothing to compute from | HR assigning a structure |
| `MISSING_EXCHANGE_RATE` | The 122× underpayment | Finance adding a rate |
| `NEGATIVE_NET_PAY` | Mis-entered percentages, deductions outrunning a heavily-LOP month | Fixing the data |

Blocker 5 **requires computing before deciding whether computing is allowed**, so it runs last and only once 1–4 are clear — otherwise it would report nonsense for an employee missing a structure or a rate rather than the real blocker. It is a structure-and-attendance-only dry run; `processRun` performs the full computation including adjustments and reimbursements.

Blocker 4 resolves with **the same `pickRate` the run itself will use**, so preflight can never disagree with what processing actually does.

### 6. The run lifecycle

**Idempotent processing.** `process` deletes the run's payslips and rebuilds from scratch. Reprocessing is a normal act, not a recovery path. The `ON DELETE SET NULL` foreign keys on `PayrollAdjustment.payslipId` and `ExpenseClaim.payslipId` exist precisely so a reprocess does not have to remember to clear them by hand. Restricting it to `DRAFT` is what stops an approved run being rewritten under the approver.

**Separation of duties.** Finance processes, submits and disburses. Super Admin approves and rejects. HR creates adjustments. Nobody can move money alone.

**Rejection returns to `DRAFT`.** There is no terminal `REJECTED` status, because the month still has to be paid.

**The month lock.** `APPROVED` and `DISBURSED` lock the month against holiday edits, leave approvals, adjustments and exit-detail changes. `DRAFT` and `SUBMITTED` deliberately pass: neither has paid anybody, and a run still being worked is *expected* to be reprocessed.

### 7. Adjustments

**Why a bonus is not a salary component:** a bonus is paid twice a year, a component every month. As a component, a forgotten removal overpays everybody for eleven months.

Each adjustment is scoped to one employee-month, carries a mandatory reason, and may be denominated in a different currency from the employee's pay — HR thinks in BDT, and treating a 500 BDT bonus as 500 USD would be a 122× overpayment.

`payslipId` is the **idempotency guard**: set when a run consumes the adjustment so it cannot be paid twice, and released when the run is reprocessed. An adjustment already on a payslip cannot be deleted — reprocess to release it first, rather than silently orphaning a line that has already been paid.

### 8. Bank file export

**The dangerous failure here is silence.** A single file filtered to BDT produces a complete-looking export that omits every USD-paid employee, and nothing downstream notices until somebody is not paid. Hence:

- Every response carries a **manifest** naming excluded currencies and their row counts.
- `bankFileSummary` asserts **`totalRows === payslipCount`** and reports a `complete` flag.
- **Validate-then-emit, never partially.** A BEFTN file is submitted as a batch, so a file with three malformed beneficiaries is rejected *as a file*. Emitting one is worse than useless because it looks like success.
- A blank routing number counts as missing. The schema comment on `bankRoutingNumber` is explicit: the export refuses to emit for anyone missing it rather than producing a file the bank rejects wholesale.
- RFC 4180 quoting, because a beneficiary name containing a comma would shift every later column by one.

### 9. PDFs and email

**Rendering never happens during `process`.** 500 payslips inside that request is a multi-minute HTTP call any proxy will time out, and a half-rendered run if it dies. `process` computes numbers only; PDFs render on first request and cache.

One lazily-launched Puppeteer browser is reused — a browser per request exhausts memory under any load. It is never launched at import time or in tests, because a leaked browser handle hangs vitest exactly as a leaked cron handle does.

> **Deployment note (from `CLAUDE.md`):** `CHROME_PATH` must be set as a Heroku config var. The chrome-for-testing buildpack exports only `PATH`; puppeteer reads `CHROME_PATH`, and `PUPPETEER_SKIP_DOWNLOAD=true` means there is no bundled Chromium to fall back on. Without it every PDF render throws.

PDFs are stored as Cloudinary **`authenticated`** assets under a hashed key. This matters more here than for a headshot: a payslip is salary data, and a default Cloudinary upload is a permanently public CDN URL. An unguessable id is not access control.

### 10. Events

**No figures in any payroll event.** *"Your June payslip is ready"*, never the amount. A feed is on screen in an open-plan office and over a shoulder on a train; the number stays behind the authorisation the payslip endpoint already enforces. `payload` carries ids and dates so a later email template has the facts without the feed having leaked them.

Run-level events carry no amounts either, for a different reason: the company's monthly wage bill is not a number that belongs on a dashboard card Finance shares in a standup.

| Stage | Severity | Note |
| --- | --- | --- |
| created | INFO | |
| processed | INFO | Meta is a **count**, not a total |
| submitted | **WARNING** | *Somebody now has to act* — this is what the Super Admin's "Awaiting your approval" card counts |
| approved | SUCCESS | Also emits one `payslip.published` per payslip |
| rejected | WARNING | Meta carries the rejection note |
| disbursed | SUCCESS | |

---

## User Roles & Permissions

| Capability | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | FINANCE_OFFICER | SUPER_ADMIN |
| --- | :-: | :-: | :-: | :-: | :-: |
| Read exchange rates | ✅ | ✅ | ✅ | ✅ | ✅ |
| Write exchange rates | ❌ | ❌ | ❌ | ✅ | ✅ |
| Read salary structures | ❌ | ❌ | ✅ | ✅ | ✅ |
| Write salary structures | ❌ | ❌ | ❌ | ✅ | ✅ |
| List / view runs | ❌ | ❌ | ✅ | ✅ | ✅ |
| View preflight | ❌ | ❌ | ✅ | ✅ | ✅ |
| Create a run | ❌ | ❌ | ❌ | ✅ | ✅ |
| Process a run | ❌ | ❌ | ❌ | ✅ | ✅ |
| Submit a run | ❌ | ❌ | ❌ | ✅ | ✅ |
| **Approve a run** | ❌ | ❌ | ❌ | ❌ | ✅ only |
| **Reject a run** | ❌ | ❌ | ❌ | ❌ | ✅ only |
| Disburse a run | ❌ | ❌ | ❌ | ✅ | ✅ |
| Bank file | ❌ | ❌ | ❌ | ✅ | ✅ |
| Read adjustments | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Create / delete adjustments** | ❌ | ❌ | ✅ | ❌ | ✅ |
| Own payslips | ✅ | ✅ | — | — | — |
| Another's payslips | ❌ | **❌** | ✅ | ✅ | ✅ |
| See draft payslips | ❌ | ❌ | ✅ | ✅ | ✅ |
| Email a run's payslips | ❌ | ❌ | ❌ | ✅ | ✅ |

The three separations that carry the module's integrity:

1. **Finance authors salary structures; HR assigns people to them.** Neither can define a salary and pay it alone.
2. **HR creates adjustments; Finance pays them.** A festival bonus is an HR decision that Finance pays. HR has read-only on payroll precisely so they cannot move money alone — an adjustment still has to survive Finance processing and Super Admin approving. Giving HR the create right is what stops Finance approving its own inputs.
3. **Finance submits; Super Admin approves, and never the same person.** Enforced by user id, not by role.

**A reporting manager cannot see their reports' payslips.** This deliberately diverges from the rule leave and attendance share. The source spec's permission matrix gives managers no payroll access, and *pay is the one place where line-manager visibility is a policy choice rather than an operational need.*

---

## Inputs

### Salary structure (`POST` / `PATCH /salary-structures`)

| Field | Required | Format |
| --- | :-: | --- |
| `name` | ✅ | non-empty, unique |
| `currency` | ✅ | `BDT` \| `USD` — **immutable after creation** |
| `basic` | ✅ | number > 0 |
| `isActive` | ❌ | boolean, default `true` |
| `components` | ❌ | array, **default `[]`** |
| `components[].code` | ✅ | non-empty, unique within the structure |
| `components[].label` | ✅ | non-empty |
| `components[].kind` | ✅ | `EARNING` \| `DEDUCTION` |
| `components[].calc` | ✅ | `FIXED` \| `PERCENT_OF_BASIC` |
| `components[].value` | ✅ | `PERCENT_OF_BASIC`: 0 < v ≤ 100 · `FIXED`: ≥ 0 |
| `components[].sortOrder` | ❌ | integer, default 0 |
| `components[].countsAsWages` | ❌ | boolean, default `true` |

### Exchange rate (`POST` / `PATCH /exchange-rates`)

`{ base: BDT|USD, quote: BDT|USD (≠ base), rate: number > 0, effectiveFrom: YYYY-MM-DD }`

### Run (`POST /runs`)

`{ month: 1–12, year: 2000–2100, notes?: ≤2000 }`

### Reject (`POST /runs/:id/reject`)

`{ note: 1–1000 chars }` — required, so *"why did this come back?"* always has an answer.

### Adjustment (`POST /adjustments`)

| Field | Required | Format |
| --- | :-: | --- |
| `employeeId` | ✅ | must exist |
| `month` / `year` | ✅ | 1–12 / 2000–2100 |
| `kind` | ✅ | `EARNING` \| `DEDUCTION` |
| `code` | ✅ | ≤ 64 chars |
| `label` | ✅ | ≤ 200 chars |
| `currency` | ❌ | default `BDT` |
| `amount` | ✅ | number > 0 |
| `reason` | ✅ | 1–500 chars — **mandatory** |

### Upstream inputs (not user-supplied)

| Source | Supplies |
| --- | --- |
| `getMonthlySummary` (attendance) | `workingDays`, `present`, `absent`, `onPaidLeave`, `onUnpaidLeave`, `pendingApproval` |
| `Employee.salaryStructureId` | Which band |
| `Employee.bank*` | Bank file rows |
| `ExpenseClaim` (APPROVED, unswept) | Reimbursement lines |
| `PayrollAdjustment` (unconsumed) | Adjustment lines |
| `ExchangeRate` | The run's frozen rate |

### Configuration

| Variable | Purpose | When unset |
| --- | --- | --- |
| `CHROME_PATH` | Puppeteer binary on Heroku | **Every PDF render throws** |
| `CLOUDINARY_*` | PDF storage | Storage unavailable |
| `SMTP_HOST` | Payslip email | Logged to console |
| `APP_TIMEZONE` | Office-local month-end for blocker 1 | Defaults to `Asia/Dhaka` |

---

## Outputs

### `PayslipResult` / stored `Payslip`

| Group | Fields |
| --- | --- |
| Frozen attendance | `calendarDays`, `lopDays`, `payableDays` |
| Native money | `currency`, `basic`, `grossFull`, `grossPay`, `totalDeductions`, `netPay`, `reimbursements`, `netPayable` |
| Reporting money | `fxRateToBdt`, `grossPayBdt`, `totalDeductionsBdt`, `netPayBdt`, `netPayableBdt` |
| Document | `breakdown` (Json), `payslipNo`, `pdfUrl`, `emailedAt`, `emailError` |

`breakdown` holds `earnings[]`, `deductions[]`, `adjustments[]`, `reimbursements[]` and `attendance{}` — every money value a **2dp string**.

### `PreflightReport`

`{ month, year, ok, blockers: [{ code, message, employees: [{ employeeId, fullName, employeeCode, detail }] }] }`

### `BankFileResult`

`{ manifest: { runId, month, year, currency, rows, totalNative, totalBdt, excluded[] }, rows[], csv }`

CSV columns: `EmployeeCode, BeneficiaryName, BankName, AccountNumber, RoutingNumber, Amount, Currency, AmountBDT, PayslipNo`.

### `BankFileSummary`

`{ runId, month, year, payslipCount, totalRows, complete, currencies[] }`

### Side effects

| Output | When |
| --- | --- |
| `AuditLog` `PAYROLL_RUN` (`CREATE`/`PROCESS`/`SUBMIT`/`APPROVE`/`REJECT`/`DISBURSE`) | Every transition |
| `AuditLog` `SALARY_STRUCTURE` (`CREATE`/`UPDATE`/`DELETE`) | Structure writes — `before` holds the whole structure, so a deleted band is reconstructable |
| `AuditLog` `EXCHANGE_RATE` (`CREATE`/`UPDATE`) | Rate writes |
| `AuditLog` `ADJUSTMENT` (`CREATE`/`DELETE`) | Adjustment writes, with the reason |
| Events `payroll.run.*` | Six stages, **no figures** |
| Event `payslip.published` × N | On approval |
| `ExpenseClaim.status = REIMBURSED` | On disbursement |

---

## Validation Rules

### Schema-level (Zod)

| Rule | Detail |
| --- | --- |
| `basic` | Coerced number, must be positive |
| Component value | `PERCENT_OF_BASIC`: 0 < v ≤ 100; `FIXED`: ≥ 0 |
| Component codes | Unique within a structure |
| Rate | Positive; `base ≠ quote` |
| Run month/year | 1–12, 2000–2100 |
| Reject note | 1–1000, required |
| Adjustment amount | Positive |
| Adjustment reason | 1–500, required |
| Dates | `YYYY-MM-DD` |

### Business-level

| Rule | Failure |
| --- | --- |
| Structure name unique | `409` |
| Currency immutable | `409` with the reason and the remedy |
| Cannot deactivate a structure with assignees | `409` naming the count |
| Cannot delete a structure with assignees | `409` naming the count |
| Rate unique on `(base, quote, effectiveFrom)` | `409` |
| **No rate covering month-end** | `409` — never a default of 1.0 |
| One run per month | `409` |
| Run month must have started | `400` |
| `process` only from `DRAFT` | `409` |
| All five preflight blockers clear | `409` carrying the blockers |
| `submit` requires `processedAt` | `409` |
| `approve` only from `SUBMITTED` | `409` |
| **Approver ≠ submitter** | `403` |
| `reject` only from `SUBMITTED`, note required | `409` / `400` |
| `disburse` only from `APPROVED` | `409` |
| Bank file only from `APPROVED`/`DISBURSED` | `409` |
| Complete bank details for every beneficiary | `409` naming each and emitting nothing |
| Adjustment employee must exist | `404` |
| Adjustment month not locked | `409` |
| Cannot delete a consumed adjustment | `409` |
| Staff read only their own payslips | `403` |
| Staff cannot read a draft payslip | **`404`**, not `403` |

### Invariants asserted by tests

```text
payableDays + lopDays        === calendarDays
netPay                       === grossPay − totalDeductions
netPayable                   === netPay + reimbursements
Σ(earnings lines) + Σ(earning adjustments)      === grossPay
Σ(deduction lines) + Σ(deduction adjustments)   === totalDeductions
Σ(reimbursement lines)                          === reimbursements
grossPay === grossFull + earningAdjustments      exactly when lopDays is 0
netPayBdt === round2(netPay × rate)              (and likewise for the other three)
bankFile totalRows                              === run payslipCount
```

The fourth is worth restating: earning adjustments live in their own array because the client renders them as a separate section, so the sum that reconciles is the whole earnings side counting each line exactly once. **The point of the invariant is that no figure on the document is orphaned.**

---

## Dependencies

### Modules this one depends on

| Dependency | Used for |
| --- | --- |
| **Attendance** | `getMonthlySummary` — the payroll contract; `monthRange`, `officeToday`, `requireEmployeeForUser` |
| **Leave** (indirectly) | `onUnpaidLeave` in that summary is the deduction |
| **Employee** | `salaryStructureId`, bank details, roster status, joining date |
| **Expense** | `ExpenseClaim` sweep into reimbursements; `sweepClaimsReimbursed` on disburse |
| **Event** | Six run events plus `payslip.published` |
| **Media** | `uploadBuffer` / `signedDocumentUrl` for PDF storage |
| `utils/audit` · `utils/month-lock` · `utils/mailer` · `utils/dates` | Cross-cutting |
| **Puppeteer** | PDF rendering |

### Modules that depend on this one

| Consumer | What it uses |
| --- | --- |
| **Settlement** | `SalaryStructure` components, `computePendingSalary`, the same month lock |
| **Employee** — `setSalaryStructure` | Assigns people to bands Finance authored |
| **Employee** — `employee.insights.ts` | `Payslip.netPayableBdt` for the net-pay chart |
| **Leave** / **Attendance** / **Expense** | `assertMonthNotLocked` reads `PayrollRun.status` |
| **Dashboard** | Payroll card, finance readiness, admin approval queue |

### Database entities

| Table / enum | Role |
| --- | --- |
| `SalaryStructure` | A named pay band. `name` unique; currency immutable |
| `SalaryComponent` | Earning or deduction line. `@@unique([salaryStructureId, code])`; cascades |
| `ExchangeRate` | Dated rate, `Decimal(18,6)`, one canonical direction |
| `PayrollRun` | One per month — `@@unique([month, year])`. Four actor/timestamp pairs |
| `Payslip` | The frozen snapshot. `@@unique([payrollRunId, employeeId])`; `payslipNo` unique |
| `PayrollAdjustment` | One-off money, scoped to an employee-month; `payslipId` is the idempotency guard |
| `IdCounter` (`"PAY"`) | Payslip numbering |
| `AuditLog` | Four entity kinds |
| `PayrollStatus` enum | `DRAFT` \| `SUBMITTED` \| `APPROVED` \| `DISBURSED` |
| `ComponentKind` enum | `EARNING` \| `DEDUCTION` |
| `ComponentCalc` enum | `FIXED` \| `PERCENT_OF_BASIC` |
| `Currency` enum | `BDT` \| `USD` |

Migration: `20260730120000_payroll_management`.

### API endpoints

All mounted at `/api/payroll`. All require authentication.

| Method | Path | Role gate | Purpose |
| --- | --- | --- | --- |
| `GET` | `/exchange-rates` | *any authed* | List rates (open so employees can check their own) |
| `POST` | `/exchange-rates` | Finance, Super Admin | Add a rate |
| `PATCH` | `/exchange-rates/:id` | Finance, Super Admin | Edit a rate |
| `GET` | `/salary-structures` | Finance, Super Admin, HR | List bands |
| `POST` | `/salary-structures` | Finance, Super Admin | Create |
| `PATCH` | `/salary-structures/:id` | Finance, Super Admin | Update (currency immutable) |
| `DELETE` | `/salary-structures/:id` | Finance, Super Admin | Delete (guarded on assignees) |
| `GET` | `/runs` | Finance, Super Admin, HR | List with totals |
| `GET` | `/runs/:id` | Finance, Super Admin, HR | Run + payslips + preflight |
| `GET` | `/runs/:id/preflight` | Finance, Super Admin, HR | The checklist |
| `POST` | `/runs` | Finance, Super Admin | Open a run |
| `POST` | `/runs/:id/process` | Finance, Super Admin | Compute (idempotent) |
| `POST` | `/runs/:id/submit` | Finance, Super Admin | Send for approval |
| `POST` | `/runs/:id/approve` | **Super Admin only** | Approve; publishes payslips |
| `POST` | `/runs/:id/reject` | **Super Admin only** | Return to DRAFT (note required) |
| `POST` | `/runs/:id/disburse` | Finance, Super Admin | Terminal |
| `GET` | `/runs/:id/bank-file` | Finance, Super Admin | Per-currency CSV |
| `GET` | `/runs/:id/bank-file/summary` | Finance, Super Admin | Completeness check |
| `POST` | `/runs/:id/email` | Finance, Super Admin | Email payslips |
| `GET` | `/runs/:id/email-status` | Finance, Super Admin, HR | Send results |
| `GET` | `/payslips/me` | Employee, Manager | Own payslips |
| `GET` | `/payslips/employee/:employeeId` | *any authed* (scoped in service) | Someone's payslips |
| `GET` | `/payslips/:id` | *any authed* (scoped in service) | One payslip |
| `GET` | `/payslips/:id/pdf` | *any authed* (scoped in service) | Cached PDF |
| `GET` | `/adjustments` | Finance, Super Admin, HR | List |
| `POST` | `/adjustments` | **HR, Super Admin** | Create |
| `DELETE` | `/adjustments/:id` | **HR, Super Admin** | Delete if unconsumed |

`/payslips/me` is registered **before** `/payslips/:id`, or Express would match `"me"` as an id.

---

## Edge Cases

### Calculation

| Case | Handling |
| --- | --- |
| A full month of unpaid leave | `grossPay` 0, deductions still charged, `netPay` **negative** and returned as-is; blocker 5 catches it |
| Paid leave for the whole month | Full pay — paid leave never deducts |
| Half a day of unpaid leave | `lopDays` 0.5; `payableDays + lopDays === calendarDays` still holds across the fraction |
| February vs July | Different per-day rate — the month length is the denominator |
| A structure with no components | Pays exactly the negotiated basic; one Basic line, no deduction lines |
| A structure with only deductions | Legal; accepted by the API |
| Zero loss of pay | **No `LOP_ADJUSTMENT` line at all** — it must not appear and silently shave a paisa off a full month |
| A festival bonus in a month with absences | Untouched by pro-ration |
| An adjustment in BDT for a USD-paid employee | Converted at the run's frozen rate |
| A reimbursement claimed in USD | Keeps its **own spend-date rate**, frozen at claim approval, not the run's |
| Rounding to 2dp on a negative | Half-up rounds away from zero, matching the positive case |
| `grossPayBdt − totalDeductionsBdt ≠ netPayBdt` | **Expected**, by up to 0.01. Each total converts independently; a test asserts nobody "fixes" it |

### FX

| Case | Handling |
| --- | --- |
| No rate on or before month-end | `409` naming the currency and date — never a default |
| Several rates, one effective later than month-end | Ignored; the latest eligible one wins |
| A rate effective exactly on the date | Included |
| Two rows tied on `effectiveFrom` | Broken by newer `createdAt`, deterministically — a rule that varied by row order would produce a different payslip on a retry |
| An all-BDT roster | No rate is resolved at all; `run.fxRateToBdt` stays null |
| A rate edited after a run was paid | History is safe — every document froze the value it used |
| The rate moves between approval and disbursement | Recorded as `disbursementFxRateToBdt`, **reported not posted** — there is no ledger for an FX gain to go to |

### Lifecycle

| Case | Handling |
| --- | --- |
| Two runs for one month | `409` — *"two runs for one month is a double payment, not a data-quality problem"* |
| A run for next month | `400` — it has not started |
| A run for the current, in-progress month | **Allowed** to draft; blocker 1 stops processing until it ends |
| Processing on the last day of the month | Blocked — the month has not fully elapsed |
| Reprocessing after adding a bonus | Clean rebuild; the old payslips and their links are released |
| Processing a `SUBMITTED` run | `409` — this is what stops an approved run being rewritten under the approver |
| Submitting without processing | `409` |
| The submitter also being the approver | `403` |
| Rejecting | Back to `DRAFT` with a mandatory note, not a terminal state |
| Disbursing twice | `409` — only legal from `APPROVED` |
| A crash mid-process | The whole thing is one transaction; nothing is half-written |
| An employee joining mid-month | On the roster (joined ≤ month-end); attendance clips their tracked days |
| An employee who left | Excluded — their money is the settlement's |
| A roster employee with no attendance summary | Throws an internal error naming it a bug — the roster is always a subset of the summary population |

### Bank file

| Case | Handling |
| --- | --- |
| A `DRAFT` run | `409` — *"a draft bank file is one somebody pays from by accident"* |
| A `DISBURSED` run | Allowed, so the file can be re-downloaded |
| One beneficiary missing a routing number | `409` naming everyone affected; **nothing is emitted** |
| A blank-string routing number | Treated as missing |
| A mixed BDT/USD run exported as BDT | The USD employees appear in `excluded`, and the summary reports `complete` across both |
| A beneficiary name containing a comma | RFC 4180 quoted |
| An empty run | `bankFileSummary` reports `complete: true` rather than crashing |

### Access

| Case | Handling |
| --- | --- |
| An employee's own payslip on a `DRAFT` run | **`404`** — they are entitled to it, it just does not exist yet as far as they are concerned |
| An employee reading someone else's payslip | `403` |
| A manager reading a direct report's payslip | `403` — deliberately unlike leave and attendance |
| HR reading a draft payslip | Allowed — working the draft is their job |
| An administrative role calling `/payslips/me` | `403` — no employee profile |
| Money in a JSON response | Always a string, never a number |

### Adjustments

| Case | Handling |
| --- | --- |
| Finance creating one | `403` — HR owns this |
| No reason | `400` |
| Created in an approved month | `409` |
| Deleting one already on a payslip | `409` — reprocess to release it first |
| Deleting an unclaimed one in a locked month | `409` |
| A run reprocessed after the adjustment was consumed | `payslipId` is nulled by the cascade; the adjustment is picked up again |

---

## Technical Notes

### Architecture

```text
server/src/modules/payroll/
  payroll.routes.ts       27 routes; three role tiers plus one Super-Admin-only pair
  payroll.controller.ts   Handlers
  payroll.validators.ts   Zod schemas
  payroll.types.ts        PayslipInput/Result, breakdown line shapes (money = string)
  payroll.money.ts        ★ The only file touching Prisma.Decimal
  payroll.calc.ts         ★ computePayslip — pure, no Prisma, no Express, no currency
  payroll.fx.ts           pickRate (pure) + resolveRateOrThrow (DB)
  payroll.preflight.ts    Five blockers + the roster + assertProcessable
  payroll.service.ts      Structures, rates, the run lifecycle, payslip reads, adjustments
  payroll.bankfile.ts     Per-currency CSV, manifest, completeness summary
  payroll.pdf.ts          Puppeteer rendering, cached
  payroll.storage.ts      The storage seam (Cloudinary)
  payroll.mailer.ts       Payslip email
  payroll.events.ts       Six run stages + payslip.published — no figures anywhere
  *.test.ts               Colocated, ~2,700 lines across 10 files
```

### Design decisions worth knowing before changing anything

1. **`computePayslip` is pure and currency-free.** One employee has one payment currency; conversion happens once on the totals outside.
2. **Round once per line, once per total.** Every total is a sum of already-rounded lines.
3. **Convert each `*Bdt` total independently.** Do not reconcile them by subtraction — a test enforces this.
4. **Money leaves as a string.**
5. **The denominator is calendar days.**
6. **Deductions are not pro-rated, and percentages use full basic.** A policy choice, documented as such.
7. **Reimbursements are outside gross** — not wages, in four separate senses.
8. **Negative `netPay` is returned, not clamped.** Blocker 5 rejects it.
9. **A payslip is a frozen snapshot** holding no reference to a structure.
10. **`process` is an idempotent rebuild**, restricted to `DRAFT`.
11. **`resolveRateOrThrow` throws.** Never default a rate.
12. **Preflight returns; `assertProcessable` throws.** The UI gets a checklist, the write path gets a gate.
13. **PDFs never render during `process`.**
14. **Four actors, four column pairs.**
15. **Adjustments are per-month rows, not components.**

### Constants

| Constant | Value | File |
| --- | --- | --- |
| `REPORTING_CURRENCY` | `"BDT"` — deliberately **not** an env var | `payroll.money.ts:20` |
| Rounding mode | `ROUND_HALF_UP` to 2dp | `payroll.money.ts:44` |
| Rate precision | `Decimal(18,6)`, serialised at 6dp | schema, `serializeRate` |
| Money precision | `Decimal(14,2)` | schema |
| Payslip number | `BS-PAY-` + 6 digits | `processRun:578` |
| Preflight blockers | 5 | `PreflightBlockerCode` |

`REPORTING_CURRENCY` is not configurable on purpose: making it settable would imply the four `*Bdt` columns could mean something else, and no migration would fix rows already written under the old meaning.

### Frontend

One `PayrollPage` serves all five role routes and branches three ways: staff get `MyPayslips` only; non-admin non-staff get an access notice; admins get the run list, run detail and adjustments panel.

`RunDetail` (387 lines) carries the preflight panel, the payslip table and the lifecycle buttons. `SalaryStructuresPage` (563 lines) is Finance's structure editor at `/finance/salary-structures` and `/admin/salary-structures`.

Money formatting goes through `lib/money.ts`; the client never does arithmetic on money — it receives strings and displays them.

### Known gaps / limitations (as implemented)

- **No tax engine.** Income tax is a `FIXED` or `PERCENT_OF_BASIC` component someone configures by hand. There is no slab calculation, no TDS, no annual reconciliation.
- **Only two currencies.** `Currency` is `BDT | USD`, and `convertBetween` is explicitly written for that pair. A third currency needs more than an enum value.
- **`countsAsWages` is stored but has no consumer in this module.** It exists for §119 leave pay and the §2(10) gratuity base; settlement reads it, payroll does not.
- **No un-disburse.** Terminal by design.
- **FX gain/loss is reported, not posted** — there is no ledger.
- **No payslip regeneration after approval.** `process` is `DRAFT`-only, so correcting an approved run means a manual adjustment in a later month.
- **BEFTN is the only bank format.** `isDomesticBeftn` exists, but a USD payout has no export path beyond the generic CSV.
- **No SMTP configured in this deployment** — payslip emails appear in `heroku logs` only.
- **Not identifiable from current implementation:** whether arrears across months, mid-month salary revisions, or off-cycle runs are planned. Nothing in the code anticipates them.

---

## Files Reviewed

### Server — the module

- [server/src/modules/payroll/payroll.routes.ts](../../server/src/modules/payroll/payroll.routes.ts) — 27 routes
- [server/src/modules/payroll/payroll.controller.ts](../../server/src/modules/payroll/payroll.controller.ts)
- [server/src/modules/payroll/payroll.validators.ts](../../server/src/modules/payroll/payroll.validators.ts)
- [server/src/modules/payroll/payroll.types.ts](../../server/src/modules/payroll/payroll.types.ts)
- [server/src/modules/payroll/payroll.money.ts](../../server/src/modules/payroll/payroll.money.ts) — exact decimal money
- [server/src/modules/payroll/payroll.calc.ts](../../server/src/modules/payroll/payroll.calc.ts) — **the engine**
- [server/src/modules/payroll/payroll.fx.ts](../../server/src/modules/payroll/payroll.fx.ts)
- [server/src/modules/payroll/payroll.preflight.ts](../../server/src/modules/payroll/payroll.preflight.ts)
- [server/src/modules/payroll/payroll.service.ts](../../server/src/modules/payroll/payroll.service.ts) — 991 lines
- [server/src/modules/payroll/payroll.bankfile.ts](../../server/src/modules/payroll/payroll.bankfile.ts)
- [server/src/modules/payroll/payroll.pdf.ts](../../server/src/modules/payroll/payroll.pdf.ts)
- [server/src/modules/payroll/payroll.storage.ts](../../server/src/modules/payroll/payroll.storage.ts)
- [server/src/modules/payroll/payroll.mailer.ts](../../server/src/modules/payroll/payroll.mailer.ts)
- [server/src/modules/payroll/payroll.events.ts](../../server/src/modules/payroll/payroll.events.ts)

### Server — tests (10 files, ~2,700 lines)

`payroll.adjustments.test.ts` · `payroll.bankfile.test.ts` · **`payroll.calc.test.ts`** (source of the BDT worked example) · `payroll.fx.test.ts` · **`payroll.money.test.ts`** (source of the USD worked example) · `payroll.payslips.test.ts` · `payroll.pdf.test.ts` · `payroll.preflight.test.ts` · `payroll.routes.test.ts` · `payroll.runs.test.ts` · `payroll.storage.test.ts` · `payroll.structures.test.ts`

### Server — cross-cutting

- [server/src/app.ts](../../server/src/app.ts) — mount at `/api/payroll`
- [server/src/utils/month-lock.ts](../../server/src/utils/month-lock.ts) · [audit.ts](../../server/src/utils/audit.ts) · [mailer.ts](../../server/src/utils/mailer.ts) · [dates.ts](../../server/src/utils/dates.ts)
- [server/src/modules/attendance/attendance.summary.ts](../../server/src/modules/attendance/attendance.summary.ts) · [attendance.service.ts](../../server/src/modules/attendance/attendance.service.ts) · [attendance.time.ts](../../server/src/modules/attendance/attendance.time.ts)
- [server/src/modules/expense/expense.sweep.ts](../../server/src/modules/expense/expense.sweep.ts)
- [server/src/modules/media/media.service.ts](../../server/src/modules/media/media.service.ts) · [media.provider.ts](../../server/src/modules/media/media.provider.ts)

### Server — consumers

- [server/src/modules/settlement/settlement.service.ts](../../server/src/modules/settlement/settlement.service.ts)
- [server/src/modules/employee/employee.service.ts](../../server/src/modules/employee/employee.service.ts) — `setSalaryStructure`
- [server/src/modules/employee/employee.insights.ts](../../server/src/modules/employee/employee.insights.ts) — net-pay series
- [server/src/modules/dashboard/](../../server/src/modules/dashboard/) — `dashboard.payroll-card.ts`, `dashboard.finance.ts`, `dashboard.admin.ts`

### Database

- [server/prisma/schema.prisma](../../server/prisma/schema.prisma) — `SalaryStructure` (472–487), `SalaryComponent` (489–509), `ComponentKind` (511–514), `ComponentCalc` (516–519), `PayrollRun` (521–554), `PayrollStatus` (556–561), `Payslip` (563–619), `PayrollAdjustment` (621–…), `ExchangeRate` (450–…)
- [server/prisma/seed.ts](../../server/prisma/seed.ts) — both Standard structures and the 122.5 USD→BDT rate
- Migration: `20260730120000_payroll_management`

### Client

- [client/lib/api/payroll.ts](../../client/lib/api/payroll.ts) · [payroll-types.ts](../../client/lib/api/payroll-types.ts)
- [client/components/payroll/payroll-page.tsx](../../client/components/payroll/payroll-page.tsx)
- [client/components/payroll/run-detail.tsx](../../client/components/payroll/run-detail.tsx)
- [client/components/payroll/preflight-panel.tsx](../../client/components/payroll/preflight-panel.tsx)
- [client/components/payroll/salary-structures-page.tsx](../../client/components/payroll/salary-structures-page.tsx)
- [client/components/payroll/adjustments-panel.tsx](../../client/components/payroll/adjustments-panel.tsx) · [adjustment-dialog.tsx](../../client/components/payroll/adjustment-dialog.tsx)
- [client/components/payroll/my-payslips.tsx](../../client/components/payroll/my-payslips.tsx) · [payslip-detail.tsx](../../client/components/payroll/payslip-detail.tsx)
- [client/components/payroll/payroll-shared.ts](../../client/components/payroll/payroll-shared.ts)
- [client/components/employees/salary-structure-dialog.tsx](../../client/components/employees/salary-structure-dialog.tsx)
- Route pages: `client/app/(dashboard)/{admin,hr,finance,manager,employee}/payroll/page.tsx`, `{admin,finance}/salary-structures/page.tsx`

### Existing documentation consulted

- [CLAUDE.md](../../CLAUDE.md) — the `CHROME_PATH` deployment requirement
- [docs/features/attendance.md](attendance.md) — the monthly summary contract
- [docs/features/leave.md](leave.md) — paid vs. unpaid leave
- [docs/features/employee.md](employee.md) — structure assignment and bank details
- `docs/superpowers/ROADMAP.md` — the total-spend report is deferred; no payroll-engine work listed
- `docs/HR-Payroll-System-Specification.docx` / `.pdf` — **not parsed** (binary). The code refers to "the spec's worked example"; the numbers in this document come from the tests that encode it, not from the spec itself

---

## Testing Checklist

### The worked example (regression guard)

- [ ] `grossFull` is 80,000.00
- [ ] `lopDays` is 3.00 and `payableDays` 28.00 of 31
- [ ] `grossPay` is 72,258.06
- [ ] `totalDeductions` is 7,500.00 — PF on full basic plus fixed tax
- [ ] `netPay` is 64,758.06
- [ ] `netPayable` is 65,958.06 after the 1,200 reimbursement
- [ ] The USD example converts 3,060.00 / 150.00 / 2,910.00 / 2,935.10 at 122.5 to 374,850.00 / 18,375.00 / 356,475.00 / 359,549.75

### Invariants (across a clean month, an LOP month, adjustments both ways, reimbursements, and February)

- [ ] `payableDays + lopDays === calendarDays`
- [ ] `netPay === grossPay − totalDeductions`
- [ ] `netPayable === netPay + reimbursements`
- [ ] Every earnings-side line sums to `grossPay`
- [ ] Every deductions-side line sums to `totalDeductions`
- [ ] Reimbursement lines sum to the reimbursements total
- [ ] `grossPay === grossFull + earningAdjustments` **exactly** when `lopDays` is 0

### Calculation behaviour

- [ ] Percentage deductions charge on full basic even at 3 LOP days
- [ ] A festival bonus is not reduced by an absence
- [ ] A full month of unpaid leave earns nothing, still owes fixed deductions, and returns a **negative** `netPay`
- [ ] February and July give different per-day rates
- [ ] A month of paid leave pays a full month
- [ ] Half a day of LOP pro-rates correctly and keeps the identity
- [ ] Basic comes first, then components by `sortOrder`
- [ ] The pro-ration line appears when and only when LOP occurred
- [ ] The percentage input is recorded alongside the resolved figure
- [ ] Every money figure is a 2dp string, never a number
- [ ] Attendance inputs are frozen, including the paid/unpaid split
- [ ] A reimbursement keeps its own spend-date rate, not the run's
- [ ] A component-less structure pays exactly the negotiated figure, shows one Basic line, still pro-rates, and still carries reimbursements outside gross

### Money primitives

- [ ] `round2` rounds half up at .005 and a negative away from zero
- [ ] `sum([])` is 0, not `NaN`
- [ ] Summing many small values stays exact — the test that fails on `number`
- [ ] `percentOf` gives exactly 5000.00 for 10% of 50000
- [ ] `prorate` reproduces the worked example exactly
- [ ] `toMoneyString` always emits 2dp and rounds rather than truncating
- [ ] `toBdt` / `fromBdt` round-trip exactly and do **not** round
- [ ] Conversion is the identity at rate 1, so a BDT payslip needs no branch
- [ ] `bdtTotal` converts each total independently rather than reconciling them
- [ ] `REPORTING_CURRENCY` is BDT

### FX

- [ ] `pickRate` picks the latest row effective on or before the date
- [ ] …ignores later rows, includes one effective exactly on the date
- [ ] …returns null for no eligible rows
- [ ] …breaks an `effectiveFrom` tie by newer `createdAt`, deterministically
- [ ] `resolveRateOrThrow` returns exactly 1 for BDT without touching the DB
- [ ] …queries only the canonical direction (base USD, quote BDT)
- [ ] …throws a `409` naming the currency and date rather than defaulting to 1.0

### Preflight

- [ ] A clean month reports `ok: true` with no blockers
- [ ] Blocker 1 fires for a month in progress, **and on the last day of the month itself**
- [ ] …clears the day after month-end
- [ ] Blocker 2 names each employee and their pending count
- [ ] Blocker 3 names employees with no structure
- [ ] Blocker 4 fires for a USD structure with no rate, and clears once one exists
- [ ] …never asks about a currency the roster does not use
- [ ] Blocker 5 fires when fixed deductions exceed a heavily-LOP month
- [ ] …does **not** run while an earlier blocker is open
- [ ] All five report together when all five apply
- [ ] `assertProcessable` resolves on a clean month and throws a `409` carrying the blockers
- [ ] The roster asks only for `ACTIVE`/`ON_LEAVE` and excludes anyone who joined after month-end

### Run lifecycle

- [ ] A second run for the same month returns `409`
- [ ] A run for a month that has not started returns `400`
- [ ] `process` from a non-`DRAFT` status returns `409`
- [ ] `process` deletes prior payslips and rebuilds
- [ ] Reprocessing releases and re-consumes adjustments and claims
- [ ] The USD rate is resolved once for the whole run, at month-end
- [ ] Payslip numbers are sequential `BS-PAY-` + 6 digits
- [ ] `submit` without `processedAt` returns `409`
- [ ] `approve` from a non-`SUBMITTED` status returns `409`
- [ ] The submitter approving their own run returns `403`
- [ ] Approval emits one `payslip.published` per payslip
- [ ] `reject` returns the run to `DRAFT` and requires a note
- [ ] `disburse` only from `APPROVED`, and sweeps claims to `REIMBURSED`
- [ ] `disburse` records the disbursement rate only when the run used a foreign one
- [ ] An `APPROVED` month blocks holiday edits, leave approvals, adjustments and exit edits
- [ ] A `DRAFT` or `SUBMITTED` month does not

### Bank file

- [ ] A `DRAFT` run returns `409`; a `SUBMITTED` one too
- [ ] A `DISBURSED` run can still be exported
- [ ] A missing routing number returns `409` naming the employee
- [ ] A blank routing number counts as missing
- [ ] **Nothing at all is emitted** when one beneficiary is malformed
- [ ] Totals match the payslip sums for the requested currency
- [ ] The manifest names what was excluded
- [ ] A USD employee appears in the USD file and not the BDT one
- [ ] A beneficiary name with a comma is quoted in the CSV
- [ ] `csvCell` quotes commas, newlines, and doubles embedded quotes
- [ ] `bankFileSummary` asserts row counts equal the payslip count
- [ ] …breaks totals down per currency
- [ ] …reports `complete` for an empty run rather than crashing

### Payslip access

- [ ] `/payslips/me` returns `401` with no token and `403` for an administrative role
- [ ] `/payslips/me` routes to the self handler, not to `:id`
- [ ] Staff do not see payslips from unapproved runs
- [ ] HR sees drafts
- [ ] An employee reading someone else gets `403`
- [ ] **A manager reading a direct report gets `403`**
- [ ] An employee's own draft payslip returns **`404`**, not `403`
- [ ] The same payslip returns `200` once the run is approved
- [ ] Money is sent as JSON strings, never numbers

### Structures and adjustments

- [ ] HR creating a structure gets `403`; Finance gets `201`
- [ ] A structure with only deductions is accepted
- [ ] A structure with no components is accepted and the empty array passes through
- [ ] Changing currency returns `409`
- [ ] Deactivating or deleting with assignees returns `409` naming the count
- [ ] Deleting writes an audit row carrying the whole structure
- [ ] Finance creating an adjustment gets `403`
- [ ] An adjustment with no reason gets `400`
- [ ] An adjustment in an approved month gets `409`
- [ ] …succeeds while the run is still a draft
- [ ] The reason is recorded on the audit row
- [ ] Deleting a consumed adjustment gets `409`
- [ ] Deleting an unclaimed one in a locked month gets `409`

### PDF and email

- [ ] Every placeholder in the template is substituted — none left unreplaced
- [ ] Reimbursements render as their own section, not inside earnings
- [ ] The reimbursements section is omitted entirely when there are none
- [ ] An earning adjustment groups with earnings, a deduction one with deductions
- [ ] A BDT payslip shows no FX block
- [ ] A USD payslip shows the frozen rate and the BDT equivalent
- [ ] HTML in a beneficiary name is escaped, not injected
- [ ] A percentage line is labelled with its configured basis
- [ ] `storageKey` is stable per document, differs per document and per kind, and contains no path separators
- [ ] No browser is launched at import time or during tests
- [ ] With `SMTP_HOST` unset, emails log to console
- [ ] A bulk send records per-payslip failures rather than failing wholesale

### UI

- [ ] Staff see only `MyPayslips`, with no run administration
- [ ] A non-admin, non-staff role sees the access notice
- [ ] Finance sees "Open a run for {last month}"
- [ ] The preflight panel lists each blocker with its named employees
- [ ] Lifecycle buttons appear only for the role and status that permit them
- [ ] Approve is absent for Finance
- [ ] The adjustments panel is writable for HR and read-only for Finance
- [ ] Run totals display as formatted BDT strings, never computed client-side
- [ ] A payslip detail shows earnings, deductions, adjustments, reimbursements and the frozen attendance figures
