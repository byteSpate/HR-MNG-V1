-- Which team a person sells for: the app team or the network team.
-- Empty means both, so nobody loses anything before HR picks one.
ALTER TABLE "Employee" ADD COLUMN "salesTeam" "SalesTrack";

UPDATE "Employee" AS e
SET "salesTeam" = CASE d."name"
  WHEN 'Software Development' THEN 'SOFTWARE_DEVELOPMENT'::"SalesTrack"
  WHEN 'Network & Security' THEN 'NETWORKING'::"SalesTrack"
END
FROM "Department" AS d
WHERE d."id" = e."departmentId" AND d."name" IN ('Software Development', 'Network & Security');

-- These two KPIs now also count the deals a person shares with their own team.
-- A final score keeps the rule it was made with.
UPDATE "KpiLine" AS l
SET "metricVersion" = 2
FROM "KpiScorecard" AS s
WHERE s."id" = l."scorecardId" AND s."finalizedAt" IS NULL
  AND l."metricKey" IN ('OPPORTUNITIES_WON', 'OPPORTUNITIES_OPENED');
