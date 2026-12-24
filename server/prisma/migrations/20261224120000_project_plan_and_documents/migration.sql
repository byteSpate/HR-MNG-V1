-- CreateEnum
CREATE TYPE "SalesDocumentType" AS ENUM ('PROPOSAL', 'SRS', 'DESIGN', 'CONTRACT', 'MEETING_NOTES', 'TEST_REPORT', 'USER_GUIDE', 'OTHER');

-- CreateEnum
CREATE TYPE "DocumentSharing" AS ENUM ('INTERNAL', 'CLIENT');

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "promisedOn" DATE;

-- AlterTable
ALTER TABLE "ProjectMilestone" ADD COLUMN     "opportunityLineId" TEXT;

-- AlterTable
ALTER TABLE "OpportunityDocumentLink" ADD COLUMN     "docType" "SalesDocumentType" NOT NULL DEFAULT 'OTHER',
ADD COLUMN     "familyId" TEXT,
ADD COLUMN     "fileBytes" INTEGER,
ADD COLUMN     "fileFormat" TEXT,
ADD COLUMN     "fileName" TEXT,
ADD COLUMN     "publicId" TEXT,
ADD COLUMN     "sharing" "DocumentSharing" NOT NULL DEFAULT 'INTERNAL',
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1,
ALTER COLUMN "url" DROP NOT NULL;

-- AlterTable
ALTER TABLE "SalesTask" ADD COLUMN     "opportunityLineId" TEXT;

-- CreateTable
CREATE TABLE "ProjectPromise" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "promisedOn" DATE NOT NULL,
    "reason" TEXT,
    "approvedBy" TEXT,
    "approvedOn" DATE,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectPromise_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectClientItem" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "item" TEXT NOT NULL,
    "neededOn" DATE NOT NULL,
    "receivedOn" DATE,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectClientItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleTemplate" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ModuleTemplate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModuleTemplateItem" (
    "id" TEXT NOT NULL,
    "templateId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ModuleTemplateItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectPromise_projectId_createdAt_idx" ON "ProjectPromise"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectClientItem_projectId_receivedOn_idx" ON "ProjectClientItem"("projectId", "receivedOn");

-- CreateIndex
CREATE UNIQUE INDEX "ModuleTemplate_name_key" ON "ModuleTemplate"("name");

-- CreateIndex
CREATE INDEX "ModuleTemplateItem_templateId_order_idx" ON "ModuleTemplateItem"("templateId", "order");

-- CreateIndex
CREATE INDEX "ProjectMilestone_opportunityLineId_idx" ON "ProjectMilestone"("opportunityLineId");

-- CreateIndex
CREATE UNIQUE INDEX "OpportunityDocumentLink_familyId_version_key" ON "OpportunityDocumentLink"("familyId", "version");

-- CreateIndex
CREATE INDEX "SalesTask_opportunityLineId_idx" ON "SalesTask"("opportunityLineId");

-- AddForeignKey
ALTER TABLE "ProjectPromise" ADD CONSTRAINT "ProjectPromise_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectClientItem" ADD CONSTRAINT "ProjectClientItem_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectMilestone" ADD CONSTRAINT "ProjectMilestone_opportunityLineId_fkey" FOREIGN KEY ("opportunityLineId") REFERENCES "OpportunityLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModuleTemplateItem" ADD CONSTRAINT "ModuleTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ModuleTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesTask" ADD CONSTRAINT "SalesTask_opportunityLineId_fkey" FOREIGN KEY ("opportunityLineId") REFERENCES "OpportunityLine"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Projects that already started but have no start date: use the office day the
-- status first became In progress. A date somebody typed is never changed, and
-- a project whose finish date is before that day is left for a person to fix.
UPDATE "Project" p
SET "startOn" = f."day"::timestamp
FROM (
  SELECT "entityId", (min("changedAt") AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka')::date AS "day"
  FROM "AuditLog"
  WHERE "entity" = 'PROJECT' AND "after"->>'status' = 'IN_PROGRESS'
  GROUP BY "entityId"
) f
WHERE f."entityId" = p."id" AND p."startOn" IS NULL AND p."status" <> 'NOT_STARTED'
  AND (p."dueOn" IS NULL OR p."dueOn"::date >= f."day");
