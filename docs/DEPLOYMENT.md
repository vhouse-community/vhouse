# Deploy vhouse

Use a Linux server with Docker Engine and Docker Compose. Point the production hostname at the server and allow inbound TCP ports 80 and 443. Caddy obtains and renews the site's TLS certificate. PostgreSQL, NestJS and Next.js use the internal Compose network.

## GitHub Actions production release

The **Deploy production** workflow prepares a release after monorepo CI passes on `main`, or through **Run workflow**. CI verifies the API, frontend and admin panel together. The workflow records one commit SHA for every service. The production reviewer selects **Review deployments** to approve the deploy job. If `main` advances before deployment starts on the host, start a new run to review the new revision.

The deploy job targets the existing `vhouse` Compose project. Configure the `production` GitHub environment to allow only `main`, require a reviewer, and disable administrator bypass. Add these environment settings:

| Kind | Name | Value |
| --- | --- | --- |
| Variable | `DEPLOY_HOST` | Reachable production SSH hostname or IP |
| Variable | `DEPLOY_USER` | SSH account authorized to run the release gateway |
| Secret | `DEPLOY_SSH_KEY` | Dedicated private SSH key authorized for the deploy user |
| Secret | `DEPLOY_SSH_KNOWN_HOSTS` | SSH host key entry verified against the server |

The host uses one Git checkout at `/opt/vhouse/web` (including `apps/api`) and `/opt/vhouse/production.env` for Compose settings. The environment file supplies the database password, public origin, and `VHOUSE_CADDYFILE` path. Keep Git fetch credentials and production configuration on the host.

Install `deploy/authorized-release.sh` as root at `/usr/local/sbin/vhouse-approved-release` with mode `0755`. Give the deploy account passwordless sudo permission for just this command with zero arguments. Prefix the SSH public key entry with `restrict,command="sudo -n /usr/local/sbin/vhouse-approved-release"`. This key submits one monorepo commit SHA and the deploy job’s short-lived GitHub token over stdin. The gateway verifies the SHA, signs in to GHCR with the job token, and runs the release script from the verified commit. Update the installed gateway before deploying the workflow that sends credentials.

Disable `vhouse-release.timer` and any other scheduler that invokes the old release script before switching to GitHub Actions, so every release goes through approval. CI builds the four Linux/amd64 images off-host and publishes revision-tagged images to `ghcr.io/vhouse-community/vhouse`. The production job pulls and pins all four digests, verifies their revision and component labels and checks free Docker storage. Existing PostgreSQL must be healthy and a nonempty backup must succeed. It runs migrations alone while the old application remains running, then starts the new API and waits for health before replacing the web/admin and checking HTTPS. Changes must be backward-compatible across that migration window. It never falls back to building on the VPS.

Keep the GHCR package private and grant this repository Actions read access under the package settings. The approved deploy job requests `packages: read`. The gateway stores its registry login in a temporary root-only Docker configuration for image pulls and removes it when the release command exits. The production host also needs outbound access to GHCR, Linux/amd64, existing PostgreSQL/Caddy images and at least 5 GiB of free Docker storage before each image pull and sufficient disk space for a database backup. A failed pull or metadata/disk preflight aborts before replacing a running container. Do not retry on a resource-starved host.

If the host checkout carries local edits, `deploy/release.sh` stashes them with a timestamped message before checking out the approved revisions, so an approved release is not blocked by a dirty working tree. Review the stash on the host afterwards and drop it when the edits are not needed.

## Configure and start

```sh
cp deploy/.env.example deploy/.env
chmod 600 deploy/.env
openssl rand -hex 32
```

Put the generated value in `POSTGRES_PASSWORD` in `deploy/.env`. Set `APP_ORIGIN` to the public HTTPS origin and `CADDY_SITE_ADDRESS` to its hostname. Keep `COOKIE_SECURE` enabled. The hexadecimal password can be used directly in the PostgreSQL connection URL. Keep the environment file on the deployment host.

### Search engines, crawlers and the installable app

The web service uses `APP_ORIGIN` for canonical URLs, `sitemap.xml`, `robots.txt`, `llms.txt`, `llms-full.txt` and the web app manifest. Search engines and AI crawlers may read every public page. Accounts, drafts, messages and editing routes are disallowed.

To verify Google Search Console, add a **URL prefix** property for the public origin and choose the **HTML tag** method. Put the `content` value in `GOOGLE_SITE_VERIFICATION` in the environment file and redeploy. Separate several tokens with commas. After verification, submit `sitemap.xml` under **Sitemaps**. A **Domain** property uses a DNS TXT record instead and needs no deployment.

