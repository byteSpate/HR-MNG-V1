-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "firstOwnerEmployeeId" TEXT;

-- AlterTable
ALTER TABLE "SalesMeeting" ADD COLUMN     "completedEmployeeIds" TEXT[],
ADD COLUMN     "completedMode" "SalesMeetingMode";

-- CreateIndex
CREATE INDEX "Opportunity_firstOwnerEmployeeId_createdAt_idx" ON "Opportunity"("firstOwnerEmployeeId", "createdAt");

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_firstOwnerEmployeeId_fkey" FOREIGN KEY ("firstOwnerEmployeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Old rows are filled in only from facts the audit log kept. Nothing is guessed:
-- a row without the fact stays empty, and the KPI says that it is not counted.

-- The first owner was written to the audit log when the deal was added.
UPDATE "Opportunity" o
SET "firstOwnerEmployeeId" = e."id"
FROM "AuditLog" a
JOIN "Employee" e ON e."id" = a."after"->>'ownerEmployeeId'
WHERE a."entity" = 'OPPORTUNITY' AND a."action" = 'CREATE' AND a."entityId" = o."id";

-- The people and the place are still right when nobody edited them after the meeting was completed.
UPDATE "SalesMeeting" m
SET "completedMode" = m."mode",
    "completedEmployeeIds" = ARRAY(
      SELECT DISTINCT t."employeeId" FROM "SalesMeetingAttendee" t
      WHERE t."meetingId" = m."id" AND t."side" = 'OURS' AND t."employeeId" IS NOT NULL
    )
WHERE m."status" = 'COMPLETED' AND m."completedAt" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "AuditLog" a
    WHERE a."entity" = 'SALES_MEETING' AND a."entityId" = m."id" AND a."action" = 'UPDATE'
      AND a."changedAt" >= m."completedAt" AND (a."after" ? 'attendees' OR a."after" ? 'mode')
  );
