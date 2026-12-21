-- CreateEnum
CREATE TYPE "StageKind" AS ENUM ('TECHNICAL', 'SALES');

-- CreateTable
CREATE TABLE "OpportunityStageEntry" (
    "id" TEXT NOT NULL,
    "opportunityId" TEXT NOT NULL,
    "kind" "StageKind" NOT NULL,
    "technicalStage" "OpportunityStage",
    "salesStage" "SalesStage",
    "reachedOn" DATE NOT NULL,
    "isCurrent" BOOLEAN NOT NULL DEFAULT false,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityStageEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OpportunityStageEntry_opportunityId_kind_reachedOn_idx" ON "OpportunityStageEntry"("opportunityId", "kind", "reachedOn");

-- AddForeignKey
ALTER TABLE "OpportunityStageEntry" ADD CONSTRAINT "OpportunityStageEntry_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- BACKFILL: the dated path of every Opportunity already here, from History.
-- Days are office days. Stage names that no longer exist are skipped.

-- Where it started: the stage before the first recorded move, on the day it was entered.
INSERT INTO "OpportunityStageEntry" ("id", "opportunityId", "kind", "technicalStage", "reachedOn", "createdBy", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, o."id", 'TECHNICAL', (f."before"->>'stage')::"OpportunityStage",
       ((o."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka')::date, o."createdBy", o."createdAt", now()
FROM "Opportunity" o
JOIN LATERAL (
  SELECT a."before" FROM "AuditLog" a
  WHERE a."entity" = 'OPPORTUNITY' AND a."entityId" = o."id" AND a."after"->>'stage' IS NOT NULL
  ORDER BY a."changedAt" ASC LIMIT 1
) f ON true
WHERE f."before"->>'stage' = ANY (enum_range(NULL::"OpportunityStage")::text[]);

INSERT INTO "OpportunityStageEntry" ("id", "opportunityId", "kind", "technicalStage", "reachedOn", "createdBy", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, o."id", 'TECHNICAL', (a."after"->>'stage')::"OpportunityStage",
       ((a."changedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka')::date, a."changedBy", a."changedAt", now()
FROM "AuditLog" a
JOIN "Opportunity" o ON o."id" = a."entityId"
WHERE a."entity" = 'OPPORTUNITY' AND a."after"->>'stage' = ANY (enum_range(NULL::"OpportunityStage")::text[]);

INSERT INTO "OpportunityStageEntry" ("id", "opportunityId", "kind", "salesStage", "reachedOn", "createdBy", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, o."id", 'SALES', (a."after"->>'salesStage')::"SalesStage",
       ((a."changedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka')::date, a."changedBy", a."changedAt", now()
FROM "AuditLog" a
JOIN "Opportunity" o ON o."id" = a."entityId"
WHERE a."entity" = 'OPPORTUNITY' AND a."after"->>'salesStage' = ANY (enum_range(NULL::"SalesStage")::text[]);

-- The newest entry is the current one when it matches the Opportunity.
UPDATE "OpportunityStageEntry" e SET "isCurrent" = true
FROM (
  SELECT DISTINCT ON ("opportunityId", "kind") "id" FROM "OpportunityStageEntry"
  ORDER BY "opportunityId", "kind", "createdAt" DESC
) last, "Opportunity" o
WHERE e."id" = last."id" AND o."id" = e."opportunityId"
  AND ((e."kind" = 'TECHNICAL' AND e."technicalStage" = o."stage")
    OR (e."kind" = 'SALES' AND e."salesStage" = o."salesStage"));

-- A Technical Stage always has a known day. A sales stage without one has no
-- entry, and the screen says "Date not known". Nothing is guessed.
INSERT INTO "OpportunityStageEntry" ("id", "opportunityId", "kind", "technicalStage", "reachedOn", "isCurrent", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, o."id", 'TECHNICAL', o."stage",
       ((o."stageChangedAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Dhaka')::date, true, o."stageChangedAt", now()
FROM "Opportunity" o
WHERE NOT EXISTS (
  SELECT 1 FROM "OpportunityStageEntry" e
  WHERE e."opportunityId" = o."id" AND e."kind" = 'TECHNICAL' AND e."isCurrent"
);
