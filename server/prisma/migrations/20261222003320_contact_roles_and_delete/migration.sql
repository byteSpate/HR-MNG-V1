-- AlterTable
ALTER TABLE "SalesContact" ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "deletedBy" TEXT,
ADD COLUMN     "isChampion" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isEconomicBuyer" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "SalesContact_salesAccountId_deletedAt_idx" ON "SalesContact"("salesAccountId", "deletedAt");
