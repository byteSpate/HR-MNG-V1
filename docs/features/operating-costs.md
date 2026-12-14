# Operating Costs

> **Document status.** Written from the implementation as it stands in this repository (branch `main`, documented 2026-08-07). Every statement below is traceable to a file listed in [Files Reviewed](#files-reviewed). Where the code does not answer a question, the document says **"Not identifiable from current implementation."** rather than guessing.
>
> Companion documents: [asset-register.md](asset-register.md) (the sibling module this one was modelled on, sharing the same import kernel and media patterns), [payroll.md](payroll.md) (where the money helpers and the `Currency` enum come from), [event-logging.md](event-logging.md) (which this module deliberately does **not** write to).

---

## Overview

Operating Costs is the record of **what the company spends to keep the lights on** — rent, electricity, water, internet, cleaning, security, maintenance. It is the overhead ledger that sits beside payroll (what you pay people), expenses (what you reimburse people) and the asset register (what you own).

Three models, in increasing concreteness:

```text
  CostCategory          "Electricity"                      a bucket
       │                                                   (code + name)
       ▼
  CostCommitment        "Office electricity — Banani"       a standing
       │                payee: DPDC, dueDay: 10             arrangement
       │                amount: null (it varies)            (optional!)
       ▼
  OperatingCost         "Electricity — March"               one real bill
                        ৳18,400 · due Mar 10 · PENDING      for one month
```

Four decisions shape the whole module:

**1. `periodMonth`/`periodYear` is the month the bill is FOR, not when it was paid.** July's electricity paid in August is a **July** cost. Conflating the two makes every monthly total wrong at the boundaries — the same distinction `ExpenseClaim` already draws between `expenseDate` and the claim date.

**2. "Overdue" is derived on read, never stored.** `CostStatus` has exactly two values, `PENDING` and `PAID`, because those are the only two facts. A stored overdue flag would need a job to unset it the instant a bill is paid, and it drifts the moment nobody runs that job. This is the same derive-don't-store rule [asset-register.md](asset-register.md) is built on.

**3. Totals are split per currency, structurally.** A category holding one BDT bill and one USD bill produces **two rows**, never one. Summing a USD hosting bill into a BDT rent total produces a figure that is not money in either currency — and it is the headline number on the screen, so the split is enforced by the data shape rather than left to the caller to remember.

**4. There is no approval workflow.** A bill is `PENDING`, then `PAID`. No submit-for-review, no department allocation, no automatic bill generation from a commitment. Finance records what Finance pays.

### What a commitment is actually for

A `CostCommitment` is optional and generates nothing. Its single job is to let the screen distinguish two situations that look identical in an empty table:

- *"Nothing was owed for cleaning in March"* — no commitment, no bill, nothing to say.
- *"Somebody forgot to enter March's rent"* — an **active** commitment that started on or before March, with no bill recorded against it for that period.

The second renders as an amber dashed prompt — *"No office rent recorded for March."* — with an **Add bill** button that prefills category, label, payee, amount, currency and due date from the commitment. Without commitments, the table cannot tell the two apart, and a missing bill is silently indistinguishable from a month with no obligation.

---

## Business Objective

**The problem.** Payroll is visible, disciplined and audited. Overheads are a shoebox. Rent, utilities and the cleaner's wage are paid by whoever happens to be around, recorded in a spreadsheet or not at all, and the honest answer to *"what did we spend last quarter?"* is a shrug plus payroll.

| Business problem | How the module addresses it |
| --- | --- |
| "What did we spend on overheads in March?" | `GET /api/costs/summary?year&month` — totals per category and per currency, split paid vs outstanding. |
| "Did we pay the electricity bill?" | `PENDING` / `PAID` per bill, with `paidAt`, `paidBy` and a payment reference. |
| "What's overdue right now?" | Derived on every read from `dueDate` vs now. Never stale, because it is never stored. |
| "Did anyone forget to enter the rent?" | Active commitments with no bill for the selected month are surfaced as explicit prompts. |
| "Can we prove we paid it?" | `paymentRef` (cheque no., bank ref, bKash TrxID) — *a payment nobody can trace back to a bank statement is a payment nobody can verify* — plus receipt attachments. |
| "July's bill arrived in August." | The period a bill is *for* is a separate, immutable pair of columns from when it was paid. |
| "We paid the same rent twice." | A database unique index on `(commitmentId, periodYear, periodMonth)`. |
| "We have a year of history in a spreadsheet." | A bulk importer that lands already-settled bills as `PAID` in one file, rather than a file plus sixty mark-paid clicks. |
| "Should HR see the rent?" | HR reads; only Finance and Super Admin write. Managers and employees get **nothing at all**, not even `GET`. |

**What it deliberately does not do:** no approval chain, no department allocation of overheads, no accrual accounting, no currency conversion. A spend summary reports what was spent; converting to a reporting currency needs a rate, and *which* rate is a judgement — `payroll.fx.ts` owns that decision for documents that get paid.

---

## Functional Requirements

### FR-1 — Categories

- **FR-1.1** A category is a stable machine `code` (upper-case + underscores) plus a display `name`, both unique. Rules key off `code`, never `name`.
- **FR-1.2** A table rather than an enum, because Finance will add "gas bill" and no code branches on the name.
- **FR-1.3** Eight are seeded: `RENT`, `ELECTRICITY`, `WATER`, `INTERNET`, `CLEANING`, `SECURITY`, `MAINTENANCE`, `OTHER`.
- **FR-1.4** `code` is immutable after creation; only `name` can be updated.
- **FR-1.5** There is **no delete**. A category with history is not removable.

### FR-2 — Commitments

- **FR-2.1** A commitment carries a `label` ("Office rent — Banani"), a `payee` ("Rahima (cleaning)"), a required `startedOn`, and optional `amount`, `currency`, `dueDay` (1–31) and `notes`.
- **FR-2.2** `amount` is **nullable on purpose**. Rent and wifi are fixed; electricity and water are not, and a fixed figure on a variable bill is a number that is wrong eleven months a year. The UI renders a null amount as "Varies".
- **FR-2.3** `payee` is a plain string. Vendor management as an entity is a different module; this needs a name on a payment.
- **FR-2.4** A commitment is **ended** by setting `endedOn`, **never deleted** — the bills it explains still exist, and removing the row would orphan them.
- **FR-2.5** A commitment generates nothing. It never creates a bill, and no job reads it.
- **FR-2.6** `GET /api/costs/commitments?active=true` filters to `endedOn: null`.

### FR-3 — Bills

- **FR-3.1** A bill requires `categoryId`, `label`, `payee`, `periodMonth` (1–12), `periodYear` and `amount`. `commitmentId`, `currency`, `dueDate` and `notes` are optional.
- **FR-3.2** `periodYear` may not be more than **one year ahead** of the current year — evaluated per parse, not at module load, so a long-running server does not go stale across a year boundary.
- **FR-3.3** One bill per commitment per period, enforced by `@@unique([commitmentId, periodYear, periodMonth])`.
- **FR-3.4** An **ad-hoc** bill (no `commitmentId`) has no period to collide on. Postgres treats every null as distinct, so any number of unlinked bills can share a period — which is the right scope: a one-off repair and a one-off licence renewal in the same month are two legitimate bills.
- **FR-3.5** The service pre-checks the clash only to turn the constraint violation into a message naming the existing bill; the index is the real guarantee.
- **FR-3.6** Update may change category, label, payee, amount, currency, due date and notes. It may **not** change `periodMonth`, `periodYear` or `commitmentId` — changing either would be a different bill, not an edit of this one.
- **FR-3.7** Update writes only fields that actually changed; if nothing changed, no update and no audit row.
- **FR-3.8** `amount` is stored as `Decimal(14,2)` and handled through payroll's exact-decimal helpers.

### FR-4 — Payment

- **FR-4.1** `POST /api/costs/:id/pay` sets `status: PAID`, `paidAt`, `paidBy` (the acting user) and an optional `paymentRef`.
- **FR-4.2** `paidAt` defaults to **now** when the caller supplies nothing, so an empty date field is a valid submission.
- **FR-4.3** Payment is **terminal**. There is no un-pay. Paying an already-paid bill is a 409.

### FR-5 — Monthly summary

- **FR-5.1** `GET /api/costs/summary?year&month` returns per-category totals, per-currency totals, and a count of overdue bills.
- **FR-5.2** Category totals are keyed by **category AND currency**. One category with two currencies produces two rows.
- **FR-5.3** A bill is overdue only while it is still `PENDING` **and** its due date has passed. **Due today is not yet late** — the boundary matters most at month end, where "due today" and "a day late" are one calendar day apart.
- **FR-5.4** `overdueCount` counts overdue **bills**, not overdue categories.
- **FR-5.5** A month with no bills returns **zeroed, empty totals** — a real answer, not `null` — so no caller has to handle "zero" as a special case.
- **FR-5.6** Nothing is converted between currencies anywhere.

### FR-6 — Receipts

- **FR-6.1** A bill takes any number of receipt attachments. `CostAttachment` has a single owner (`costId`), so unlike `AssetAttachment` there is no `CHECK` constraint and no `kind` to police: a receipt is a receipt.
- **FR-6.2** Only `publicId` is stored, never a URL. Delivery URLs are signed per request and expire after 300 seconds.
- **FR-6.3** The parent bill is validated **before** anything is uploaded; a failed database write destroys the blob it just created.
- **FR-6.4** On delete, the Cloudinary blob is destroyed **before** the transaction opens.

### FR-7 — Bulk import

- **FR-7.1** Preview writes nothing; commit is all-or-nothing per file. Same kernel as the asset register.
- **FR-7.2** **A row carrying `paidAt` lands as `PAID`; one without lands `PENDING`.** That is what makes importing a year of already-settled bills one file rather than a file plus sixty clicks.
- **FR-7.3** An imported `PAID` row records `paidBy` as the **importing user** — the only actor the system has.
- **FR-7.4** Every imported bill gets `commitmentId: null`, deliberately, so historical data that predates the commitment records can never trip the commitment/period unique index.
- **FR-7.5** The importer emits **no event** — this module emits nothing to the event log at all.

### FR-8 — Access

- **FR-8.1** `FINANCE_OFFICER` and `SUPER_ADMIN` write. `HR_ADMIN` joins them for reads — HR already reads payroll, expenses and settlements, and overheads are the same tier of information.
- **FR-8.2** `REPORTING_MANAGER` and `EMPLOYEE` get **nothing**, not even `GET`. Company overheads are not their business. There is no nav entry and no route for them.
- **FR-8.3** Every read endpoint carries `requireRole` — unlike the asset register, there is no per-caller scoping, because the audience is uniform.

---

## User Flow

### A. Finance Officer / Super Admin — the owner

```text
/finance/costs  (or /admin/costs)

  Month  [‹] [ 2026-03 ▾ ] [›]                          [Record a bill]
  ────────────────────────────────────────────────────────────────────
  Total (BDT)      Paid            Outstanding      Overdue
  ৳2,84,500        ৳1,98,000       ৳86,500          2 bills
     March         settled          not yet paid

  Office rent   Electricity   Internet     Cleaning
  ৳1,50,000     ৳18,400       ৳12,000      ৳9,000
  1 bill · ৳0   1 bill ·      1 bill ·     1 bill ·
  due           ৳18,400 due   ৳0 due       ৳9,000 due
  ────────────────────────────────────────────────────────────────────
  ⚠ No water recorded for March.                        [Add bill]
      ↑ an ACTIVE commitment, started on or before March,
        with no bill for this exact period
  ────────────────────────────────────────────────────────────────────
  Tabs:  BILLS │ COMMITMENTS │ IMPORT

  BILLS
  ┌────────────────────────────────────────────────────────────────┐
  │ Electricity │ Electricity — March │ DPDC │ ৳18,400 │ Mar 10 │  │
  │             │                     │      │         │[Pending]│ │
  │             │                     │      │         │ Overdue │ │
  │                                        [Edit]  [Mark paid]     │
  └────────────────────────────────────────────────────────────────┘

  COMMITMENTS                                    [New commitment]
  ┌────────────────────────────────────────────────────────────────┐
  │ Rent │ Office rent — Banani │ Karim Ali │ ৳1,50,000 │ 5 │ …    │
  │      │                      │           │           │   │[Active]│
  │ Water│ Water — Banani       │ WASA      │ Varies    │ 15│[Active]│
  │                                                         [Edit] │
  └────────────────────────────────────────────────────────────────┘
```

The month picker is the screen: the totals, the bill table and the missing-bill prompts are all scoped to whichever period is selected. The commitments list is **unfiltered** — it feeds both the prompts (active only) and the Commitments tab (which shows ended ones too).

### B. HR Admin — read-only, same screen

Identical layout with every write control absent: no **Record a bill**, no **Mark paid**, no **New commitment**, no **Edit** on commitments, and no Import tab. The bill row's button reads **View** instead of **Edit**, and the dialog renders the same fields disabled.

### C. Manager / Employee

No nav entry, no route, no query fires. `canReadCosts(role)` is false, so `CostPage` renders only the header. Every API call would 403 regardless.

### D. Recording a bill from a commitment prompt

```text
  ⚠ "No office rent recorded for March."   [Add bill]
                                              │
                                              ▼
   Bill dialog, prefilled from the commitment:
     categoryId   ← commitment.categoryId
     label        ← commitment.label
     payee        ← commitment.payee
     commitmentId ← commitment.id        (links it — enables the
     amount       ← commitment.amount     unique-index protection)
     currency     ← commitment.currency
     dueDate      ← YYYY-MM-{dueDay}     for the SELECTED month
     period       ← the selected month   (not editable)
```

### E. Import

```text
   ┌────────┐      ┌────────────────────────────────┐      ┌──────────┐
   │ UPLOAD │ ───► │ PREVIEW  (server writes NOTHING) │ ──► │  COMMIT  │
   └────────┘      └────────────────────────────────┘      └──────────┘
   .xlsx / .csv     every parsed row + every issue          one transaction,
   first sheet,     inline:                                 all rows or none
   header required    row 5  periodMonth: must be 1–12
                      row 8  amount: must be non-negative
                    summary: 60 costs · 54 paid · 6 pending
```

---

## System Flow

### Recording and paying

```text
POST /api/costs      { categoryId, label, payee, periodMonth,
                       periodYear, amount, commitmentId?, dueDate?, … }
      │  requireAuth → requireRole(FINANCE_OFFICER, SUPER_ADMIN)
      ▼
 ┌── prisma.$transaction ────────────────────────────────────────┐
 │  1. category exists?                        → 400             │
 │  2. commitmentId given?                                       │
 │       ├─ commitment exists?                 → 400             │
 │       └─ a bill already exists for this                       │
 │          commitment + period?               → 409 naming it   │
 │       (skipped entirely for an ad-hoc bill)                   │
 │  3. CREATE OperatingCost  (status PENDING)                    │
 │  4. writeAudit  COST / CREATE                                 │
 └───────────────────────────────────────────────────────────────┘
                          │
   @@unique([commitmentId, periodYear, periodMonth]) is the real
   guarantee.  Step 2 exists only to produce a readable message.

POST /api/costs/:id/pay   { paidAt?, paymentRef? }
      ▼
 ┌── prisma.$transaction ────────────────────────────────────────┐
 │  1. bill exists?                            → 404             │
 │  2. already PAID?                           → 409             │
 │  3. UPDATE  status PAID · paidAt (⌂ now) · paidBy · paymentRef │
 │  4. writeAudit  COST / PAY  (before: status, after: status…)  │
 └───────────────────────────────────────────────────────────────┘
                     terminal — there is no un-pay
```

### The summary pipeline

```text
GET /api/costs/summary?year=2026&month=3
      │
      ▼
 monthlySummary(year, month)                        cost.summary.ts
      │   findMany({ periodYear, periodMonth }) + include category
      │   → project to BillLike { status, dueDate, amount,
      │                           currency, categoryId, categoryName }
      ▼
 summariseCosts(bills, asOf)                        cost.derive.ts — PURE
      │
      ├─ bucket by  `${categoryId}::${currency}`   ← the split is structural
      │     each bucket → { total, paid, outstanding, billCount }
      │
      ├─ per currency present → { total, paid, outstanding }
      │
      └─ overdueCount = bills.filter(isOverdue).length

 isOverdue(bill, asOf) = status === "PENDING"
                      && dueDate !== null
                      && dueDate < asOf        ← strict: due today is not late
```

`cost.derive.ts` imports no Prisma and no Express, so its tests need no mocks — the same precedent as `asset.status.ts` and `payroll.calc.ts`.

### What the module writes

Every mutation writes an `AuditLog` row inside the same transaction as the change.

| Action | Audit entity / action |
| --- | --- |
| Create / update category | `COST_CATEGORY` / `CREATE` \| `UPDATE` |
| Create / update commitment | `COST_COMMITMENT` / `CREATE` \| `UPDATE` |
| Create / update bill | `COST` / `CREATE` \| `UPDATE` |
| Pay a bill | `COST` / `PAY` |
| Import a bill | `COST` / `IMPORT` (one per row) |
| Upload / delete receipt | `COST` / `CREATE` \| `DELETE` |

**No events, anywhere.** Not for a bill, not for a payment, not for an import. Unlike the asset register — which notifies employees about their own equipment — nothing here concerns anybody outside the three roles that can already read the whole ledger. See [event-logging.md](event-logging.md) for the rule this follows.

---

## Features

### F-1 Period vs. payment

Two columns (`periodMonth`, `periodYear`) say what the bill is *for*; `paidAt` says when it was settled. They are independent and the period pair is immutable after creation. Every read, filter and summary works on the period.

### F-2 Derived overdue

Computed on **every** read of `listCosts`, `getCost` and `summariseCosts`, from `dueDate` against `new Date()` at request time. The client never recomputes it — there is no stored overdue status to recompute *from* in the first place — and simply renders the server's boolean.

### F-3 Structural currency split

Enforced in three places at once: the bucket key is `${categoryId}::${currency}`; `CategoryTotal` carries a mandatory `currency` field; and the UI keys its category cards on `` `${c.categoryId}-${c.currency}` `` because one category can now legitimately produce two cards and `categoryId` alone would collide. A regression here was found and fixed during development (commit `1875245`).

### F-4 Commitments as the missing-bill oracle

Covered in [Overview](#overview). The filter is three conditions: `endedOn === null`, `startedOnOrBefore(startedOn, year, month)`, and not already billed for that period.

`startedOnOrBefore` compares **calendar year/month**, not the instant, so a commitment that started on the 28th still counts for that same month.

### F-5 Exact decimal money

`amount` is `Decimal(14,2)` in Postgres and `Prisma.Decimal` in the client, summed with payroll's shared `dec` / `sum` / `toMoneyString` helpers and **serialised as strings**. No float ever touches a total. See [payroll.md](payroll.md) for why.

### F-6 An importer that carries settlement status

Eleven columns, six required. The `paidAt` column is the whole point: a row with it lands `PAID` with `paidAt`, `paidBy` and `paymentRef` populated; a row without it lands `PENDING`. Sixty historical bills become one file.

The deliberate `commitmentId: null` on every imported row is what makes importing a year of rent alongside a live rent commitment safe.

### F-7 Receipts

Same patterns as asset attachments, minus the two-owner complexity. Upload validates the parent first, destroys the blob on a failed write, and deletes the blob before opening the transaction so a slow Cloudinary call cannot pin a connection-pool slot.

---

## User Roles & Permissions

`WRITE_ROLES = [FINANCE_OFFICER, SUPER_ADMIN]` · `READ_ROLES = [FINANCE_OFFICER, SUPER_ADMIN, HR_ADMIN]`

| Endpoint | EMPLOYEE | REPORTING_MANAGER | HR_ADMIN | FINANCE_OFFICER | SUPER_ADMIN |
| --- | :-: | :-: | :-: | :-: | :-: |
| `GET /api/costs` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /api/costs/:id` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /api/costs/summary` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /api/costs/categories` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /api/costs/commitments` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `GET /api/costs/receipts/:id/url` | ⛔ | ⛔ | ✅ | ✅ | ✅ |
| `POST /api/costs` | ⛔ | ⛔ | **⛔** | ✅ | ✅ |
| `PATCH /api/costs/:id` | ⛔ | ⛔ | **⛔** | ✅ | ✅ |
| `POST /api/costs/:id/pay` | ⛔ | ⛔ | **⛔** | ✅ | ✅ |
| `POST` \| `PATCH /categories` | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| `POST` \| `PATCH /commitments` | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| `POST /:id/receipts` | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| `DELETE /receipts/:id` | ⛔ | ⛔ | ⛔ | ✅ | ✅ |
| `POST /import/preview` \| `/import/commit` | ⛔ | ⛔ | ⛔ | ✅ | ✅ |

Two contrasts worth noting against the asset register:

- **HR reads everything and writes nothing.** In assets HR is the *owner*; here HR is an observer.
- **There is no per-caller scoping.** Every reader sees every bill. The audience is uniform, so `requireRole` on the route is the entire access model — no equivalent of `assetScopeFor` exists or is needed.

---

## Inputs

### Categories

| Endpoint | Body |
| --- | --- |
| `POST /api/costs/categories` | `{ code: /^[A-Z_]+$/ ≤40, name: 1–100 }` |
| `PATCH /api/costs/categories/:id` | `{ name?: 1–100 }` — **`code` cannot be changed** |

### Commitments

| Field | Type | Required (create) | Notes |
| --- | --- | :-: | --- |
| `categoryId` | uuid | ✅ | must exist |
| `label` | string | ✅ | 1–200 |
| `payee` | string | ✅ | 1–200 |
| `amount` | number | ⛔ | ≥ 0; **nullable** on update ("Varies") |
| `currency` | `BDT` \| `USD` | ⛔ | defaults `BDT` |
| `dueDay` | int | ⛔ | 1–31; nullable on update |
| `startedOn` | `YYYY-MM-DD` | ✅ | |
| `endedOn` | `YYYY-MM-DD` \| null | update only | how a commitment is ended |
| `notes` | string | ⛔ | ≤ 2000 |

`categoryId` and `startedOn` are **absent from the update schema** — they cannot be changed after creation.

### Bills

| Field | Type | Required (create) | Notes |
| --- | --- | :-: | --- |
| `categoryId` | uuid | ✅ | must exist |
| `commitmentId` | uuid | ⛔ | **create only** — not editable |
| `label` | string | ✅ | 1–200 |
| `payee` | string | ✅ | 1–200 |
| `periodMonth` | int | ✅ | 1–12 · **create only** |
| `periodYear` | int | ✅ | ≥ 2000 and ≤ current year + 1 · **create only** |
| `amount` | number | ✅ | ≥ 0 |
| `currency` | `BDT` \| `USD` | ⛔ | defaults `BDT` |
| `dueDate` | `YYYY-MM-DD` | ⛔ | nullable on update |
| `notes` | string | ⛔ | ≤ 2000 |

`POST /api/costs/:id/pay` → `{ paidAt?: YYYY-MM-DD, paymentRef?: ≤200 }`. Both optional; `paidAt` defaults to now.

### Query parameters

| Endpoint | Params |
| --- | --- |
| `GET /api/costs` | `year?`, `month?` (1–12), `categoryId?`, `status?` (`PENDING`\|`PAID`) — all optional, all applied |
| `GET /api/costs/commitments` | `active?` — the literal strings `"true"` / `"false"`, transformed to boolean |
| `GET /api/costs/summary` | `year` **and** `month`, both **required** |

### Import file

`.xlsx` or `.csv`, first worksheet only, header row required.

| Column | Required | Notes |
| --- | :-: | --- |
| `categoryCode` | ✅ | matched case-insensitively against `CostCategory.code` |
| `label` | ✅ | |
| `payee` | ✅ | |
| `periodMonth` | ✅ | integer 1–12 |
| `periodYear` | ✅ | integer ≥ 2000, ≤ current year + 1 (evaluated per row) |
| `amount` | ✅ | finite, non-negative |
| `currency` | ⛔ | `BDT` \| `USD`, upper-cased; defaults `BDT` |
| `dueDate` | ⛔ | `YYYY-MM-DD` |
| `paidAt` | ⛔ | `YYYY-MM-DD` — **its presence is what makes the row `PAID`** |
| `paymentRef` | ⛔ | |
| `notes` | ⛔ | |

No column is declared `uniqueInFile` — unlike the asset register, two identical historical bills in one file are legitimate.

---

## Outputs

### `GET /api/costs` — one row per bill

```jsonc
{
  "id": "…",
  "categoryId": "…", "commitmentId": "…",
  "label": "Electricity — March", "payee": "DPDC",
  "periodMonth": 3, "periodYear": 2026,     // the month it is FOR
  "amount": "18400", "currency": "BDT",
  "dueDate": "2026-03-10T00:00:00.000Z",
  "status": "PENDING",                       // stored: PENDING | PAID only
  "paidAt": null, "paidBy": null, "paymentRef": null,
  "notes": null,
  "createdBy": "…", "createdAt": "…", "updatedAt": "…",
  "category":   { "id": "…", "code": "ELECTRICITY", "name": "Electricity" },
  "commitment": { … },
  "isOverdue": true                          // ← DERIVED, never stored
}
```

`GET /api/costs/:id` adds `attachments`.

### `GET /api/costs/summary`

```jsonc
{
  "categories": [
    { "categoryId": "…", "categoryName": "Office rent", "currency": "BDT",
      "total": "150000", "paid": "150000", "outstanding": "0", "billCount": 1 },
    { "categoryId": "…", "categoryName": "Internet", "currency": "BDT",
      "total": "12000", "paid": "12000", "outstanding": "0", "billCount": 1 },
    { "categoryId": "…", "categoryName": "Internet", "currency": "USD",
      "total": "40", "paid": "0", "outstanding": "40", "billCount": 1 }
  ],
  "totals": [
    { "currency": "BDT", "total": "284500", "paid": "198000", "outstanding": "86500" },
    { "currency": "USD", "total": "40",     "paid": "0",      "outstanding": "40" }
  ],
  "overdueCount": 2
}
```

Note the two `Internet` rows. Note also that `overdueCount` is a **single whole-month figure across all currencies** — it is not per-currency, which matters for how the UI renders it (see [EC-1](#edge-cases)).

A month with no bills returns `{ categories: [], totals: [], overdueCount: 0 }` — zeroed, not null.

### Import preview / commit

Preview: `{ rows, issues, summary: { costs, paid, pending } }`. Commit: `{ costCount, paidCount }`, or a 400 whose `details.issues` is the same array.

### Receipt URL

`{ "url": "…", "expiresAt": "…" }` — valid for 300 seconds.

---

## Validation Rules

| # | Rule | Where | Failure |
| --- | --- | --- | --- |
| V-1 | Category `code` must be `/^[A-Z_]+$/`, ≤ 40 | `createCostCategorySchema` | 400 |
| V-2 | Category `code` / `name` unique | caught around the transaction | 409 "A category with this code or name already exists" |
| V-3 | Category `code` immutable | update schema omits it | silently not editable |
| V-4 | Commitment category must exist | `createCommitment` | 400 "Cost category not found" |
| V-5 | `dueDay` in 1–31 | `createCommitmentSchema` | 400 |
| V-6 | Commitment `categoryId` / `startedOn` immutable | update schema omits them | silently not editable |
| V-7 | Bill category must exist (create **and** on change) | `createCost`, `updateCost` | 400 |
| V-8 | Bill commitment must exist when given | `createCost` | 400 |
| V-9 | One bill per commitment per period | service pre-check **+ DB unique index** | 409 naming the existing bill |
| V-10 | Ad-hoc bills exempt from V-9 | `if (input.commitmentId)` | — (deliberate) |
| V-11 | `periodMonth` in 1–12 | Zod | 400 |
| V-12 | `periodYear` ≥ 2000 and ≤ current year + 1 | Zod `.refine`, per parse | 400 |
| V-13 | Period and commitment immutable after creation | `updateCostSchema` | silently not editable |
| V-14 | `amount` ≥ 0 | Zod | 400 |
| V-15 | Cannot pay a `PAID` bill | `payCost` | 409 "already marked paid" |
| V-16 | No un-pay | no endpoint exists | — |
| V-17 | Overdue requires `PENDING` **and** a non-null `dueDate` **and** `dueDate < now` | `isOverdue` | — |
| V-18 | Due **today** is not overdue | strict `<` | — |
| V-19 | Import: required column present | `runPreview` | issue on the header row, once |
| V-20 | Import: unknown `categoryCode` | `makeValidateRow` | issue |
| V-21 | Import: `periodMonth` / `periodYear` / `amount` bounds | `makeValidateRow` | issue per cell |
| V-22 | Import: `dueDate` / `paidAt` strict `YYYY-MM-DD` | `isValidIsoDate` | issue |
| V-23 | Import: any issue blocks the whole commit | `runCommit` | 400, nothing written |
| V-24 | Receipt parent bill must exist | `uploadReceipt` | 404 before any upload |
| V-25 | Unknown receipt id | `getReceiptUrl`, `deleteReceipt` | 404 |
| V-26 | Every read requires an entitled role | `requireRole(...READ_ROLES)` | 403 |

---

## Dependencies

### Internal modules

| Depends on | For |
| --- | --- |
| `auth` | `AccessTokenPayload`, `requireAuth`, `requireRole` |
| `payroll` | **money helpers only** — `dec`, `sum`, `toMoneyString`, `MoneyInput` — and the `Currency` enum |
| `media` | `uploadBuffer`, `destroyAsset`, `signedDocumentUrl`, `costPublicId`, `costUpload` |
| `utils/audit` | `writeAudit` over the polymorphic `AuditLog` |
| `utils/import` | the whole preview/commit kernel |
| `config/prisma` | the singleton client |

It depends on **no** employee, department, leave or attendance code. Nothing depends on it, either — the roadmap's total-spend report (Piece 5) will be its first consumer, reading `GET /api/costs/summary`.

Notably absent: `event`. This is the only substantial module that writes to the audit log and never to the event log.

### Database

`CostCategory`, `CostCommitment`, `OperatingCost`, `CostAttachment`, plus `AuditLog`. Enum: `CostStatus` (two values). Currency is payroll's enum — a second currency enum would be a second thing to keep in step.

Migration: `20260805090000_operating_costs`.

### External

- **Cloudinary** — receipt storage via the `media` module.
- **exceljs** — `.xlsx` / `.csv` parsing via the shared kernel.

### Client

`client/lib/api/costs.ts` (17 functions), `client/lib/api/types.ts` (hand-mirrored), `client/components/cost/` (7 files, ~1,770 lines). One `CostPage` branches on `useSession().user.role` and is rendered by three one-line route files (`/admin`, `/hr`, `/finance`).

---

## Edge Cases

### EC-1 — `overdueCount` repeats once per currency in the UI *(confirmed)*

The summary's four `MiniStat` cards are rendered **inside** `summaryQuery.data.totals.map(…)` ([cost-page.tsx:366-389](../../client/components/cost/cost-page.tsx#L366-L389)). Three of the four are genuinely per-currency (Total, Paid, Outstanding). The fourth is not: `overdueCount` is a single whole-month figure across all currencies.

With one currency — the normal case — this is invisible. With a BDT bill and a USD bill in the same month, the screen shows **two rows each claiming the same overdue count**, and a reader naturally infers "2 overdue BDT bills and 2 overdue USD bills" when the true total is 2. The server is correct; the placement of the card is what misleads.

### EC-2 — Category management has no UI *(confirmed)*

`createCostCategory` and `updateCostCategory` exist in `client/lib/api/costs.ts` and are called by **no component**. Categories are therefore seed-only in practice: the eight seeded rows are all that exist unless someone calls the API directly. The same gap exists in the asset register — see [asset-register.md → EC-2](asset-register.md#edge-cases).

### EC-3 — An out-of-range `dueDate` is silently rolled over *(confirmed)*

`isoDate` validates the *shape* `YYYY-MM-DD` with a regex and nothing more, and `isoDateToUtc` hands the string to `new Date()`. Node rolls over out-of-range components rather than producing `Invalid Date`:

```text
"2026-02-31"  →  Tue Mar 03 2026
"2026-04-31"  →  Fri May 01 2026
"2026-02-30"  →  Mon Mar 02 2026
```

This is reachable through the UI: a commitment with `dueDay: 31` prefills `` `${year}-${month}-31` `` for **any** selected month ([cost-page.tsx:306-323](../../client/components/cost/cost-page.tsx#L306-L323)), so February's rent bill is offered a due date of `2026-02-31` and, if submitted, stores March 3. The bill's `isOverdue` then flips three days late.

The same permissive pattern is used by both importers' `parseIsoDate`/`isValidIsoDate`, which check the regex plus `Number.isNaN(getTime())` — a rolled-over date passes both. So `purchaseDate: 2026-02-31` in an asset import lands as March 3 as well.

*(A browser's native `<input type="date">` will usually refuse to display `2026-02-31`, which masks the UI path in practice — but the API accepts it directly, and the importers definitely do.)*

### EC-4 — Two ad-hoc bills for the same category and month

Permitted and intended. The unique index only binds commitment-linked bills because Postgres treats every null as distinct. A one-off repair and a one-off licence renewal in March are two legitimate bills.

### EC-5 — Two bills for the same *commitment* and month

Refused twice over: the service pre-check names the existing bill in a 409, and the database index would refuse it anyway.

### EC-6 — Importing a year of rent alongside a live rent commitment

Safe, because every imported bill gets `commitmentId: null`. The imported January rent and a future commitment-linked January rent could coexist as duplicates — the importer trades that risk for the certainty that a historical import can never fail on a constraint it predates.

### EC-7 — An imported `PAID` row attributes payment to the importer

`paidBy: actor.sub` for any row carrying `paidAt`. The historical payer is not recorded anywhere and cannot be — the file has no column for it. The `IMPORT` audit action is what marks these rows as migrated rather than witnessed.

### EC-8 — A bill with no `dueDate` is never overdue

`isOverdue` requires `dueDate !== null`. A bill with no due date stays `PENDING` indefinitely without ever appearing in `overdueCount`.

### EC-9 — A commitment ended mid-month

The missing-bill prompt filters on `endedOn === null` only — it does not compare `endedOn` against the selected period. A commitment ended in March stops prompting for **every** month immediately, including March itself and any earlier month you navigate back to. Whether that is desirable is a product question the code does not answer.

### EC-10 — A commitment that started after the selected month

Correctly excluded by `startedOnOrBefore`, which compares calendar year/month rather than the instant, so a commitment started on the 28th still counts for that month.

### EC-11 — `periodYear` bound is evaluated per parse

Deliberate: the schema uses `.refine(year => year <= new Date().getUTCFullYear() + 1)` rather than capturing the year at module load, so a server running across New Year does not start rejecting valid entries. The importer repeats the same check per row for the same reason.

### EC-12 — `summariseCosts` on an empty month

Returns `{ categories: [], totals: [], overdueCount: 0 }`. The UI renders *"No costs recorded for March."* rather than a fabricated `৳0`.

### EC-13 — Changing a bill's currency after entry

Permitted by `updateCostSchema`. Since totals are bucketed by currency at read time, changing it moves the bill between buckets on the next summary — no stored aggregate goes stale, because there is no stored aggregate.

### EC-14 — Editing a `PAID` bill's amount

Permitted. Nothing locks a bill after payment, and no month-lock equivalent (as payroll has) applies here. The `AuditLog` records the change; the payment is unaffected.

### EC-15 — Deleting a bill or a commitment

No delete endpoint exists for either, nor for categories. A commitment is ended with `endedOn`; a bill, once recorded, is permanent.

### EC-16 — Receipt URLs

`GET /api/costs/receipts/:id/url` requires an entitled role but performs no further ownership check — any HR/Finance/Super Admin user with a receipt id gets a signed URL. Given that the same roles can read every bill anyway, this grants nothing extra.

---

## Technical Notes

### The unique index and Postgres null semantics

```prisma
@@unique([commitmentId, periodYear, periodMonth])
```

The comment in the schema states the design plainly: *"One January rent, not two. Only binds commitment-linked bills, since Postgres permits many nulls under a unique constraint — which is the right scope: ad-hoc one-off costs have no period to collide on."*

This is the same technique the asset register uses for `serialNumber` (unique when present, many nulls allowed) — leaning on Postgres's null-distinct rule rather than adding a second nullable-aware code path.

### `cost.derive.ts` is pure

No Prisma, no Express, no clock of its own — `asOf` is a parameter. Its eleven tests need no mocks, and `isOverdue` takes `Pick<BillLike, "status" | "dueDate">` rather than a whole bill, so the type states exactly what it judges.

`cost.summary.ts` is the thin adapter: query, project to `BillLike`, delegate. Twenty-two lines.

### Two currencies, no conversion

Recorded in `cost.types.ts`: *"Deliberately not converted to a reporting currency here: that needs a rate, and which rate is a judgement — `payroll.fx.ts` owns that decision for documents that get paid. A spend summary reports what was spent."*

The roadmap notes that the eventual total-spend report and the asset book-value report both inherit this problem, and that this module's answer — per-currency totals, no conversion — is the one worth matching.

### Route ordering

Literal paths are registered before `/:id`, or Express matches `categories`, `commitments` and `summary` as bill ids. Two route tests assert exactly this.

### `costUpload` is already a complete handler

`.single("file")` is baked in; calling `.single()` on it again throws at request time. Noted in the router.

### Modelled on the asset register

Explicit in the source comments, and worth knowing when reading either module: the `P2002` catch placed *around* rather than inside the transaction, the "only fields that actually changed" update pattern with paired `before`/`after` audit objects, the media upload/delete ordering, the thin controllers, and the import kernel usage are all the same shape in both. A change to one is usually worth making in the other.

### The differences that are deliberate

| | Asset register | Operating costs |
| --- | --- | --- |
| Access model | per-caller scoping (`assetScopeFor`) | role only |
| Field suppression | `purchaseCost`, `vendor` stripped | none |
| Events | six event builders | **none** |
| Derived value | `status`, `heldBy` | `isOverdue` |
| DB-level invariants | partial unique index + `CHECK` | one composite unique index |
| Import uniqueness | `assetTag`, `serialNumber` | none |
| Attachment owners | two columns + `CHECK` | one |

### Known outstanding item

From `docs/superpowers/ROADMAP.md`: **cost UI discoverability.** `label` on the bill and commitment dialogs is a required field with a one-word heading and no hint, and the commitments tab never explains what a commitment is for or that it drives the missing-bill prompt. Both were asked about in use, which is the signal. The fix is a placeholder plus one line of help text on each.

---

## Files Reviewed

### Server — `server/src/modules/cost/`

| File | Lines | Purpose |
| --- | --: | --- |
| `cost.service.ts` | 440 | Categories, commitments, bills, payment |
| `cost.import.ts` | 263 | Column spec, row validator, writer |
| `cost.media.ts` | 135 | Receipts over the shared media service |
| `cost.derive.ts` | 102 | `isOverdue`, `summariseCosts` — pure |
| `cost.validators.ts` | 106 | Every Zod schema |
| `cost.controller.ts` | 213 | Thin handlers |
| `cost.routes.ts` | 81 | Router; literal paths before `/:id` |
| `cost.types.ts` | 49 | `BillLike`, `CategoryTotal`, `CurrencyTotal`, `CostSummary` |
| `cost.summary.ts` | 23 | Query + project + delegate |
| `*.test.ts` × 5 | ~1,010 | See [Testing Checklist](#testing-checklist) |

### Server — shared

`server/src/utils/import/{import.run,import.parse,import.types}.ts` · `server/src/utils/audit.ts` · `server/src/modules/media/{media.service,media.upload}.ts` · `server/src/modules/payroll/payroll.money.ts` · `server/src/middleware/{requireAuth,requireRole,errorHandler}.ts` · `server/src/app.ts:53`

### Database files

`server/prisma/schema.prisma:1118-1229` · `server/prisma/migrations/20260805090000_operating_costs/migration.sql` · `server/prisma/seed.ts:301-322` (eight seeded categories)

### Client files

`client/lib/api/costs.ts` · `client/lib/api/types.ts` · `client/components/cost/` (7 files) · `client/app/(dashboard)/{admin,hr,finance}/costs/page.tsx` · `client/components/{admin,hr,finance}/nav-config.ts`

### Documentation

`docs/superpowers/specs/2026-08-05-operating-costs-design.md` · `docs/superpowers/plans/2026-08-05-operating-costs.md` · `docs/superpowers/ROADMAP.md` · `CLAUDE.md`

**Not parsed:** `docs/HR-Payroll-System-Specification.docx` and `.pdf` are binary and were not read. Nothing in this document is sourced from them.

The source refers to *"the design spec's Decisions 2-5"* in several places; those decision numbers are reproduced here only where the code itself restates them.

---

## Testing Checklist

### Automated coverage that exists

Five Vitest files, ~1,010 lines. `cost.derive.test.ts` needs no mocks; the rest mock Prisma. Notable assertions:

- **Derive** — overdue is true past the due date, **false on the due date itself**, false for a `PAID` bill however old, false with no due date; totals group by category and split paid from outstanding; overdue counts **bills** not categories; **never** adds two currencies into one figure; one category with two currencies becomes two rows; an empty month returns zeroed totals rather than a fabricated zero.
- **Service** — 409 on a second bill for the same commitment and period, **naming the existing one**; two ad-hoc bills in one period are allowed; the audit row lands in the same transaction; 409 on paying an already-paid bill; `paidAt`/`paidBy`/`paymentRef` stamped on payment; `paidAt` defaults to now; a commitment is ended by `endedOn` rather than deleted.
- **Import** — unknown category code, `periodMonth` of 13, a future `periodYear`, a negative amount; preview writes nothing; **a row with `paidAt` lands `PAID` and one without lands `PENDING`**; nothing written when one row is bad; imported bills are **not** linked to a commitment; one `IMPORT` audit row per bill.
- **Media** — 404 before any Cloudinary call; the attachment row carries the cost id; delete destroys the blob **before** opening the transaction.
- **Routes** — HR_ADMIN can `GET`; a REPORTING_MANAGER is 403 on `GET /`; an EMPLOYEE is 403; 401 without a token; HR_ADMIN is **403 on `POST /`** while FINANCE_OFFICER succeeds; `/summary` and `/categories` are not matched as bill ids.
- **Kernel** (`src/utils/import`) — cells keyed by lower-cased trimmed header; only the first worksheet; `.csv` parses identically to `.xlsx`; a missing cell is `""`; no header row is a 400; a missing required column is named **once, not once per row**; both rows named on a `uniqueInFile` duplicate; a repeated *empty* value is ignored; `runCommit` writes nothing when one row is bad and reports **every** bad row.

Run: `cd server && npm test`, or `npx vitest run src/modules/cost src/utils/import`.

### Manual QA — access

- [ ] As REPORTING_MANAGER, confirm there is **no** Operating costs nav item; `GET /api/costs` → 403.
- [ ] As EMPLOYEE, same → 403.
- [ ] As HR_ADMIN: `GET /api/costs` → 200; `POST /api/costs` → **403**.
- [ ] As HR_ADMIN in the UI: no **Record a bill**, no **Mark paid**, no **New commitment**, no **Import** tab; bill buttons read **View**.
- [ ] As FINANCE_OFFICER: every write succeeds.
- [ ] Without a token → 401 on every route.

### Manual QA — bills and payment

- [ ] Record an ad-hoc bill for March 2026 → 201, `status: PENDING`, `isOverdue` reflects the due date.
- [ ] Record a **second** ad-hoc bill, same category and month → **201** (allowed).
- [ ] Record a commitment-linked bill, then another for the same commitment and period → **409 naming the first**.
- [ ] Set `periodYear` two years ahead → 400.
- [ ] Set `periodMonth: 13` or `0` → 400. Set `amount: -1` → 400.
- [ ] Edit the bill: change amount, payee, due date, notes → all persist; confirm one `AuditLog` `UPDATE` row with matching `before`/`after`.
- [ ] Submit an edit that changes nothing → **no** update and **no** audit row.
- [ ] Attempt to change `periodMonth` / `periodYear` / `commitmentId` via `PATCH` → the fields are ignored (not in the schema).
- [ ] Mark paid with no date → `paidAt` is now, `paidBy` is you.
- [ ] Mark paid with an explicit date and a `paymentRef` → both stored.
- [ ] Mark the same bill paid again → **409**.
- [ ] Confirm there is no endpoint to un-pay.

### Manual QA — overdue derivation

- [ ] A `PENDING` bill due **yesterday** → `isOverdue: true`, red "Overdue" label.
- [ ] A `PENDING` bill due **today** → `isOverdue: false`. *(The most important single assertion in the module.)*
- [ ] A `PENDING` bill due tomorrow → false.
- [ ] Pay the overdue bill → `isOverdue` flips to false on the next read with **no** job running.
- [ ] A bill with **no** `dueDate` → never overdue.
- [ ] Confirm no column anywhere stores an overdue flag.

### Manual QA — summary and currency

- [ ] March with four BDT bills, two paid → one `totals` entry; `total` = sum, `paid` = the two, `outstanding` = the difference.
- [ ] Add a **USD** bill under an existing category → `categories` gains a **second row for that category**, and `totals` gains a USD entry. Confirm the BDT figure did **not** move.
- [ ] Confirm the UI renders two category cards for that category, not one overwriting the other.
- [ ] **EC-1**: with two currencies present, confirm the Overdue card shows the same number on both rows and read whether that is misleading in context.
- [ ] A month with no bills → `{ categories: [], totals: [], overdueCount: 0 }` and the UI says *"No costs recorded for March."*
- [ ] `GET /summary` without `year` or `month` → 400.

### Manual QA — commitments and the missing-bill prompt

- [ ] Create an active commitment started in January; select March → the amber *"No … recorded for March."* prompt appears.
- [ ] Record a bill **linked to that commitment** for March → the prompt disappears.
- [ ] Record an **unlinked** bill for the same category and month → the prompt **remains** (it matches on `commitmentId`, not category).
- [ ] Create a commitment starting in April; select March → **no** prompt.
- [ ] Create one starting on 28 March; select March → prompt appears (calendar-month comparison).
- [ ] End a commitment via `endedOn`; navigate back to a month before it ended → **EC-9**: the prompt is gone for that earlier month too.
- [ ] Press **Add bill** on a prompt → the dialog is prefilled with category, label, payee, amount, currency and a due date built from `dueDay`.
- [ ] **EC-3**: set a commitment's `dueDay` to 31, select February, press Add bill → inspect the prefilled `dueDate` (`YYYY-02-31`) and, if it can be submitted, confirm the stored value is 3 March.
- [ ] Confirm a commitment with a null amount renders as "Varies".
- [ ] Confirm the Commitments tab lists ended commitments; confirm `?active=true` excludes them.

### Manual QA — import

- [ ] Upload a file with no header row → 400.
- [ ] Omit `amount` entirely → one issue on the header row.
- [ ] A row with `periodMonth: 13` → issue. `periodYear` two years ahead → issue. `amount: -5` → issue.
- [ ] An unknown `categoryCode` → issue naming the code.
- [ ] `paidAt: 2026-13-01` → issue. `paidAt: 2026-02-31` → **accepted** (EC-3) and lands as 3 March.
- [ ] Confirm the preview wrote **zero** rows.
- [ ] Commit a file with one bad row → 400, nothing written.
- [ ] Commit a clean file mixing rows with and without `paidAt` → `{ costCount, paidCount }` matches; the `paidAt` rows are `PAID` with `paidBy` = you, the rest `PENDING`.
- [ ] Confirm **every** imported bill has `commitmentId: null`, including ones whose category has a live commitment.
- [ ] Confirm one `COST` / `IMPORT` audit row per bill and **no** event rows.
- [ ] Upload the same content as `.csv` and `.xlsx` → identical previews.

### Manual QA — receipts

- [ ] Upload a receipt to a bill → 201; the row carries the cost id.
- [ ] Upload to a non-existent bill id → 404, and confirm nothing reached Cloudinary.
- [ ] Fetch a signed URL, wait > 5 minutes, retry → expired.
- [ ] Delete a receipt → the row is gone and the blob is destroyed.
- [ ] Confirm the stored value is a `publicId`, not a URL.

### Regression watch

- [ ] Confirm no code path stores an overdue flag on `OperatingCost`.
- [ ] Confirm no code path sums two currencies into one figure — the fix for that bug is commit `1875245` and the guarding test is *"NEVER adds two currencies into one figure"*.
- [ ] Confirm `periodMonth` / `periodYear` / `commitmentId` remain absent from `updateCostSchema`.
- [ ] If date validation is tightened (EC-3), apply it to **both** importers and to `isoDate` in both modules' validators.
