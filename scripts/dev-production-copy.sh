#!/usr/bin/env bash
# Run the API and web app against the local copy of production made by dev-db-from-production.sh.
# Switch back with `npm run db:setup`, which regenerates the SQLite client.
set -euo pipefail
cd "$(dirname "$0")/.."
env_file=apps/api/.env.production-copy
[[ -f "$env_file" ]] || { echo "Run npm run db:production-copy first, then save its DATABASE_URL in $env_file." >&2; exit 1; }
set -a; . "./$env_file"; set +a
[[ "$DATABASE_URL" == postgres* ]] || { echo "$env_file must set a PostgreSQL DATABASE_URL." >&2; exit 1; }
docker start "${VHOUSE_DEV_DB_CONTAINER:-vhouse-dev-postgres}" >/dev/null
npm exec -w @vhouse/api -- prisma generate
exec npm run dev
