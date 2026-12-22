-- CreateEnum
CREATE TYPE "KpiEntryStatus" AS ENUM ('WAITING', 'ACCEPTED', 'REFUSED');

-- CreateTable
CREATE TABLE "KpiEntry" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "checkpointId" TEXT,
    "doneOn" DATE NOT NULL,
    "quantity" DECIMAL(14,2),
    "part" INTEGER,
    "whole" INTEGER,
    "proofUrl" TEXT NOT NULL,
    "note" TEXT,
    "status" "KpiEntryStatus" NOT NULL DEFAULT 'WAITING',
    "decidedBy" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionReason" TEXT,
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KpiEntry_lineId_status_idx" ON "KpiEntry"("lineId", "status");

-- CreateIndex
CREATE INDEX "KpiEntry_checkpointId_idx" ON "KpiEntry"("checkpointId");

-- AddForeignKey
ALTER TABLE "KpiEntry" ADD CONSTRAINT "KpiEntry_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "KpiLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiEntry" ADD CONSTRAINT "KpiEntry_checkpointId_fkey" FOREIGN KEY ("checkpointId") REFERENCES "KpiCheckpoint"("id") ON DELETE CASCADE ON UPDATE CASCADE;
