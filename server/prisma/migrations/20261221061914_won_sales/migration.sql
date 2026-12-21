-- CreateEnum
CREATE TYPE "SaleType" AS ENUM ('PRODUCT', 'PROJECT');

-- CreateEnum
CREATE TYPE "ProjectChangeDecision" AS ENUM ('WAITING', 'AGREED', 'REFUSED');

-- AlterTable
ALTER TABLE "Opportunity" ADD COLUMN     "saleType" "SaleType";

-- AlterTable
ALTER TABLE "OpportunityLine" ADD COLUMN     "deliveredBy" TEXT,
ADD COLUMN     "deliveredOn" DATE,
ADD COLUMN     "warrantyEndsOn" DATE;

-- AlterTable
ALTER TABLE "Project" ADD COLUMN     "goLiveOn" DATE,
ADD COLUMN     "supportEndsOn" DATE;

-- AlterTable
ALTER TABLE "SalesTask" ADD COLUMN     "milestoneId" TEXT;

-- CreateTable
CREATE TABLE "ProjectChange" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT,
    "askedOn" DATE NOT NULL,
    "extraCost" DECIMAL(14,2),
    "extraDays" INTEGER,
    "decision" "ProjectChangeDecision" NOT NULL DEFAULT 'WAITING',
    "decidedOn" DATE,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProjectChange_projectId_askedOn_idx" ON "ProjectChange"("projectId", "askedOn");

-- CreateIndex
CREATE INDEX "SalesTask_milestoneId_idx" ON "SalesTask"("milestoneId");

-- AddForeignKey
ALTER TABLE "SalesTask" ADD CONSTRAINT "SalesTask_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "ProjectMilestone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectChange" ADD CONSTRAINT "ProjectChange_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
UPDATE "Opportunity" SET "saleType" = 'PROJECT' WHERE "status" = 'WON' AND "id" IN (SELECT "opportunityId" FROM "Project");
