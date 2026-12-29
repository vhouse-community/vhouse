# Engineering

## Application layout

- `apps/web` uses Next.js App Router and TypeScript. Layout components, homepage components and feature components each have their own directory. It uses scoped CSS, CSS tokens, Lucide icons and Motion.
- `apps/api` uses NestJS, Prisma and Zod. Prisma stores makers, sessions, projects, votes, posts, replies and traffic events. Local development uses SQLite. The production stack uses PostgreSQL and versioned migrations.
- Next.js proxies browser requests under `/api` in local development. In Compose, Caddy routes the same paths directly to NestJS. `API_ORIGIN` gives Next.js the private API address for server-rendered project and maker pages.

## Behavior

- The interface supports Persian (default, unprefixed), English (`/en`) and Russian (`/ru`). The server selects the default from the browser-supplied IANA time zone stored in `vhouse-timezone`; explicit choices persist in `vhouse-locale`, URL prefixes win, opening a `/fa` link stores Persian when no choice exists, and member content keeps its original language and direction. Page metadata and the web app manifest follow the selected locale.
- Launch weeks run Saturday through Friday in Tehran.
- Sessions use opaque tokens in HTTP-only cookies. The database stores token hashes and expires sessions. Passwords use salted scrypt.
- Manual sign-ups remain pending until a short-lived email code is verified; only the code hash is stored. Resend delivers the code. Google and GitHub use server-side OAuth with state, PKCE and verified email claims; verified addresses may link to an existing account.
- Authenticated makers can publish products and edit their own projects. Votes are unique per maker and project. Build updates are tied to a project that the author owns.
- Project images are stored with their product in the database. The editor compresses each image and submits the gallery with the product, so changes save together. Apply the project image migration before deploying this API against an existing PostgreSQL database.
- Images can carry a mobile, web, tablet or cover-art label. Image order still determines the card cover. Projects can also publish optional monthly estimates for users and revenue. Each entry uses a unique Gregorian year-month and its own currency. The public page shows the latest reported month and lets readers open the history. The additive `20261209000000_project_media_and_estimates` migration preserves untyped images and the older single revenue field.
- The current Vibe Coding Cup round is the newest `VibeCampaign` row, edited in `/cup` of the admin panel. Until one is saved, `VIBE_START_DATE` supplies a seven-day round and turns the cup on; without it the cup is off. While it is off, the public cup API and `/vibe` answer 404 and `cupEnabled` removes the menu links, banner and cup form.
- Vibe Coding Cup votes go through `VibeGuard` (`apps/api/src/vibe-guard.ts`). Votes repeated from one browser or mailbox are saved as `held` and do not count until an admin decides in `/cup` of the admin panel; shared networks and new accounts are only shown as hints. Browser and network evidence is a keyed hash bound to one round, using `AUTH_CODE_PEPPER`, and is removed 30 days after the round. Every manual decision is recorded in `VibeDecision`. After the deadline `VibeReview` saves one closing `VibeSnapshot`; confirming the outcome writes `VibeResult`, which fixes the public winner and locks votes until it is reopened.
- Makers can edit their public display name and bio. Public profiles and project detail pages render on the server, include page metadata, and return HTTP 404 for unknown IDs.
- Visitors can fill in the new project form before they have an account. The form keeps itself in IndexedDB on that device for up to seven days, with images in a separate record so a storage failure does not cost the text. Publishing sends a visitor to sign-in, then back to the filled form, where they publish it themselves. If the browser cannot keep the images or the text, the form says so before they leave. Publishing, signing out or Clear the form deletes the copy. Importing from a website, adding co-owners and editing need an account, and the API requires one for every write.
- Signed-in makers can post project feedback or reply to a discussion, help request, or build update. Reply lists fetch 30 at a time and can load older replies.
- [Project text](PROJECT-LANGUAGES.md) exists in Persian, English and Russian. Assistants supply all three; a worker in the API translates what people enter by hand.
- The [notification lifecycle](NOTIFICATIONS.md) uses typed, localized inbox events committed with their underlying actions, a quiet follow re-notification window and an explicit account-level notification language.
- The API limits authentication attempts and other writes by trusted client IP. Its in-memory limit applies to one API process, so multiple replicas need a shared limiter. The readiness endpoint checks connectivity to the database.
- The dashboard counts approximate unique browser-day views and outbound clicks in the last 30 Tehran calendar days. Votes count all-time votes. Clearing cookies, using multiple devices and missing JavaScript affect these numbers.

## Deployment path

Use the [deployment guide](DEPLOYMENT.md) for a private PostgreSQL and API network with Caddy as the public HTTPS entry point. Deploy into an empty production database and keep fictional seed accounts local.

For a public launch, assign responsibility for backups, restore drills, abuse reports, and account recovery. S3-compatible screenshot storage and background jobs are future dependencies.

## Starter collaboration flow

Maker profiles now expose optional `skills`, `lookingFor`, `availability` and `contactUrl` fields. Availability is validated against `not_looking`, `open`, `cofounder`, and `feedback`. Contact links are public only when the member supplies one; only HTTP(S) links without embedded credentials are accepted. Email and password hashes remain private. Maker discovery searches names, bios, skills and collaboration needs and can filter by availability.

Idea and building projects may omit a website. Beta, live, growing and legacy open-source projects still require a valid product URL. Cards and detail pages offer feedback instead of a broken external link for projects without a website. In weeks with no launches, the homepage displays up to six recent matching projects under a separate heading without weekly rankings.

Apply `20261203000002_add_maker_collaboration` before deploying the updated API to an existing PostgreSQL database. The fields have defaults so existing profiles remain readable. The schema, validation and API implementation live in `apps/api`.

## Agent integration

The bundled API exposes OAuth and per-agent API-key authentication for MCP through the official SDK. API-key secrets are stored as hashes; keys have named scopes and can be individually revoked. Agents prepare changes in `AgentDraft`; browser-session confirmation revalidates ownership/roles and applies the change atomically. See [MCP](MCP.md) for scopes, tools, OAuth configuration, migrations and verification.
