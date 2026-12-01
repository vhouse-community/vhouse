# Verification

ShipIR exercises the local SQLite setup and the PostgreSQL deployment separately.

| Check | Coverage |
| --- | --- |
| `npm ci` and `npm audit` | Reproducible dependency install and registry advisory scan |
| `npm test` | Tehran launch weeks, authentication and sessions, ownership, votes, posts and replies, and browser-day analytics |
| `npm run build` | Production NestJS and Next.js builds, TypeScript and route generation |
| `npm run test:e2e` | 12 Chromium tests covering RTL navigation, keyboard and command search, reduced motion, failed-request recovery, launch and gallery filters, screenshot cards, weekly spotlight, vote rankings and tiers, registration, publishing and editing, analytics, profile editing, help requests, feedback, and build logs |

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

The catalog checks exercise the project type and category dropdowns, game and mobile screenshots, maker links, and technology labels. Ranking tests cover changes after voting, spotlight controls, and reduced motion. Screen-reader and cross-browser testing remain outstanding.

The ten seeded projects include seven original mock screenshot previews across web, mobile, and games. Their outbound product links are placeholders. Production project listings need real makers, descriptions, media, and destinations.
