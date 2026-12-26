# AI directory

`/tools` is a Persian-first directory of AI tools, models, companies, hardware, agent skills, a monthly ranking and news. It fills and updates itself from open sources; no key, account or manual import is needed.

| Page | Shows |
| --- | --- |
| `/tools` | Live search, grouped categories, pricing and capability filters, compare tray, plus the ranking, newest tools and news |
| `/tools/benchmarks` | Coding agent success rates, time and cost, with a separate feature implementation benchmark |
| `/tools/leaderboard` | Monthly ranking with movement since the previous month, and past months |
| `/tools/models` | Model catalog, live API prices (`?view=prices`) and trending open models (`?view=trending`) |
| `/tools/companies`, `/tools/hardware`, `/tools/skills`, `/tools/news` | Searchable lists; companies, models and hardware have detail pages that link to each other |
| `/tools/advisor`, `/tools/compare`, `/tools/new` | Tool advisor, side-by-side comparison and member submissions |

## Coding benchmarks

The API imports [Terminal-Bench 4.1](https://www.tbench.ai/?version=4.1&efforts=all) and [CCBench](https://ccbench.org/) independently every 24 hours. New models appear when the publisher lists a measured result. A release announcement alone has no score. Terminal-Bench stays on version 4.1 so all configurations share the same test. Review the schema and chart assumptions before changing benchmark versions.

Each successful download replaces one complete leaderboard in `AiEntry`. The page shows the last successful check date. A download failure, invalid result, duplicate configuration or drop of more than 40% since the last successful import preserves the previous results. If there is no database snapshot or the API is unavailable, the web app labels and displays its bundled [terminal](../apps/web/app/tools/benchmarks/terminal.json) or [feature](../apps/web/app/tools/benchmarks/results.ts) snapshot.

The overview shows the best setup for each of the top seven agents. Filters, rankings, analysis, charts and CSV use the current results. The stepped line shows the highest success rate at or below each resource budget. Cost uses a logarithmic scale unless a result is free. The retry curve uses published pass@k estimates. Scores are percentages, margins are 95% confidence half-widths in percentage points, durations are mean seconds, and costs are total USD for all trials. Token fields follow publisher definitions and are not additive.

## Model categories

The model lists and the Terminal-Bench explorer filter by license and capability ([rules](../apps/api/src/directory/model-groups.ts)). Categories overlap, so their counts do not add up to the total.

- **Open weights** means the source marks the weights as downloadable. **Open-source license** is the subset with an exact license identifier on the allow list, such as MIT or Apache 2.0. Modified and community licenses stay out.
- Trending Hugging Face models only have license tags, so they show open-source, other or unspecified licenses.
- A benchmark row takes its license from the catalog only when maker and complete model name match one entry. Otherwise it is unspecified.

After a deployment, categories are complete once each model source has synced again.

## Open sources

| Id | Provides | Licence | Checked every |
| --- | --- | --- | --- |
| `bestofai` | Tools, models, companies, hardware, skills, ranking from [best-of-ai](https://github.com/best-of-ai/best-of-ai) | Content is CC0 1.0 | 6 hours |
| `openrouter` | API prices, context windows and accepted inputs | Public API | 3 hours |
| `huggingface` | 100 trending open models | Public API | 3 hours |
| `terminal-bench` | Terminal tasks across all reasoning efforts | Public results | 24 hours |
| `ccbench` | Feature completion | Public results | 24 hours |
| `news` | Headlines and links from OpenAI, Google AI, Google DeepMind, Hugging Face and Hacker News | Headline and link only | 1 hour |

`ToolsSyncScheduler` starts with the API and checks every five minutes which sources are due. The last run of each source is stored in `ToolSyncRun`, so restarts do not reset the clock. A failing source does not block the others and is retried within 30 minutes.

How a sync behaves (`apps/api/src/directory`):

- The catalog archive is streamed and read in memory, never unpacked to disk. Its ETag is stored, so an unchanged archive costs one small request.
- Every record has a content hash; only changed records are written.
- Models, companies, hardware, skills and rankings that disappear upstream are deleted. Tools are hidden instead, which keeps their votes and saves if they return. If more than 40% of a source disappears at once, nothing is removed.
- A member's own submission is never overwritten or duplicated. A tool imported earlier from TAAFT with the same name is taken over in place, keeping its address, votes and saves; claims from the old source are cleared.
- Tools the source marks as discontinued stay visible with the reason and their alternatives, at the end of the default order.
- Site icons are fetched by the API through one fixed icon service, checked to be real images and cached on disk. Visitors' browsers contact only this site.

Upstream tags are generated by keyword rules, so they are not shown as capabilities. A tool is marked open source only when its description says so too. The source has no user ratings, so none are shown. Access from Iran stays "unknown" until an editor confirms it.

```sh
npm run directory:sync -w @vhouse/api                 # every source
npm run directory:sync -w @vhouse/api -- terminal-bench ccbench
npm run directory:sync -w @vhouse/api -- news         # one source
npm run directory:sync -w @vhouse/api -- --force      # ignore the stored ETag
npm run directory:status -w @vhouse/api
npm run directory:hide-taaft -w @vhouse/api           # hide tools that came only from TAAFT
npm run directory:show-taaft -w @vhouse/api           # undo that
```

Admins with `tools.sync` can start a source from the admin panel's Tools page. Agents have `admin_directory_status` and `admin_sync_directory`.

To add a source, implement `DirectorySource` in `apps/api/src/directory/sources.ts` and append it to `directorySources`. Scheduling, change detection, status and the admin table follow from that.

On a network that filters these hosts, set `HTTPS_PROXY` together with `NODE_USE_ENV_PROXY=1`, or point `BESTOFAI_ARCHIVE_URL` at a mirror.

### Public API

- `GET /ai/entries/benchmark/terminal-bench` and `GET /ai/entries/benchmark/ccbench` for daily results
- `GET /ai/overview` for counts, the top ten, newest tools, news and source freshness
- `GET /ai/leaderboard?month=2026-11`
- `GET /ai/entries/:kind` with `q`, `category`, `group` (model kinds only), `company`, `sort` (`top`, `new`, `name`), `page`, `limit`; kinds are `model`, `api-model`, `open-model`, `company`, `hardware`, `skill`, `news`
- `GET /ai/entries/:kind/:slug` with related tools, models and hardware
- `GET /ai/logos/:kind/:slug`
- `GET /ai/sources`

Records live in the `AiEntry` table (migration `20261225000000_ai_directory_entries`), one row per `(kind, slug)`.

## Directory data model

The Prisma models are shared by the SQLite development schema (`apps/api/prisma/schema.prisma`) and the PostgreSQL production schema (`apps/api/prisma/schema.postgresql.prisma`). The ingestion migration is `20261224000000_tools_directory_ingestion`.

- `Tool` keeps community submissions and extends every tool with directory fields: pricing details, rating/ratingCount, view/save/vote counters, TAAFT feature tags, capability flags, deal data, company/task/launch metadata, source attribution (`source`, `sourceId`, `sourceUrl`, `sourceRefUrl`, `sourceWebsiteUrl`, `sourceUpdatedAt`), sync cursors (`sourceRank`, `detailFetchedAt`), search text and popularity/rating scores.
- `ToolFeature` stores TAAFT features/tasks, their source counts, sort order and durable pagination cursors (`sourceOffset`, `sourceComplete`, `lastSyncedAt`).
- `ToolFeatureLink` links tools to features and is unique by `(toolId, featureId)`.
- `ToolSave` stores member saves and is unique by `(userId, toolId)`.
- `ToolSyncRun` stores every CLI, admin or scheduled sync run with quota snapshots, request counts, created/updated totals, status and errors.
- Iran access fields (`worksFromIran`, `iranPayment`, `persianSupport`) default to `unknown`; editorial/admin moderation can verify them. TAAFT does not provide these answers.

## Public API

All routes are under the NestJS `/tools` controller (`apps/api/src/tools.ts`):

- `GET /tools` — paginated directory list with `q`, `category`, `feature`, `pricing`, `flag`, `sort` (`top`, `popular`, `rating`, `used`, `new`), `page`, `limit`.
- `GET /tools/meta` — totals, source breakdown, facets (categories, features, pricing, tags, flags), categories/features lists and source attribution.
- `GET /tools/:slug` — detail payload with description, facts, platforms, Iran fields, related projects (`usedBy`, `projects`), alternatives with shared features and source attribution. Increments `viewCount`.
- `GET /tools/:slug/alternatives` — alternatives endpoint used by detail views.
- `GET /tools/compare?slugs=a,b` (also `POST /tools/compare`) — validated side-by-side comparison (2–4 tools).
- `POST /tools/:slug/save` — idempotent member save toggle (requires authentication).
- `POST /tools/:slug/vote` — existing member vote behavior preserved.

Admin endpoints in `apps/api/src/admin.ts`:

- `GET /admin/tools/sync` — latest runs, quota snapshots, feature progress and detail enrichment counts (permission: `tools.read` or `tools.sync`).
- `POST /admin/tools/sync` — starts a quota-aware background sync (permission: `tools.sync`; body accepts `maxRequests` 1–100, `detailLimit` 0–50, optional `featureSlug`, `waitForMinuteQuota`). Returns `202` and rejects overlapping runs.
- Admin MCP tools `admin_tools_sync_status` and `admin_trigger_tools_sync` expose the same operations to authorized agents.
- The admin panel's Tools page shows the latest sync status, quota, detail progress and a “شروع همگام‌سازی” button for admins with `tools.sync`.

## TAAFT source (off by default)

This source only runs with `TAAFT_SYNC_ENABLED=true`. Section 8-A of [TAAFT's terms](https://theresanaiforthat.com/terms/) forbids extracting or caching its database, including for a competing product, without prior written consent, and names EUR 100,000 in damages per violation. The MCP page grants no separate licence. Get written consent before enabling it.

When enabled, data comes from the official public TAAFT MCP server at `https://theresanaiforthat.com/mcp/` (stateless Streamable HTTP JSON-RPC, no auth). Its public quota is **30 requests/minute and 100 requests/day per IP**; `get_quota` is free. The transport in `apps/api/src/tools-sync.ts` uses Node `https` with IPv4, timeouts and explicit SSE/JSON handling.

We do not bypass Cloudflare or copy proprietary TAAFT assets. Tool links point to the returned TAAFT `/go/...` or canonical source URLs; the directory displays source attribution and a link to TAAFT in the UI and API metadata. Respect `robots.txt` and TAAFT's `Content-Signal` (`search=yes,ai-train=no,use=reference`) when extending ingestion.

### Sync behavior

`runToolsSync` in `apps/api/src/tools-sync.ts` is quota-aware and resumable:

1. Reads the free quota; if the daily budget is spent it records a `quota_exhausted` run and exits without consuming requests.
2. Refreshes the feature catalog (`list_features`) and resets features older than `refreshAfterDays` (7 by default) so completed categories are periodically rechecked.
3. Round-robins one page per incomplete feature, ordering the **stalest** features first (`lastSyncedAt` ascending, then source sort order). This keeps every category advancing across partial days when the daily quota is smaller than the number of features.
4. Reserves up to `detailLimit` requests inside `maxRequests` for `get_tool` detail enrichment of the most popular tools without `detailFetchedAt` (flags, platforms, billing data, descriptions, launch dates, deals).
5. Upserts tools by `(source, sourceId)` with deduplication across feature pages, preserves moderation/editorial fields, records feature offsets after each page and updates the `ToolSyncRun` row after every request.
6. Detects HTTP 429/quota errors, stops cleanly and leaves cursors at the exact next offset for the next run.

### Commands

Run from the repository root (or inside the API container with `--workspace=@vhouse/api`):

```sh
# Check the free quota only.
npm run tools:sync -w @vhouse/api -- quota
# Sync using the default 100-request daily budget; reserve 15 requests for details.
npm run tools:sync -w @vhouse/api -- --max-requests=100 --details=15 --spacing=2300
# Target one feature or set an explicit request budget.
npm run tools:sync -w @vhouse/api -- --feature=writing --max-requests=20 --no-refresh
# Inspect stored runs, quota and feature progress.
npm run tools:sync:status -w @vhouse/api
# Import/export a normalized snapshot (idempotent on (source, sourceId)).
npm run tools:snapshot:import -w @vhouse/api -- path/to/snapshot.json
npm run tools:snapshot:export -w @vhouse/api -- path/to/snapshot.json
```

`--spacing=2300` keeps requests under the 30/minute limit (about 26/minute). `--no-wait` disables waiting for a minute window; `--no-refresh` skips re-queuing completed features; `--refresh-days=N` changes the recheck window.

### Background scheduler

`ToolsSyncScheduler` (`apps/api/src/tools-sync-scheduler.ts`) runs automatically in development and production unless disabled. It respects the same quota-aware sync, skips while another run is active, and is disabled in tests (`NODE_ENV` undefined/test) or with `TOOLS_SYNC_AUTO=false`.

Environment options (see `apps/api/.env.example`):

| Variable | Default | Purpose |
| --- | --- | --- |
| `TAAFT_MCP_URL` | `https://theresanaiforthat.com/mcp/` | MCP endpoint override |
| `TAAFT_SYNC_ENABLED` | `false` | Turns this source on |
| `TOOLS_SYNC_AUTO` | enabled in `development`/`production` | Forces all directory syncing on or off |
| `TOOLS_SYNC_INTERVAL_MINUTES` | `360` | How often to check/run |
| `TOOLS_SYNC_INITIAL_DELAY_SECONDS` | `10` | Delay after API boot |
| `TOOLS_SYNC_MAX_REQUESTS` | `100` | Per-run request cap |
| `TOOLS_SYNC_DAILY_DETAILS` | `15` | Reserved detail enrichment requests |
| `TOOLS_SYNC_SPACING_MS` | `2300` | Delay between MCP calls |

Because the daily quota resets at midnight UTC, a long-running API will spend each day's budget on deeper feature pages and top-tool details automatically. Manual CLI/admin runs and the scheduler share the same quota and durable cursors.

## Snapshot workflow

The normalized snapshot format (`ToolsSnapshot`, built by `apps/api/src/tools-snapshot.ts`) contains features with their progress plus deduplicated tools with feature slugs, preserved source URLs, deals and stats. Importing a snapshot with `tools:snapshot:import` creates missing features/tools and updates existing ones by source id while preserving moderation fields, view/save/vote counts, Iran fields and editorial flags. A first-page snapshot of all 97 public features (4,470 tools, 9,474 feature links) is enough to bootstrap the directory; daily sync adds deeper pages and details over time.

## Verification

```sh
cd apps/api && NODE_ENV=test node ../../node_modules/tsx/dist/cli.mjs --test test/tools.test.ts test/tools-directory.test.ts
cd apps/web && node ../../node_modules/typescript/bin/tsc --noEmit --incremental false
node tests... # see tests/tool-advisor.test.ts and tests/browser/tool-advisor.spec.ts
```

`apps/api/test/tools-directory.test.ts` covers snapshot idempotency, moderation field preservation, Persian-normalized search, filters/facets, detail/alternatives usage counts, compare validation, member saves, quota-aware resumable sync with detail enrichment, admin sync RBAC and member deletion cleanup.
