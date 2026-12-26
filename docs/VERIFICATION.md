# Verification

vhouse exercises the local SQLite setup and the PostgreSQL deployment separately.

| Check | Coverage |
| --- | --- |
| `npm ci` and `npm audit` | Reproducible dependency install and registry advisory scan |
| `npm test` | Run the API and web unit suites in sequence |
| `npm run test:api` | Generate the SQLite Prisma client and run `apps/api/test/*.test.ts` |
| `npm run test:web` | Run `tests/*.test.ts` and `tests/*.test.tsx` |
| `npm run build` | Production NestJS and Next.js builds, TypeScript and route generation |
| `npm run test:e2e` | 11 Chromium tests covering LTR navigation and Persian content, keyboard and command search, reduced motion, failed-request recovery, launch and gallery filters, screenshot cards, vote rankings and tiers, registration, publishing and editing, analytics, profile editing, help requests, feedback, and build logs |
| `npm run test:review` | Chromium checks for blog writing, admin review, MCP approval, publication, access revocation, pausing submissions and profile photo formats/recovery |

The Chromium suite starts its own services on ports 4300 and 4400 and uses a temporary SQLite database. The mobile checks include keyboard navigation and long project text at 320px. On Ubuntu 26.04, install Chromium using the Ubuntu 24.04 Playwright build if the native platform is unrecognized.

```sh
PLAYWRIGHT_HOST_PLATFORM_OVERRIDE=ubuntu24.04-x64 npx playwright install chromium
```

The local seed contains fictional makers, products, project links, vote counts and analytics. The [deployment guide](DEPLOYMENT.md) covers the PostgreSQL and Caddy stack, HTTPS configuration, and backup and restore. Public DNS, hosting, and operating procedures are specific to the production environment.

All three PostgreSQL migrations applied on a fresh PostgreSQL 16 database. An upgrade fixture retained its existing project with a null kind. In the earlier two-migration deployment check, a custom-format dump restored a maker fixture and both migration records, and the additive reply migration preserved existing data in the upgrade fixture.

The catalog revision built and started in an isolated Docker Compose deployment. The Caddy local CA verified HTTPS. The smoke test covered secure session cookies, authenticated game creation and type readback, server-rendered project pages, all seven WebP assets, community replies, and dashboard reads through the proxy.

`npm audit` reported zero advisories. Prisma 7.10.1 declares Effect 3.20.0, which npm 11's dependency listing reports as a mismatch. The workspace override resolves 3.22.5 from Prisma's module resolution path, and Prisma generation and migration passed with that version.

## Design audit

The rendered homepage and navigation scored 92/100 in the Chromium review. The review covered the dark RTL layout at 320, 390, 768 and 1440px, keyboard focus and Escape behavior, reduced motion, Persian search, and recovery from failed search and feed requests. The 320px homepage was also checked at 200% root text size. The signed-in dashboard and the public project page have separate 320px long-text regression checks.

The catalog checks exercise the project type and category dropdowns, game and mobile screenshots, maker links, and technology labels. Ranking tests cover changes after voting and reduced motion. Screen-reader and cross-browser testing remain outstanding.

The ten seeded projects include seven original mock screenshot previews across web, mobile, and games. Their outbound product links are placeholders. Production project listings need real makers, descriptions, media, and destinations.

## Starter collaboration checks

`apps/api/test/starter.test.ts` exercises authenticated profile edits, safe public contact URLs, invalid collaboration statuses and oversized skills, public profile readback and contact removal, idea/building projects without links, and link requirements for later stages. API test fixtures create their empty SQLite file before `prisma db push` to support the installed Prisma engine.

## Select and UI regression checks

The browser suite uses the visible custom comboboxes and options, including keyboard selection, Escape focus return, required selection feedback, empty optional values in FormData, and popover bounds at 320px. Publishing, help requests and build updates exercise the same selects through real API saves. The local visual audit covered 19 routes at 1440px and 320px, including create/edit product, community and thread, makers and public profiles, dashboard, account editing, login, registration, resources, launches and 404.

To use an existing local Chrome when the bundled Playwright browser is unavailable:

```sh
PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/google-chrome npm run test:e2e
```

If a system proxy intercepts localhost, run local checks with proxy variables unset and `NO_PROXY=*`.

Theme browser checks cover system preference changes, manual override persistence, returning to System, failed color detection, blocked storage, cross-tab synchronization, mobile layout, and keyboard focus return. The dark-only visual regression explicitly emulates a dark system preference.

Light card regression checks also retain the active vote border and tinted background. The light palette uses darker hot indicators and a pale gold monthly-winner badge to keep status text readable.

## Blog review across clients

Install the root and admin dependencies and run `npx playwright install chromium firefox`. Run one browser per invocation so each suite has fresh test accounts and write limits.

- `npm run test:review` runs Chromium with temporary SQLite. CI runs this command.
- `npm run test:e2e -- --config playwright.review.config.ts --project=firefox` runs the same checks in Firefox.

The review suite starts the web app on port 4300, the API on 4400 and an isolated admin panel on 4500. It also starts a second API on a free loopback port to verify that existing reviews and public reads work with submissions disabled. It uses fictional accounts and makes real writes.

To verify PostgreSQL, set `VHOUSE_REVIEW_POSTGRES` to the connection URL of a new, empty, disposable database on `127.0.0.1` named `vhouse_review_<suffix>`. The suite applies migrations, generates the PostgreSQL client and seeds this database. Discard the database after the run. Run `npm run test:api` from the repository root to regenerate the SQLite client before local SQLite work.

