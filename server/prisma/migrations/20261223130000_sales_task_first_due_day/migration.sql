-- AlterTable
ALTER TABLE "SalesTask" ADD COLUMN     "doneMarkedAt" TIMESTAMP(3),
ADD COLUMN     "firstDueOn" TIMESTAMP(3),
ADD COLUMN     "loggedDone" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "SalesTask_assignedToEmployeeId_firstDueOn_idx" ON "SalesTask"("assignedToEmployeeId", "firstDueOn");

-- Old rows are filled in only from facts the audit log kept. A task without
-- them stays empty, and the KPI says that it is not counted.
UPDATE "SalesTask" t
SET "firstDueOn" = (a."after"->>'dueOn')::date,
    "loggedDone" = COALESCE(a."after"->>'status' = 'DONE', false)
FROM "AuditLog" a
WHERE a."entity" = 'SALES_TASK' AND a."action" = 'CREATE' AND a."entityId" = t."id"
  AND a."after"->>'dueOn' ~ '^\d{4}-\d{2}-\d{2}$';

UPDATE "SalesTask" t
SET "doneMarkedAt" = d."at"
FROM (
  SELECT "entityId", MAX("changedAt") AS "at" FROM "AuditLog"
  WHERE "entity" = 'SALES_TASK' AND "action" = 'UPDATE' AND "after"->>'status' = 'DONE'
  GROUP BY "entityId"
) d
WHERE d."entityId" = t."id" AND t."status" = 'DONE';
