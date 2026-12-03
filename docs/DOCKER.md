# Docker workflows

The frontend (`vhouse`) and standalone API (`vhouse-backend`) have independent Compose projects. Start the API first: it creates the shared network. The frontend calls `http://api:4000` inside Docker, while browsers use the frontend's same-origin `/api` proxy.

## Local development

Start both checkouts in dependency order and verify the frontend API proxy:

```sh
./scripts/docker-dev.sh up
./scripts/docker-dev.sh status
# Stop only these two projects, preserving volumes:
./scripts/docker-dev.sh down
```

The script defaults to the sibling `../vhouse-backend` checkout. Set `VHOUSE_BACKEND_DIR` for another location. It waits for PostgreSQL, API migrations/readiness and Next.js before testing `/api/health` through the frontend. `WEB_PORT`, `API_PORT` and `VHOUSE_DEV_NETWORK` are inherited by both projects. A failed startup leaves containers and volumes available for inspection; it does not delete data. Requires Docker Compose v2 with `up --wait` support.

Manual equivalent:

```sh
cd /home/tgp-dev/Documents/vhouse-backend
docker compose -f docker-compose.dev.yml up --build -d

cd /home/tgp-dev/Documents/vhouse
docker compose -f docker-compose.dev.yml up --build -d
```

Open **http://localhost:3100**. API health is **http://localhost:4100/health**. Ports bind only to loopback. `WEB_PORT` (set consistently in both commands), `API_PORT`, and `VHOUSE_DEV_NETWORK` can be overridden. Use `localhost`, not `127.0.0.1`, for the frontend origin unless `APP_ORIGIN` is adjusted too.

Development bind-mounts source for Next.js hot reload and `tsx watch`. Named volumes isolate container dependencies, generated Prisma code, the Next build cache, and PostgreSQL data from the host. This database is separate from the existing host SQLite database; startup applies PostgreSQL migrations without resetting or seeding data.

Optional fictional local demo data:

```sh
cd /home/tgp-dev/Documents/vhouse-backend
docker compose -f docker-compose.dev.yml exec api npm run seed
```

Run the seed only when you want demo fixtures. For ordinary code changes no rebuild is needed. After changing a lockfile, refresh that project's dependency volume and restart its service:

```sh
# In vhouse-backend:
docker compose -f docker-compose.dev.yml run --rm --no-deps api npm ci
docker compose -f docker-compose.dev.yml restart api
# In vhouse:
docker compose -f docker-compose.dev.yml run --rm --no-deps web npm ci
docker compose -f docker-compose.dev.yml restart web
```

After a schema/migration change, restart the API so it regenerates the PostgreSQL client and runs checked-in migrations. Add migrations for schema changes; do not use destructive schema resets against an existing volume.

```sh
docker compose -f docker-compose.dev.yml ps
docker compose -f docker-compose.dev.yml logs --tail=80
# In each repository; stop containers and preserve data:
docker compose -f docker-compose.dev.yml down
```

`down -v` deletes database/dependency volumes and is not part of the normal workflow. The existing native services on ports 3000/4000 and other Docker projects are independent.

## Production-style images

Copy `vhouse-backend/docker.env.example` to `docker.env` and set a random URL-safe database password, the frontend origin, and the cookie policy for that origin. Keep the environment file private.

```sh
cd /home/tgp-dev/Documents/vhouse-backend
docker compose --env-file docker.env up --build -d

cd /home/tgp-dev/Documents/vhouse
docker compose up --build -d
```

`compose.yaml` is the canonical production file in each repo; `docker-compose.yml` includes it for compatibility. Production and development use different projects, networks and database volumes. Both frontend modes default to port 3100, so stop the development frontend first or choose a different `WEB_PORT` and matching `APP_ORIGIN`.

The standalone API production Compose keeps PostgreSQL and API ports private, waits for database health, and runs migrations before API startup. Put an HTTPS reverse proxy in front of the frontend for a public deployment. The previously existing self-contained frontend + API + PostgreSQL + Caddy deployment remains available as `compose.fullstack.yaml`; see `DEPLOYMENT.md` for those commands.

To rebuild only the current frontend production image without replacing local dev:

```sh
cd /home/tgp-dev/Documents/vhouse
docker compose build web
```

## Runtime checks

After startup, `curl -f http://localhost:3100/api/health` must return `{"status":"ok"}`. This passes through Next.js to the API's database-backed health check. The API waits for PostgreSQL's TCP readiness (including initialization completing), applies existing migrations, and gets a 30-second shutdown grace period to finish work. The web service also gets a 30-second grace period.

The local setup follows the JamJoys pattern of source mounts, isolated dependency volumes, health checks and a dedicated shared API network. JamJoys containers, networks, database volumes and secrets are independent and are not changed by these commands.
