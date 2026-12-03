# Engineering

## Application layout

- `apps/web` uses Next.js App Router and TypeScript. Layout components, homepage components and feature components each have their own directory. It uses scoped CSS, CSS tokens, Lucide icons and Motion.
- `apps/api` uses NestJS, Prisma and Zod. Prisma stores makers, sessions, projects, votes, posts, replies and traffic events. Local development uses SQLite. The production stack uses PostgreSQL and versioned migrations.
- Next.js proxies browser requests under `/api` in local development. In Compose, Caddy routes the same paths directly to NestJS. `API_ORIGIN` gives Next.js the private API address for server-rendered project and maker pages.

## Behavior

- Launch weeks run Saturday through Friday in Tehran.
- Sessions use opaque tokens in HTTP-only cookies. The database stores token hashes and expires sessions. Passwords use salted scrypt.
- Authenticated makers can publish products and edit their own projects. Votes are unique per maker and project. Build updates are tied to a project that the author owns.
- Project images are stored with their product in the database. The editor compresses each image and submits the gallery with the product, so changes save together. Apply the project image migration before deploying this API against an existing PostgreSQL database.
- Makers can edit their public display name and bio. Public profiles and project detail pages render on the server, include page metadata, and return HTTP 404 for unknown IDs.
- Signed-in makers can post project feedback or reply to a discussion, help request, or build update. Reply lists fetch 30 at a time and can load older replies.
- The API limits authentication attempts and other writes by trusted client IP. Its in-memory limit applies to one API process, so multiple replicas need a shared limiter. The readiness endpoint checks connectivity to the database.
- The dashboard counts approximate unique browser-day views and outbound clicks in the last 30 Tehran calendar days. Votes count all-time votes. Clearing cookies, using multiple devices and missing JavaScript affect these numbers.

## Deployment path

Use the [deployment guide](DEPLOYMENT.md) for a private PostgreSQL and API network with Caddy as the public HTTPS entry point. Deploy into an empty production database and keep fictional seed accounts local.

For a public launch, assign responsibility for backups, restore drills, abuse reports, and account recovery. S3-compatible screenshot storage and background jobs are future dependencies.
