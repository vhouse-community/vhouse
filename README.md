# ShipIR

**بساز. منتشر کن. تنهایی نه.**

ShipIR is a Persian-first community for independent makers. Discover this week’s launches, browse projects and makers, share progress, give feedback, and find people to test or build with.

## Run locally

Use Node.js 22.12 or later and npm.

```sh
npm ci
cp apps/api/.env.example apps/api/.env
npm run db:setup
npm run seed
npm run dev
```

Open [localhost:3000](http://localhost:3000). The NestJS API listens on [localhost:4000](http://localhost:4000) and the Next.js app proxies browser requests under `/api`.

To try publishing, voting, feedback, profile editing and analytics, register a new account or use the local seed account `maker@shipir.local` with password `ShipIR-demo-2026`. The seed is for local development. It includes fictional makers, projects, activity and vote counts.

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
- [Persian interface copy](docs/COPY.md)
- [Verification](docs/VERIFICATION.md)
