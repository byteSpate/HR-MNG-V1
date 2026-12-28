-- CreateEnum
CREATE TYPE "GuideLanguage" AS ENUM ('EN', 'BN');

-- CreateTable
CREATE TABLE "GuideMark" (
    "userId" TEXT NOT NULL,
    "guide" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuideMark_pkey" PRIMARY KEY ("userId","guide","step")
);

-- CreateTable
CREATE TABLE "GuideSetting" (
    "userId" TEXT NOT NULL,
    "language" "GuideLanguage" NOT NULL,

    CONSTRAINT "GuideSetting_pkey" PRIMARY KEY ("userId")
);

-- AddForeignKey
ALTER TABLE "GuideMark" ADD CONSTRAINT "GuideMark_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuideSetting" ADD CONSTRAINT "GuideSetting_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
