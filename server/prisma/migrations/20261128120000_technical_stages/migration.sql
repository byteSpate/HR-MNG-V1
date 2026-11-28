-- Technical Stage (owner, 2026-11-28): both tracks move to a new stage list.
-- The columns pass through text so each old value can be mapped by track.
-- Old History rows keep their old values on purpose.

ALTER TABLE "Opportunity" ALTER COLUMN "stage" TYPE TEXT;
ALTER TABLE "OpportunityQuote" ALTER COLUMN "stage" TYPE TEXT;
ALTER TABLE "OpportunityDocumentLink" ALTER COLUMN "stage" TYPE TEXT;
DROP TYPE "OpportunityStage";

UPDATE "Opportunity" SET "stage" = CASE
  WHEN "stage" IN ('ASSIGNED_QUALIFIED', 'REQUIREMENT_RECEIVED') THEN 'ON_DECK'
  WHEN "track" = 'NETWORKING' THEN CASE "stage"
    WHEN 'DISCOVERY_DESIGN' THEN 'DISCOVERY_QUALIFICATION'
    WHEN 'REQUIREMENT_GATHERING' THEN 'DISCOVERY_QUALIFICATION'
    WHEN 'TECHNICAL_VALIDATION' THEN 'DEMO_POC'
    WHEN 'PO_RECEIVED' THEN 'TECHNICAL_WIN'
    ELSE 'BID_SUBMISSION'
  END
  ELSE CASE "stage"
    WHEN 'REQUIREMENT_GATHERING' THEN 'REQUIREMENT_GATHERING'
    WHEN 'BRD_SENT' THEN 'BRD_SRS'
    WHEN 'SRS_SENT' THEN 'BRD_SRS'
    ELSE 'PROPOSAL_SUBMISSION'
  END
END;

-- A quote keeps the stage it was given at, in the new words.
UPDATE "OpportunityQuote" AS q SET "stage" = CASE
  WHEN q."stage" IN ('ASSIGNED_QUALIFIED', 'REQUIREMENT_RECEIVED') THEN 'ON_DECK'
  WHEN q."stage" = 'REQUIREMENT_GATHERING' THEN
    CASE WHEN o."track" = 'NETWORKING' THEN 'DISCOVERY_QUALIFICATION' ELSE 'REQUIREMENT_GATHERING' END
  WHEN q."stage" = 'DISCOVERY_DESIGN' THEN 'DISCOVERY_QUALIFICATION'
  WHEN q."stage" = 'TECHNICAL_VALIDATION' THEN 'DEMO_POC'
  WHEN q."stage" IN ('BRD_SENT', 'SRS_SENT') THEN 'BRD_SRS'
  WHEN q."stage" = 'PO_RECEIVED' THEN 'TECHNICAL_WIN'
  WHEN o."track" = 'NETWORKING' THEN 'BID_SUBMISSION'
  ELSE 'PROPOSAL_SUBMISSION'
END
FROM "Opportunity" AS o WHERE o."id" = q."opportunityId";

-- Design files move to Solutioning, the stage that now has the Design files box.
UPDATE "OpportunityDocumentLink" AS d SET "stage" = CASE
  WHEN d."stage" IN ('ASSIGNED_QUALIFIED', 'REQUIREMENT_RECEIVED') THEN
    CASE WHEN o."track" = 'NETWORKING' THEN 'ON_DECK' ELSE 'REQUIREMENT_GATHERING' END
  WHEN d."stage" = 'REQUIREMENT_GATHERING' THEN
    CASE WHEN o."track" = 'NETWORKING' THEN 'DISCOVERY_QUALIFICATION' ELSE 'REQUIREMENT_GATHERING' END
  WHEN d."stage" = 'DISCOVERY_DESIGN' THEN 'SOLUTIONING'
  WHEN d."stage" = 'TECHNICAL_VALIDATION' THEN 'DEMO_POC'
  WHEN d."stage" IN ('BRD_SENT', 'SRS_SENT') THEN 'BRD_SRS'
  WHEN d."stage" = 'PO_RECEIVED' THEN 'TECHNICAL_WIN'
  WHEN o."track" = 'NETWORKING' THEN 'BID_SUBMISSION'
  ELSE 'PROPOSAL_SUBMISSION'
END
FROM "Opportunity" AS o WHERE o."id" = d."opportunityId";

CREATE TYPE "OpportunityStage" AS ENUM (
  'ON_DECK', 'DISCOVERY_QUALIFICATION', 'REQUIREMENT_GATHERING', 'SOLUTIONING', 'BRD_SRS',
  'DEMO_POC', 'BID_SUBMISSION', 'PROPOSAL_SUBMISSION', 'TECHNICAL_WIN', 'TECHNICAL_LOSS'
);

ALTER TABLE "Opportunity" ALTER COLUMN "stage" TYPE "OpportunityStage" USING "stage"::"OpportunityStage";
ALTER TABLE "OpportunityQuote" ALTER COLUMN "stage" TYPE "OpportunityStage" USING "stage"::"OpportunityStage";
ALTER TABLE "OpportunityDocumentLink" ALTER COLUMN "stage" TYPE "OpportunityStage" USING "stage"::"OpportunityStage";
