#!/usr/bin/env bash
#
# A practice backup and restore on this computer, with made-up data.
# It proves that the steps work. It proves nothing about production backups.
# The full steps are in the private runbook, docs/performance/runbook-backup-and-recovery.md.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/local-pg.sh

WORK="$(mktemp -d)"
chmod 700 "$WORK"
start_pg
# One trap for both: the container and the dump file.
trap 'docker rm -f "$PG_NAME" >/dev/null 2>&1 || true; rm -rf "$WORK"' EXIT

SOURCE=drill_source_race_test
TARGET=drill_target_race_test

echo "==> Source database with made-up data"
migrated_db "$SOURCE"
RACE_TEST_DATABASE_URL="${PG_URL}/${SOURCE}" npx vitest run --config vitest.drill.config.ts

seconds() { date +%s.%N; }
took() { awk -v a="$1" -v b="$2" 'BEGIN { printf "%.1f s", b - a }'; }

echo "==> Backup"
t0=$(seconds)
in_pg pg_dump -U postgres --schema=public --no-owner --no-privileges --format=custom "$SOURCE" > "$WORK/drill.dump"
t1=$(seconds)

echo "==> Restore into a second, empty database"
in_pg createdb -U postgres "$TARGET"
tables=$(in_pg psql -U postgres -d "$TARGET" -Atc "SELECT count(*) FROM pg_tables WHERE schemaname = 'public'")
[ "$tables" = "0" ] || { echo "error: the target is not empty" >&2; exit 1; }
# The dump carries "CREATE SCHEMA public", which a new database already has.
in_pg psql -q -U postgres -d "$TARGET" -c 'DROP SCHEMA public'
t2=$(seconds)
in_pg pg_restore -U postgres --no-owner --no-privileges --exit-on-error -d "$TARGET" < "$WORK/drill.dump"
t3=$(seconds)

echo "==> Compare"
for db in "$SOURCE" "$TARGET"; do
  in_pg psql -U postgres -d "$db" -At -v ON_ERROR_STOP=1 < scripts/restore-checks.sql > "$WORK/$db.txt"
  in_pg pg_dump -U postgres --schema-only --schema=public --no-owner --no-privileges "$db" \
    | grep -vE '^\\(un)?restrict ' > "$WORK/$db.schema.sql"
done
cat "$WORK/$TARGET.txt"
diff "$WORK/$SOURCE.txt" "$WORK/$TARGET.txt"
diff "$WORK/$SOURCE.schema.sql" "$WORK/$TARGET.schema.sql"

echo "==> Same data and same structure"
echo "backup $(took "$t0" "$t1"), restore $(took "$t2" "$t3"), dump $(wc -c < "$WORK/drill.dump") bytes"
