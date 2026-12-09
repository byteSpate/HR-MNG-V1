-- Legacy (the original black and white look) is the default theme. Everyone
-- keeps the look they already know, and is offered the new themes once.
ALTER TABLE "User" ALTER COLUMN "theme" SET DEFAULT 'LEGACY';
UPDATE "User" SET "theme" = 'LEGACY';

-- When the person closed the one-time "choose your colours" window. Empty
-- means they have not seen it yet, so every existing account sees it once.
ALTER TABLE "User" ADD COLUMN "themeIntroSeenAt" TIMESTAMP(3);
