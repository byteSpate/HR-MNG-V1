-- Read-only. Run on the source and on the restored copy, then compare.
-- It prints counts and totals only: no names, emails or salaries of a person.

SELECT 'migrations', count(*), max(migration_name) FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;
SELECT 'migrations not finished', count(*) FROM "_prisma_migrations" WHERE finished_at IS NULL AND rolled_back_at IS NULL;

SELECT 'rows', 'Employee', count(*) FROM "Employee"
UNION ALL SELECT 'rows', 'User', count(*) FROM "User"
UNION ALL SELECT 'rows', 'Attendance', count(*) FROM "Attendance"
UNION ALL SELECT 'rows', 'LeaveRequest', count(*) FROM "LeaveRequest"
UNION ALL SELECT 'rows', 'PayrollRun', count(*) FROM "PayrollRun"
UNION ALL SELECT 'rows', 'Payslip', count(*) FROM "Payslip"
UNION ALL SELECT 'rows', 'ExpenseClaim', count(*) FROM "ExpenseClaim"
UNION ALL SELECT 'rows', 'Journal', count(*) FROM "Journal"
UNION ALL SELECT 'rows', 'JournalLine', count(*) FROM "JournalLine"
UNION ALL SELECT 'rows', 'AuditLog', count(*) FROM "AuditLog"
UNION ALL SELECT 'rows', 'Event', count(*) FROM "Event"
ORDER BY 2;

SELECT 'payroll', r."year", r."month", r."status", count(p."id"), sum(p."netPayableBdt")
FROM "PayrollRun" r LEFT JOIN "Payslip" p ON p."payrollRunId" = r."id"
WHERE r."deletedAt" IS NULL GROUP BY 2, 3, 4 ORDER BY 2, 3, 4;

-- Balances are worked out from these rows, so equal rows mean equal balances.
SELECT 'leave', t."code", l."status", count(*), sum(l."endDate"::date - l."startDate"::date + 1)
FROM "LeaveRequest" l JOIN "LeaveType" t ON t."id" = l."leaveTypeId" GROUP BY 2, 3 ORDER BY 2, 3;

SELECT 'journals that do not balance', count(*) FROM (
  SELECT "journalId" FROM "JournalLine" GROUP BY 1 HAVING sum("debit") <> sum("credit")) x;

SELECT 'approved runs with no audit row', count(*) FROM "PayrollRun" r
WHERE r."status" IN ('APPROVED', 'DISBURSED') AND NOT EXISTS (
  SELECT 1 FROM "AuditLog" a WHERE a."entity" = 'PAYROLL_RUN' AND a."entityId" = r."id" AND a."action" = 'APPROVE');
SELECT 'approved runs with no event', count(*) FROM "PayrollRun" r
WHERE r."status" IN ('APPROVED', 'DISBURSED') AND NOT EXISTS (
  SELECT 1 FROM "Event" e WHERE e."entityId" = r."id" AND e."type" = 'payroll.run.approved');

-- The mark left by the old approve/reject race: a salary entry is posted, but
-- its run is not approved. Anything but 0 needs Finance to look.
SELECT 'salary entry posted, run not approved', count(*) FROM "Journal" j JOIN "PayrollRun" r ON r."id" = j."sourceRefId"
WHERE j."sourceModule" = 'PAYROLL' AND j."sourceEvent" = 'ACCRUAL' AND r."status" IN ('DRAFT', 'SUBMITTED');
-- Other marks of the same kind of race: both decisions recorded for one request.
SELECT 'leave with both decisions', count(*) FROM (
  SELECT "entityId" FROM "Event" WHERE "type" IN ('leave.approved', 'leave.rejected') GROUP BY 1
  HAVING count(DISTINCT "type") = 2) x;
