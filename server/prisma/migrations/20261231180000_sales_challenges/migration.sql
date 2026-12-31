-- CreateTable
CREATE TABLE "SalesChallenge" (
    "id" TEXT NOT NULL,
    "salesAccountId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "opportunityId" TEXT,
    "solvedAt" TIMESTAMP(3),
    "solvedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "deletedBy" TEXT,

    CONSTRAINT "SalesChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "SalesChallenge_salesAccountId_deletedAt_idx" ON "SalesChallenge"("salesAccountId", "deletedAt");

-- CreateIndex
CREATE INDEX "SalesChallenge_opportunityId_idx" ON "SalesChallenge"("opportunityId");

-- AddForeignKey
ALTER TABLE "SalesChallenge" ADD CONSTRAINT "SalesChallenge_salesAccountId_fkey" FOREIGN KEY ("salesAccountId") REFERENCES "SalesAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SalesChallenge" ADD CONSTRAINT "SalesChallenge_opportunityId_fkey" FOREIGN KEY ("opportunityId") REFERENCES "Opportunity"("id") ON DELETE SET NULL ON UPDATE CASCADE;