`public/sw.js` is served without caching so that updates reach installed apps. To change the install screenshots or icons, run `node apps/web/scripts/pwa-assets.mjs` and replace the files in `apps/web/public/pwa/screenshots/`.

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env up --build -d
docker compose -f compose.fullstack.yaml --env-file deploy/.env ps -a
docker compose -f compose.fullstack.yaml --env-file deploy/.env logs migrate
curl --fail --show-error https://vhouse.example.com/api/health
```

Replace the example hostname in the last command. The migration service applies checked-in PostgreSQL migrations and exits. The API starts after migrations succeed. Open the site over HTTPS, register an account, and confirm that the maker dashboard loads. Production starts with an empty database. Recruit the first makers and projects before announcing the launch.

## Email verification and social sign-in

Manual sign-up sends a six-digit verification code through Resend. Add **RESEND_API_KEY** and a verified **RESEND_FROM** sender to the API environment. Generate independent values for **AUTH_CODE_PEPPER** and **OAUTH_STATE_SECRET** using the command openssl rand -hex 32; keep them stable across API restarts.

Leave **VIBE_START_DATE** empty in production. The cup then stays hidden until an admin sets its dates and switches it on in the admin panel.

Set **TRUST_PROXY_HOPS** on the API to the number of trusted proxies between the visitor and the API, including the Next.js server. Write limits and the cup's network hints use the visitor address. With a wrong value they see one proxy address for everyone, or an address the visitor can fake.

For admin-managed outbound integrations, use a dedicated **INTEGRATION_ENCRYPTION_KEY** from `openssl rand -hex 32` when possible and keep it stable across API restarts. If it is omitted, the API derives a separate key with HKDF from `AUTH_CODE_PEPPER` or the required `OAUTH_COOKIE_KEYS`; keep whichever source is used stable too. The ciphertext records which key source encrypted it, so adding a dedicated key later does not break existing integrations. Telegram bot tokens entered in the admin panel are encrypted in the database. After deployment, open **اتصال‌های بیرونی**, register a Telegram group that has Topics enabled, select the content it should receive, and activate it. The bot must be a group admin with **Manage Topics**. Activation verifies bot access, creates a topic for each selected kind of content without a topic ID, and closes the configured topics so that members chat in General. New content is queued on publication. Existing content is sent only when an admin uses the one-time button. The updates topic announces each production release: `deploy/release.sh` queues the notes after the health checks pass, using the format in [AGENTS.md](../AGENTS.md#release-notes). Channels are not supported; the `20261225120000_telegram_topics` migration turns off every existing Telegram destination until a group is set. Run the PostgreSQL migration before starting the updated API. The API host needs HTTPS access to `api.telegram.org`. The local Docker Compose API supports a reachable HTTP CONNECT proxy for Telegram through `TELEGRAM_HTTPS_PROXY` on Node 24.

To enable Google and GitHub, set **GOOGLE_CLIENT_ID**, **GOOGLE_CLIENT_SECRET**, **GITHUB_CLIENT_ID**, and **GITHUB_CLIENT_SECRET**. Register these exact callback URLs with each provider, replacing the hostname with the public site:

- Google: https://vhouse.example.com/api/auth/oauth/google/callback
- GitHub: https://vhouse.example.com/api/auth/oauth/github/callback

The Google flow requests OpenID Connect email and profile claims. GitHub requests read-only profile and email access. The buttons remain unavailable until the corresponding credentials are set. Local development uses the same callback paths under the configured **APP_ORIGIN**.

## Update and back up

Back up PostgreSQL before deploying a revision with database changes. Store a copy outside the server with access limited to operators.

```sh
(umask 077 && docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres pg_dump -U vhouse -Fc vhouse > vhouse.dump)
docker compose -f compose.fullstack.yaml --env-file deploy/.env up --build -d
docker compose -f compose.fullstack.yaml --env-file deploy/.env logs migrate
```

Keep the Compose project name stable across releases. Its named volumes store PostgreSQL data and Caddy certificates.

Rehearse the restore in an isolated database. This example creates a fresh database in the PostgreSQL container for inspection.

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres createdb -U vhouse vhouse_restore
docker compose -f compose.fullstack.yaml --env-file deploy/.env exec -T postgres pg_restore -U vhouse --exit-on-error -d vhouse_restore < vhouse.dump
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

Use the README's local commands to work with SQLite. The default `file:./vhouse.db` resolves to `apps/api/prisma/vhouse.db`. Run `npm run db:setup` to regenerate the SQLite client and apply the Reply table and nullable project-kind column to an existing local database. The SQLite adapter uses the same millisecond timestamp format as the earlier Prisma client.

Update both Prisma schemas when changing the data model and check in the PostgreSQL migration. The API build selects the client provider from `DATABASE_URL`. Compose builds for PostgreSQL, and the default local build uses SQLite.

## OAuth for the bundled MCP API

The MCP integration requires the API from this checkout and the OAuth, draft, deployment-request, and API-key migrations. Generate production OAuth signing/cookie keys with `scripts/oauth-keys.mjs` into a private file, load `OAUTH_JWKS` and `OAUTH_COOKIE_KEYS` into the API environment, and preserve the well-known discovery routes. API keys use the same MCP endpoint and standard bearer header. See [MCP production setup](MCP.md#production-setup).

## Repository consolidation

The former backend repository is incorporated into `apps/api`. All services build with the repository root as their Docker context; `deploy/compose.production.yaml` only overrides edge configuration. No backend Git checkout or `VHOUSE_BACKEND_DIR` is required. Install the current `deploy/authorized-release.sh` on the host when upgrading from the former two-SHA release gateway. Keep the Compose project name `vhouse`, the existing environment file and database volumes unchanged. See [the migration record](BACKEND-MIGRATION.md).


### Profile image diagnostics

To investigate a failed profile save or private source-image conversion, inspect only the narrow media error telemetry (no filenames, user IDs, request bodies or original photo bytes):

```sh
docker compose -f compose.fullstack.yaml --env-file deploy/.env logs --since=24h api | grep -F '[ProfileMedia]'
```

The entry reports `operation=profile-save|photo-convert`, HTTP status and coarse request-size bucket. For a 413, distinguish the application's route-specific body limit from any proxy rejecting the request before it reaches the API. No matching API log is not proof that the upload succeeded. The private conversion path is session-authenticated, rate-limited, capped at 3 MiB of source bytes/40 MP, and rejects unavailable HEVC codecs with export-to-JPEG/PNG advice. Original source bytes are not stored.
