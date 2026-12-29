-- Important announcements open in front of people and go to their email.
-- Old announcements stay normal, so nothing old pops up or is emailed.
ALTER TABLE "Announcement" ADD COLUMN     "emailedAt" TIMESTAMP(3),
ADD COLUMN     "isImportant" BOOLEAN NOT NULL DEFAULT false;
