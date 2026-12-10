-- More phone numbers for one contact (owner, 2026-12-10). The main number stays in "phone".
ALTER TABLE "SalesContact" ADD COLUMN "otherPhones" TEXT[] DEFAULT ARRAY[]::TEXT[];