## Member deployment flow

`npm run test:api` includes the deployment-request tests for exact prompt preservation, MCP authorization, ownership, encrypted request data, agent leases, saved answers, project publication and atomic deployment queueing. `npx playwright test tests/browser/deployments.spec.ts` checks the copied request, localized controls and existing provider setup using mocked hosting responses.

Run `npm run test:deployment:local` with the local web preview on port 3100 for the fresh-workspace acceptance scenario. It creates a temporary SQLite database, local bare Git remote, TLS certificate and isolated app runtime. It follows the real MCP copy flow, initializes Git, publishes a project, runs app tests, checks the public HTTPS response and verifies a backend action. It makes no external hosting calls. The result is saved to `/tmp/vhouse-deployment-local-acceptance.json` by default. This is local orchestration coverage and does not prove real Cloudflare or Railway OAuth, billing, provider builds or general-agent behavior.


### Profile-photo compatibility

Run `npm run test:review -- --grep "profile picker|profile photo failures|device-dependent JPEG XL|stale profile"` for the real browser picker/network/storage checks, and `npm run test:api` for the profile parser, authenticated conversion, pixel/byte limits, and concurrency gate. The tests generate only fictional photos and use an isolated member/database. They verify actual Chromium decoding and static public avatar bytes for JPEG/JFIF (including progressive, CMYK and EXIF orientation), PNG (palette/16-bit/alpha/APNG), WebP (lossy/lossless/alpha/animation), GIF, AVIF (8/10-bit and alpha), BMP, ICO and TIFF (compressed/multipage), plus a 48 MP camera-sized image. Native JPEG XL, JPEG 2000 and HEIC/HEIF depend on the actual device/codec; unsupported decoders must show conversion advice, not silently fail. Current Sharp supports TIFF/AVIF server conversion but its bundled HEVC decoder is absent. The genuine generated HEVC fixture is never accepted as raw public media. JPEG, PNG, GIF, BMP and WebP headers are checked for dimensions when available; other native decoders may allocate pixels before dimensions are available, so no universal browser decompression guarantee is claimed. Server conversion remains limited to 3 MiB, 40 MP and two simultaneous decodes. Only the normalized static JPEG/WebP is persisted.

## Member notifications

The API tests include the flat and nested reply routes, concurrent/repeated follows, the 24-hour follow suppression window, committed-action rollback, explicit account locale and cross-account protections, EN/FA/RU typed content, legacy fallback/safe destinations, and MCP inbox read-only parity. `tests/review/notifications.spec.ts` uses the real local API and browser to verify explicit language choice, RTL/LTR rendering, deliberate read actions, navigation without marking read and stale-account protection. The ordinary locale review cases run alongside it. PostgreSQL schema validation and offline migration diff are available without a database; use the disposable PostgreSQL review database described above for production-engine transaction checks.

To repeat the notification concurrency and rollback fixture on PostgreSQL, migrate a fresh, local `vhouse_review_<suffix>` database, generate the PostgreSQL Prisma client, and set `VHOUSE_NOTIFICATION_TEST_POSTGRES` to its otherwise unused loopback URL before running `npm exec -w @vhouse/api -- tsx --test test/notifications.test.ts`. Do not use a shared or production database. Regenerate the SQLite client after discarding the fixture.

The inbox review also covers mobile-width unread indicators, cursor ties, new arrivals between pages, load-older/read actions without losing the loaded page and a fresh-account guard. The unread-count index is tested with a disposable PostgreSQL 16 history of 100,000 fictional notices across 91 accounts (10,000 notices, 50 unread for the measured member). In this local fixture the before plan scanned 10,000 candidate rows and filtered 9,950 (164 buffer hits and eight reads); after the additive user/read index it used an index-only scan of 50 rows (one hit and two reads). This is measured synthetic query-plan evidence, not a promise of production response time.


Run `npm run test:api` for device enrollment isolation, encrypted state, provider allowlist/DNS/TLS pinning, durable marker/fanout rollback, concurrent claims, last-moment consent and resource checks, locale, expiry, retry and retention. The transport tests generate synthetic encryption keys and exercise the actual RFC encryption library offline; no external provider calls. For the same fixture on real PostgreSQL, migrate a fresh disposable loopback database named `vhouse_review_<suffix>`, generate the PostgreSQL client, set `VHOUSE_PUSH_TEST_POSTGRES` to that isolated URL, and run `npm exec -w @vhouse/api -- tsx --test test/web-push.test.ts test/web-push-transport.test.ts`. Restore the SQLite client afterward. The migration changes must also be checked on a populated disposable database, including concurrent-index interruption/recovery.

`npm run test:web` exercises the exact service-worker handlers with offline event fixtures (safe clicks, malformed payloads, rotation, badge and session synchronization). The Playwright review suite provisions synthetic VAPID/encryption keys with the server worker timer disabled. Its device-notifications spec uses real browser pages and mocked browser subscription enrollment to verify user-gesture setup, language controls, permission denial and revocation, offline recovery, account switch and narrow-screen layout. The separate full-Chromium persistent-profile native service-worker acceptance uses synthetic DevTools push injection rather than a provider; the standalone headless shell may omit the native notification platform. The ordinary UI and offline handler tests do not claim native OS delivery. The [physical iPhone and live egress acceptance checklist](NOTIFICATIONS.md#observability-and-acceptance) remains mandatory before enabling production delivery.
