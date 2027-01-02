-- CreateEnum
CREATE TYPE "BriefReplaceKind" AS ENUM ('NEW', 'REPLACING', 'ADDING');

-- CreateEnum
CREATE TYPE "BriefWorkKind" AS ENUM ('NEW_APP', 'CHANGE_APP', 'REPLACE_APP');

-- CreateEnum
CREATE TYPE "BriefCurrentTool" AS ENUM ('PAPER_OR_EXCEL', 'OTHER_SOFTWARE', 'NOTHING');

-- CreateEnum
CREATE TYPE "BriefPlatform" AS ENUM ('WEB', 'MOBILE', 'BOTH');

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "needChallengeId" TEXT,
ADD COLUMN     "nextStepTaskId" TEXT;

-- AlterTable
ALTER TABLE "SalesTask" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedBy" TEXT,
ADD COLUMN     "givenMailedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "OpportunityContact" (
    "opportunityId" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,

    CONSTRAINT "OpportunityContact_pkey" PRIMARY KEY ("opportunityId","contactId")
);

-- CreateTable
CREATE TABLE "OpportunityBrief" (
    "opportunityId" TEXT NOT NULL,
    "replaceKind" "BriefReplaceKind",
    "mustInstall" BOOLEAN,
    "brandWanted" TEXT,
    "workKind" "BriefWorkKind",
    "currentTool" "BriefCurrentTool",
    "userCount" INTEGER,
    "platform" "BriefPlatform",
    "mustConnect" BOOLEAN,
    "connectTo" TEXT,
    "goLiveOn" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OpportunityBrief_pkey" PRIMARY KEY ("opportunityId")
);

-- CreateIndex
CREATE INDEX "OpportunityContact_contactId_idx" ON "OpportunityContact"("contactId");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_nextStepTaskId_key" ON "Opportunity"("nextStepTaskId");

-- CreateIndex
CREATE UNIQUE INDEX "Opportunity_needChallengeId_key" ON "Opportunity"("needChallengeId");

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_nextStepTaskId_fkey" FOREIGN KEY ("nextStepTaskId") REFERENCES "SalesTask"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Opportunity" ADD CONSTRAINT "Opportunity_needChallengeId_fkey" FOREIGN KEY ("needChallengeId") REFERENCES "SalesChallenge"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityContact" ADD CONSTRAINT "OpportunityContact_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityContact" ADD CONSTRAINT "OpportunityContact_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "SalesContact"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OpportunityBrief" ADD CONSTRAINT "OpportunityBrief_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE CASCADE ON UPDATE CASCADE;
