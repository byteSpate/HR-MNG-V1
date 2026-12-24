#!/usr/bin/env bash
# Runs the app for checking, on a database that exists on this computer only.
#
#   start.sh db       new throwaway database, migrated and seeded
#   start.sh server   API on http://localhost:4100   (keeps running)
#   start.sh client   app on http://localhost:3100   (keeps running)
#   start.sh staff    adds a demo manager and employee (server must be running)
#   start.sh stop     removes the database
#
# Every address is written here and wins over server/.env, which can point at
# a shared online database. Email and file uploads are switched off.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
DB_NAME="hr-verify-db"
DB_PORT=55480

export DATABASE_URL="postgresql://postgres:local_only@127.0.0.1:${DB_PORT}/hr_verify"
export PORT=4100 CLIENT_ORIGIN=http://localhost:3100 CORS_ORIGINS=http://localhost:3100
export JWT_ACCESS_SECRET=verify-only-access-secret JWT_REFRESH_SECRET=verify-only-refresh-secret
ATTENDANCE_GO_LIVE="$(date +%Y-%m-%d)"
export ATTENDANCE_GO_LIVE SALES_GO_LIVE=2026-01-01
export SMTP_HOST="" SMTP_USER="" SMTP_PASS="" EMAIL_FROM=""
export CLOUDINARY_CLOUD_NAME="" CLOUDINARY_API_KEY="" CLOUDINARY_API_SECRET=""
export PAYSLIP_STORAGE_DIR="${TMPDIR:-/tmp}/hr-verify-payslips"

case "${1:-}" in
  db)
    docker rm -f "$DB_NAME" >/dev/null 2>&1 || true
    docker run -d --name "$DB_NAME" -e POSTGRES_PASSWORD=local_only -e POSTGRES_DB=hr_verify \
      -p "127.0.0.1:${DB_PORT}:5432" postgres:17-alpine >/dev/null
    for _ in $(seq 60); do
      docker exec "$DB_NAME" pg_isready -q -h 127.0.0.1 -U postgres && break
      sleep 1
    done
    cd "$ROOT/server"
    npx prisma generate >/dev/null
    npx prisma migrate deploy | tail -2
    npx tsx prisma/seed.ts
    ;;
  server) cd "$ROOT/server" && exec npx tsx watch src/index.ts ;;
  client)
    cd "$ROOT/client"
    export API_ORIGIN=http://localhost:4100 NEXT_PUBLIC_API_URL=http://localhost:4100
    exec npx next dev -p 3100
    ;;
  staff) exec node "$HERE/staff.mjs" ;;
  stop) docker rm -f "$DB_NAME" ;;
  *) sed -n '2,9p' "$0"; exit 2 ;;
esac
