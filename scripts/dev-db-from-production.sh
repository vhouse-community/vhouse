#!/usr/bin/env bash
# Copy the production PostgreSQL database into a local container for development testing.
#
#   VHOUSE_PROD_SSH=user@host scripts/dev-db-from-production.sh  # dump production over SSH, then restore
#   scripts/dev-db-from-production.sh FILE.dump  # restore an existing dump
#
# The dump and the container stay on this machine. Sessions, OAuth grants, API keys and
# pending email codes are removed after restore, so no production login or token works here.
# Point the local API at the copy with the DATABASE_URL this script prints, then run
# `npx prisma generate` in apps/api. Run `npm run db:setup -w @vhouse/api` to switch back to SQLite.
set -euo pipefail

host="${VHOUSE_PROD_SSH:-}"
container="${VHOUSE_DEV_DB_CONTAINER:-vhouse-dev-postgres}"
port="${VHOUSE_DEV_DB_PORT:-55434}"
data_dir="${VHOUSE_DEV_DATA_DIR:-$HOME/.local/share/vhouse-dev-data}"
umask 077
mkdir -p "$data_dir"

dump="${1:-}"
if [[ -z "$dump" ]]; then
  [[ -n "$host" ]] || { echo "Set VHOUSE_PROD_SSH to the production SSH target (user@host) from the DevOps runbook." >&2; exit 1; }
  dump="$data_dir/production-$(date -u +%Y%m%dT%H%M%SZ).dump"
  remote="vhouse-dev-copy.dump"
  echo "Dumping production on $host (sudo asks for your password)..."
  ssh -t "$host" "umask 077 && sudo docker exec shipir-postgres-1 pg_dump -U shipir -Fc shipir > ~/$remote"
  scp -q "$host:$remote" "$dump"
  ssh "$host" "rm -f ~/$remote"
fi
[[ -s "$dump" ]] || { echo "Dump $dump is missing or empty." >&2; exit 1; }

password_file="$data_dir/postgres-password"
[[ -s "$password_file" ]] || openssl rand -hex 24 > "$password_file"
password=$(cat "$password_file")

if ! docker inspect "$container" >/dev/null 2>&1; then
  docker run -d --name "$container" --restart unless-stopped \
    -p "127.0.0.1:$port:5432" -e POSTGRES_USER=shipir -e POSTGRES_PASSWORD="$password" -e POSTGRES_DB=shipir \
    -v "$container:/var/lib/postgresql/data" postgres:16-alpine >/dev/null
fi
docker start "$container" >/dev/null
# The init phase answers on the socket only; wait for the TCP listener of the real server.
until docker exec "$container" pg_isready -h 127.0.0.1 -U shipir -q; do sleep 1; done

echo "Restoring $dump into $container..."
docker exec "$container" psql -U shipir -d postgres -qc "DROP DATABASE IF EXISTS shipir WITH (FORCE)" -c "CREATE DATABASE shipir"
docker exec -i "$container" pg_restore -U shipir -d shipir --no-owner --no-privileges --exit-on-error < "$dump"
docker exec -i "$container" psql -U shipir -d shipir -qv ON_ERROR_STOP=1 <<'SQL'
DELETE FROM "Session";
DELETE FROM "OAuthRecord";
DELETE FROM "EmailVerification";
UPDATE "AgentApiKey" SET "revokedAt" = now() WHERE "revokedAt" IS NULL;
SQL

echo
echo "Development copy ready. Put this in apps/api/.env:"
echo "DATABASE_URL=\"postgresql://shipir:$password@127.0.0.1:$port/shipir\""
