# vhouse

**بساز. منتشر کن. تنهایی نه.**

vhouse is a community for independent makers. The interface is available in Persian, English, and Russian, selected from the visitor’s time zone and changeable at any time; member content keeps its original language and direction. Discover this week’s launches, browse projects and makers, share progress, give feedback, and find people to test or build with.

The project is **vhouse** in T3 Code. Its source is on [GitHub](https://github.com/vhouse-community/vhouse). See [AGENTS.md](AGENTS.md) for a guide to working in the repository.

The [standalone API repository](https://github.com/vhouse-community/vhouse-backend) can run independently. To use it with the web app, set the API's `APP_ORIGIN` to the web app's exact origin and set the web app's `API_ORIGIN` to the API address.

## What vhouse is for

Independent Iranian developers, designers, and small teams can introduce a web app, mobile app, or game to other makers. Readers can explore the project gallery, vote during the Saturday-to-Friday Tehran launch week, or visit a maker’s profile to see their other work. After launch, the project page gives makers a place to post build updates and readers a place to leave feedback. Community discussions and help requests let makers find testers and collaborators.

## Run locally

Use Node.js 22.12 or later and npm. From the repository root, run the following for a fresh local checkout. If `apps/api/.env` already exists, keep it and skip the copy.

```sh
npm ci
cp apps/api/.env.example apps/api/.env
npm run db:setup
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The NestJS API listens on [localhost:4000](http://localhost:4000) and the Next.js app proxies browser requests under `/api`.

For email sign-up verification, configure `RESEND_API_KEY`, `RESEND_FROM`, and `AUTH_CODE_PEPPER` in `apps/api/.env`. Google and GitHub sign-in need provider client credentials. See [deployment configuration](docs/DEPLOYMENT.md#email-verification-and-social-sign-in) for callback URLs and production settings.

To try publishing, voting, feedback, profile editing and analytics, register a new account or use the local seed account `maker@vhouse.local` with password `VHouse-demo-2026`. The seed is for local development. It includes fictional makers, projects, activity and vote counts.

For a first walkthrough, browse this week’s launches and open a project page. Sign in, submit a project, and use the maker dashboard to edit it. Visit the community to see how discussions, build updates, and requests for help fit into the experience.

### Test against a copy of production

Maintainers with production access can test against real data in a private local PostgreSQL copy. Docker is required.

```sh
VHOUSE_PROD_SSH=user@host npm run db:production-copy  # dump production and restore it locally
npm run dev:production-copy                           # run the API and web app against that copy
npm run db:setup                                      # switch back to the SQLite development database
```

The copy script deletes sessions, OAuth grants and email verification codes, and revokes agent API keys, so no production sign-in works locally. Save the `DATABASE_URL` it prints in `apps/api/.env.production-copy`. Keep the dump and that file on your machine: they contain real member data and must never be committed or shared.

For a server deployment, use [the Docker Compose deployment guide](docs/DEPLOYMENT.md). It covers PostgreSQL migrations, Caddy, HTTPS and backups.

## Checks

```sh
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

The browser suite uses a separate SQLite database and separate ports. See [verification](docs/VERIFICATION.md) for covered flows.

## Project guide

- [Product plan](docs/PRODUCT-PLAN.md)
- [Design system](docs/DESIGN-SYSTEM.md)
- [Engineering](docs/ENGINEERING.md)
- [Original Persian copy](docs/COPY.md)
- [Verification](docs/VERIFICATION.md)

## Docker

For hot reload with the API bundled in this checkout, run `./scripts/docker-dev.sh up`. Open http://localhost:3100; API health is http://localhost:4200/health. Containers use a separate persistent PostgreSQL development database, not the host SQLite database. See [Docker workflows](docs/DOCKER.md) for demo fixtures, dependency updates, and production setup. The previous all-in-one deployment is preserved in `compose.fullstack.yaml`.
