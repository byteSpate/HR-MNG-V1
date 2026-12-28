-- CreateEnum
CREATE TYPE "KpiScorecardStatus" AS ENUM ('DRAFT', 'ACTIVE');

-- CreateEnum
CREATE TYPE "KpiLineKind" AS ENUM ('COUNT', 'RATE', 'DELIVERABLE');

-- CreateTable
CREATE TABLE "KpiPeriod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsOn" DATE NOT NULL,
    "endsOn" DATE NOT NULL,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiScorecard" (
    "id" TEXT NOT NULL,
    "periodId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "status" "KpiScorecardStatus" NOT NULL DEFAULT 'DRAFT',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "startedAt" TIMESTAMP(3),
    "startedBy" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiScorecard_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiLine" (
    "id" TEXT NOT NULL,
    "scorecardId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "kind" "KpiLineKind" NOT NULL,
    "unit" TEXT,
    "target" DECIMAL(14,2),
    "marks" DECIMAL(5,2) NOT NULL,
    "metricKey" TEXT,
    "metricVersion" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KpiLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KpiCheckpoint" (
    "id" TEXT NOT NULL,
    "lineId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "dueOn" DATE NOT NULL,
    "planned" DECIMAL(14,2),
    "marks" DECIMAL(5,2),

    CONSTRAINT "KpiCheckpoint_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KpiPeriod_name_key" ON "KpiPeriod"("name");

-- CreateIndex
CREATE INDEX "KpiScorecard_employeeId_idx" ON "KpiScorecard"("employeeId");

-- CreateIndex
CREATE UNIQUE INDEX "KpiScorecard_periodId_employeeId_key" ON "KpiScorecard"("periodId", "employeeId");

-- CreateIndex
CREATE INDEX "KpiLine_scorecardId_position_idx" ON "KpiLine"("scorecardId", "position");

-- CreateIndex
CREATE INDEX "KpiCheckpoint_lineId_dueOn_idx" ON "KpiCheckpoint"("lineId", "dueOn");

-- AddForeignKey
ALTER TABLE "KpiScorecard" ADD CONSTRAINT "KpiScorecard_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "KpiPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiScorecard" ADD CONSTRAINT "KpiScorecard_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiLine" ADD CONSTRAINT "KpiLine_scorecardId_fkey" FOREIGN KEY ("scorecardId") REFERENCES "KpiScorecard"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KpiCheckpoint" ADD CONSTRAINT "KpiCheckpoint_lineId_fkey" FOREIGN KEY ("lineId") REFERENCES "KpiLine"("id") ON DELETE CASCADE ON UPDATE CASCADE;
