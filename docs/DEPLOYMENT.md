# Deploy vhouse

Use a Linux server with Docker Engine and Docker Compose. Point the production hostname at the server and allow inbound TCP ports 80 and 443. Caddy obtains and renews the site's TLS certificate. PostgreSQL, NestJS and Next.js use the internal Compose network.

## Configure and start

```sh
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
openssl rand -hex 32
```

Put the generated value in `POSTGRES_PASSWORD` in `deploy/.env`. Set `APP_ORIGIN` to the public HTTPS origin and `CADDY_SITE_ADDRESS` to its hostname. Keep `COOKIE_SECURE` enabled. The hexadecimal password can be used directly in the PostgreSQL connection URL. Keep the environment file on the deployment host.

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env up --build -d
docker compose -f compose.fullstack.yaml --env-file deploy/.env ps -a
docker compose -f compose.fullstack.yaml --env-file deploy/.env logs migrate
curl --fail --show-error https://vhouse.example.com/api/health
```

Replace the example hostname in the last command. The migration service applies checked-in PostgreSQL migrations and exits. The API starts after migrations succeed. Open the site over HTTPS, register an account, and confirm that the maker dashboard loads. Production starts with an empty database. Recruit the first makers and projects before announcing the launch.

## Update and back up

Back up PostgreSQL before deploying a revision with database changes. Store a copy outside the server with access limited to operators.

```sh
(umask 077 && docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres pg_dump -U shipir -Fc shipir > shipir.dump)
docker compose -f compose.fullstack.yaml --env-file deploy/.env up --build -d
docker compose -f compose.fullstack.yaml --env-file deploy/.env logs migrate
```

Keep the Compose project name stable across releases. Its named volumes store PostgreSQL data and Caddy certificates.

Rehearse the restore in an isolated database. This example creates a fresh database in the PostgreSQL container for inspection.

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres createdb -U shipir shipir_restore
docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres pg_restore -U shipir --exit-on-error -d shipir_restore < shipir.dump
```

Verify database health and exercise sign-in after each deployment. Configure uptime checks and recurring backups on the hosting service, and assign ownership for moderation, account recovery and incident response before opening public registration.

If a PostgreSQL database already contains the pre-Reply schema and has no Prisma migration history, back it up and verify its schema matches `20261130000000_initial`. Record that migration before deploying so Prisma can apply the Reply migration to the existing data.

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env build migrate
docker compose -f compose.fullstack.yaml --env-file deploy/.env up -d --wait postgres
docker compose -f compose.fullstack.yaml --env-file deploy/.env run --rm migrate npm exec -w @vhouse/api -- \
  prisma migrate resolve --applied 20261130000000_initial --schema prisma/schema.postgresql.prisma
```

## Local SQLite

Use the README's local commands to work with SQLite. The default `file:./shipir.db` resolves to `apps/api/prisma/shipir.db`. Run `npm run db:setup` to regenerate the SQLite client and apply the Reply table and nullable project-kind column to an existing local database. The SQLite adapter uses the same millisecond timestamp format as the earlier Prisma client.

Update both Prisma schemas when changing the data model and check in the PostgreSQL migration. The API build selects the client provider from `DATABASE_URL`. Compose builds for PostgreSQL, and the default local build uses SQLite.
