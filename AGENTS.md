# Working on vhouse

vhouse is a community for independent Iranian developers, designers, makers, and small teams. Makers launch products, share what they learn as they build, and find testers, feedback, and collaborators. Readers discover launches, vote, and join discussions. A maker profile and project page keep the work discoverable after launch week.

The T3 Code project is **vhouse**. The GitHub repository is [vhouse-community/vhouse](https://github.com/vhouse-community/vhouse).

## Start here

- Follow the [README](README.md) for Node.js, local setup, and a walkthrough of the product.
- Read the [product plan](docs/PRODUCT-PLAN.md) for the audience, current features, and launch roadmap.
- Use the [design system](docs/DESIGN-SYSTEM.md) and [Original Persian copy](docs/COPY.md) when changing the UI. Keep interface copy in English and preserve the original language and direction of user content. Maintain keyboard navigation and reduced-motion support.
- Read the [engineering guide](docs/ENGINEERING.md) for application behavior and the [deployment guide](docs/DEPLOYMENT.md) for production configuration.

## Where to work

- `apps/web` contains the Next.js App Router frontend. Follow [its agent instructions](apps/web/AGENTS.md) and consult the bundled Next.js documentation before changing framework code.
- `apps/admin` contains the Vite admin panel and its own npm lockfile.
- `apps/api` is the only backend source and contains the NestJS API, Prisma schemas and migrations, seed data, and API tests. Local development uses SQLite. Production uses PostgreSQL and versioned migrations.
- `tests` contains launch-week tests and Playwright browser coverage. Use the [verification guide](docs/VERIFICATION.md) to choose checks for the behavior you changed.

## Product behavior to preserve

- Launch weeks run Saturday through Friday in Tehran.
- Votes are unique per maker and project. Only project owners can edit their projects or post build updates for them. Apply ownership checks in the API.
- Use fictional seed data only for local development. Keep local environment files and databases out of Git.

## Release notes

After each production deployment, the bot announces the deployed commits in the Telegram updates topic and credits each author. End a commit message, or the description of a squash-merged pull request, with one short Persian line for each visible change:

```text
Telegram: feature | منوی کناری جدید | سایدبار در دسکتاپ و منوی ☰ در موبایل
```

Use `feature`, `fix` or `improvement`. Write `Telegram: skip` for work that members do not notice. Without a line, the English commit subject is announced, except for `chore`, `ci`, `docs`, `test`, `build`, `refactor` and `style` commits.

## Local checks

Use `npm test` for API and launch-week coverage, `npm run build` for both production builds, and `npm run test:e2e` for browser flows. On this machine, check RAM, swap, and listening ports before starting servers or heavy checks. Confirm which checkout owns each listener and reuse the existing vhouse services when appropriate. Follow the local policy at `/home/nullnerd/OpenBot/Shared/dev-process-policy.md`.
