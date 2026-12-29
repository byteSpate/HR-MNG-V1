-- A KPI that the app counts can start earlier than its period. Empty means the period's first day, as before.
ALTER TABLE "KpiLine" ADD COLUMN     "countFrom" DATE;
