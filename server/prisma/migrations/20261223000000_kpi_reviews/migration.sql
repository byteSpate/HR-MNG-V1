-- CreateEnum
CREATE TYPE "KpiReviewKind" AS ENUM ('MONTHLY', 'FINAL');

-- AlterTable
ALTER TABLE "KpiScorecard" ADD COLUMN     "finalizedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "KpiReview" (
    "id" TEXT NOT NULL,
    "scorecardId" TEXT NOT NULL,
    "kind" "KpiReviewKind" NOT NULL,
    "month" DATE NOT NULL,
    "version" INTEGER NOT NULL,
    "score" DECIMAL(5,2) NOT NULL,
    "measuredMarks" DECIMAL(5,2) NOT NULL,
    "rating" TEXT,
    "snapshot" JSONB NOT NULL,
    "comment" TEXT,
    "reason" TEXT,
    "reviewedBy" TEXT NOT NULL,
    "reviewerName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "agreed" BOOLEAN,
    "reply" TEXT,
    "repliedAt" TIMESTAMP(3),
    "reopenedAt" TIMESTAMP(3),
    "reopenedBy" TEXT,
    "reopenReason" TEXT,

    CONSTRAINT "KpiReview_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "KpiReview_scorecardId_kind_month_version_key" ON "KpiReview"("scorecardId", "kind", "month", "version");

-- AddForeignKey
ALTER TABLE "KpiReview" ADD CONSTRAINT "KpiReview_scorecardId_fkey" FOREIGN KEY ("scorecardId") REFERENCES "KpiScorecard"("id") ON DELETE CASCADE ON UPDATE CASCADE;
