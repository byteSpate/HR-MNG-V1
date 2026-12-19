#!/usr/bin/env bash
#
# Runs the race tests (`*.db.test.ts`) on a new local PostgreSQL in Docker,
# then removes it. Extra arguments go to vitest, for example a file name.

set -euo pipefail
cd "$(dirname "$0")/.."
source scripts/local-pg.sh

start_pg
migrated_db app_race_test
RACE_TEST_DATABASE_URL="${PG_URL}/app_race_test" npx vitest run --config vitest.db.config.ts "$@"
