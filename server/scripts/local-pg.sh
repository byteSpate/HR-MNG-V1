# Sourced by test-db.sh and restore-drill.sh. Starts a PostgreSQL container
# that only this computer can reach, and removes it at the end.
#
# The address is written here and never read from .env, so these scripts
# cannot reach a shared or a production database.

PG_IMAGE="${PG_IMAGE:-postgres:17-alpine}"
PG_PORT="${PG_PORT:-55432}"
PG_NAME="hr-local-throwaway-$$"
PG_URL="postgresql://postgres:local_only@127.0.0.1:${PG_PORT}"

in_pg() { docker exec -i "$PG_NAME" "$@"; }

start_pg() {
  docker run -d --rm --name "$PG_NAME" -e POSTGRES_PASSWORD=local_only \
    -p "127.0.0.1:${PG_PORT}:5432" "$PG_IMAGE" >/dev/null
  trap 'docker rm -f "$PG_NAME" >/dev/null 2>&1 || true' EXIT
  for _ in $(seq 1 60); do
    # Over TCP: the image's first, temporary server listens on the socket only.
    if in_pg pg_isready -q -h 127.0.0.1 -U postgres; then return 0; fi
    sleep 1
  done
  echo "error: PostgreSQL did not start in 60 seconds" >&2
  return 1
}

# A new database with every migration applied, as a deploy would do it.
migrated_db() {
  in_pg createdb -U postgres "$1"
  DATABASE_URL="${PG_URL}/$1" npx prisma migrate deploy
}
