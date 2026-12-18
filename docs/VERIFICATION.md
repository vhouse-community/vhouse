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
| `npm run test:review` | Chromium checks for blog writing, admin review, MCP approval, publication, access revocation and pausing submissions |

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

`apps/api/test/starter.test.ts` exercises authenticated profile edits, safe public contact URLs, invalid collaboration statuses and oversized skills, public profile readback and contact removal, idea/building projects without links, and link requirements for later stages. API test fixtures create their empty SQLite file before `prisma db push` to support the installed Prisma engine. The standalone backend has the equivalent test.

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

To verify PostgreSQL, set `VHOUSE_REVIEW_POSTGRES` to the connection URL of a new, empty, disposable database on `127.0.0.1` named `vhouse_review_<suffix>`. The suite applies migrations, generates the PostgreSQL client and seeds this database. Discard the database after the run. Set `VHOUSE_REVIEW_API_DIR` to a standalone backend checkout with its dependencies installed to test that implementation instead of `apps/api`. Run `npm test` in the selected API checkout to regenerate its SQLite client before local SQLite work.
