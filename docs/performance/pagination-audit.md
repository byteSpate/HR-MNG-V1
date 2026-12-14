# findMany audit and pagination notes

Written 2026-10-08 (Phase 2, Task 10). Tool: `server/scripts/perf/findmany-audit.mjs`.
No code was changed. This is a list so nobody has to guess.

## What the audit found

313 `findMany` calls in `server/src` (not tests, not generated code). **276 have no
`take`** (88 percent). The models with the most unlimited calls: employee 29, user 17,
shift 15, account 12, leaveRequest 11, holiday 10, expenseClaim 10, invoice 10.

## Why this is not a problem today

Production is small (read 2026-10-08): Employee 6, Attendance 220, Event 222,
AuditLog 224, Journal 22, JournalLine 59, Payslip 5. The whole database is 19.6 MB and
has 2,932 rows. Even a call with no limit reads a few hundred rows. Nothing here needs
a change now.

## What to do when a table grows

Decide per call. Three groups. The grouping below is a first guess **from the file
name**. I did not read every call line by line. Check before you change one.

### Must be complete. Never limit these.

| Where | Why |
|---|---|
| `payslip`: `payroll.service.ts:879, 1016, 1038`, `payroll.posting.ts:96`, `jobs/payslip-email.job.ts:59` | Payroll must see every payslip. A limit would silently skip people. |
| `expenseClaim`: `expense.outstanding.ts:32`, `expense.sweep.ts:28`, `payroll.service.ts:572`, `settlement.service.ts:209` | Payroll and settlement must see every claim. |
| `journal`/`journalLine`: `accounting.yearend.ts:269, 289`, `accounting.period.service.ts:202` | Year-end and period close must see every line. |
| `attendance`: `attendance-autoclose.job.ts:33`, `attendance-digest.job.ts:35, 128`, `attendance.approval.ts:212`, `attendance.recompute.ts:38` | Jobs and recompute work on every row for a day or a month. |
| `attendanceAudit`: `attendance.audit.ts:54`, `attendance.corrections.ts:289` | Per record history. Small and bounded by the record. |

### Paginate. A person scrolls these.

| Where | Note |
|---|---|
| `journalLine`: `accounting.ledger.service.ts:79` | The ledger. This is the one real candidate. It is already in the deferred list ("Ledger paging"). Needs a design first: paging by (date, journalNo, sortOrder) with an opening balance per page. |
| `expenseClaim`: `expense.service.ts:131, 139` | A list of claims. Check whether it is one person's list (small) or everyone's. |
| `attendance`: `attendance.grid.ts:172` | The month grid. Bounded by one month, so check before limiting. |

The pattern to copy is `event.service.ts`: default 20, maximum 50, a cursor.

### Aggregate. The code wants a number, not rows.

| Where | Note |
|---|---|
| `expenseClaim`: `dashboard.employee.ts:105`, `dashboard.finance.ts:119` | A dashboard card. A `count`, `aggregate` or `groupBy` fits. |
| `salesCommunication`: `sales/dashboard/dashboard.service.ts:136` | Dashboard. |
| `auditLog`: `sales/dashboard/dashboard.service.ts:143` | Dashboard. |

Small and fine: `employee.insights.ts` (one employee), `weekly.service.ts` (one
week).

## When to look again

When a table passes the number in its Phase 2 gate: Attendance 10,000, Event 10,000,
AuditLog 20,000, Payslip 5,000. Run the audit script again at that time.
