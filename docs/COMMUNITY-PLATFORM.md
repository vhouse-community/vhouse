# Community platform: local operation

The new community surfaces use the existing NestJS API, session cookies and Prisma database. The bundled API and standalone `vhouse-backend` must stay aligned. No browser-only mock database is used.

## Local walkthrough

Use the existing Compose services at http://localhost:3100 (web) and http://localhost:4100/health (API). Use `localhost` consistently, including when signing in. Apply PostgreSQL migrations with `npm run db:migrate`, then run `npm run seed:community` in the API to add fictional examples without resetting existing data. The seed refuses to run in production.

Local editor: `editor@vhouse.local`; member: `member@vhouse.local`. Both demo accounts use `Vhouse-local-2026!`. These accounts and articles are fictional and intended for local review. Existing makers and products are preserved.

## Routes

- `/community`: unified newest/top discussions, today/week/month/all-time, post votes, saves and reports.
- `/build-board`: Tehran calendar-day build updates, midnight close, countdown and historical ranking. Old build updates cannot receive or remove votes after the day closes.
- `/groups`, `/groups/:slug`, `/peer-groups`: topic and peer groups, capacity, facilitator, join/leave and group discussions. All group discussions are public. Peer groups describe the small-group format; they are not private spaces.
- `/stories`, `/ideas`, `/starting-up`, `/podcast`: published editorial content, search and featured content; all article detail URLs use `/stories/:slug`.
- `/following`, `/saved`, `/notifications`, `/messages`: account-specific feeds, notifications and private messaging. Follow controls and follower lists are on maker profiles.
- `/projects`, `/submit`: project discovery and publishing with optional business metadata. Revenue is explicitly self-reported. Business category/type and revenue/currency filters are temporarily hidden in the interface; existing metadata remains valid.
- `/newsletter`: subscribe, past dispatched issues and token-based unsubscribe.
- `/advertise`: advertising inquiry form.
- `/plus`: local 30-day trial, premium gating and cancellation.
- `/editor`: editorial publishing, draft/feature/premium flags, post moderation/restoration, reports, newsletter drafts and local outbox, weekly schedule and advertising requests.

## Configuration and limits

`COMMUNITY_ADMIN_HANDLES` is a comma-separated allowlist of existing maker handles. In development the default is `community-editor`. In production there is no default editor. Do not set editor status from user-submitted fields.

`PUBLIC_WEB_ORIGIN` sets absolute article and unsubscribe links in digests (local default `http://localhost:3100`).

Newsletter delivery is a durable local outbox, not an external email provider. The editor can generate, edit and dispatch a digest, and download individual text emails. A persisted weekly schedule runs while the API is running, checks every minute, and resumes an overdue schedule after restart. Each successful scheduled run advances by seven days. The local verification schedule was disabled after testing. No background job runs while the API is stopped.

The trial is a local checkout without card data or real payments; it can be used once per account. Expired or cancelled trials lose premium access. Both local newsletter dispatch/scheduling and local trial activation are disabled in production. Real billing and external email delivery require provider configuration and implementation before public release; they are not claimed as connected.

The podcast example contains three test tones, not an interview. Editors can supply an actual HTTP(S) audio URL and transcript for real episodes. Editorial fixtures are authored examples; no Indie Hackers content or member data was imported.

Feed and message queries are bounded (200 posts/messages, 100 recent notifications/outbox deliveries). Nested replies are capped at 30 levels. These bounds keep this local version manageable; larger deployments need cursor pagination and an external delivery worker.

## Validation

`test/hub.test.ts` exercises vote idempotency, cross-thread parent rejection, membership capacity, private message access, premium content gating, editor authorization and moderation. Existing API tests remain applicable. PostgreSQL migrations are additive; SQLite development uses `db:setup`.

## Simplified project launch interface

Project-facing UI now uses “Projects / پروژه‌ها”. Category and project-type controls and badges are temporarily hidden on home, discovery, project details and the submission form. Business-category controls are hidden as well. Existing category, business category and kind metadata are preserved when editing. New submissions default to `other` for the legacy category and do not require a project kind. Setup categories remain separate and available. Illustration assets use edited `-v2.webp` variants with uncovered hair; original illustration files are retained.

`/feed` redirects to `/community`, preserving query parameters. The unified community includes all posts by default and tabs for discussions and build updates, plus top/new and time filters. Existing `?tab=updates&project=...#compose` links remain supported.

Help requests now live at `/community?tab=help` with the shared feed filters and a dedicated help composer. `/help` redirects to that tab, preserving project queries and browser fragments. Legacy discussion posts with `topic=help` are included alongside `kind=help`.

## Initial-launch navigation and layout

The extended community navigation strip is temporarily hidden on every page. The main header retains Projects, Community and Builders, and community content tabs remain available. Direct feature routes are preserved. Page frames share a 1240px maximum width, project/profile editors use a narrower form frame, and mobile community tabs keep the active item visible. Guest session responses return JSON null so protected areas can offer sign-in without a JSON parsing error.
