# vhouse MCP

Open `/mcp` (or the existing `/submit/mcp` shortcut) to connect an assistant, see example requests, manage connections, and review agent drafts. Interface text, consent, dates and task examples support Persian and English. Member content retains its original language and direction.

## Connect

Add `https://YOUR-HOST/api/mcp` as a remote HTTP MCP server. OAuth is the recommended connection for clients that support it. For clients that accept a static bearer header, you can instead create a named API key in `/mcp`; sign in to vhouse, create one key per agent, and copy it when it is shown once. Docker development uses `http://localhost:3100/api/mcp`. OAuth connections still ask you to review the client name and requested permissions. The old manual token endpoint is removed; old MCP session tokens are not accepted.

API-key clients use the standard HTTP Authorization header. For example:

```json
{
  "mcpServers": {
    "vhouse": {
      "url": "https://YOUR-HOST/api/mcp",
      "headers": { "Authorization": "Bearer vhak_YOUR_SECRET_KEY" }
    }
  }
}
```

The API stores only a SHA-256 hash of each key. Keys expire after 90 days and can be individually revoked in `/mcp`; the list shows their names, scopes, last use and expiry, never their secrets. `vhouse:read` and `vhouse:draft` are enabled for a new key. `vhouse:private` is optional and grants access to the owner's inbox and notifications. Use a separate key per agent so draft history shows which named key prepared each change. OAuth remains available, and keys do not replace OAuth consent for OAuth clients.

The official TypeScript SDK v2 handles protocol negotiation, discovery, tool validation and Streamable HTTP. Modern requests use JSON replies; the SDK supports 2025 clients through its stateless legacy transport, which may reply with SSE. The dedicated Next.js route passes protocol and authentication headers and streams responses. Production Caddy can route `/api/mcp` directly to the bundled API.

OAuth uses `oidc-provider`, authorization code + required S256 PKCE, dynamic client registration, opaque access tokens and rotating refresh tokens. Authorization-server discovery, resource discovery, revocation and audience checking are provided. Provider artifacts are persisted in `OAuthRecord`; there is no in-memory-only token store. Access tokens last one hour; refresh tokens/grants last up to 30 days. Revoke a connection in `/mcp` to invalidate its grant and tokens. OAuth credentials cannot authenticate the browser-only confirmation routes.

Scopes:

| Scope | Permission |
| --- | --- |
| `vhouse:read` | Public content, your profile, projects, analytics and agent drafts |
| `vhouse:private` | Your private inbox and notifications; separate consent |
| `vhouse:draft` | Prepare changes for browser review; cannot publish or confirm |

Discovery URLs:

- `/.well-known/oauth-protected-resource/api/mcp`
- `/.well-known/oauth-authorization-server/api/oauth`
- `/api/oauth/.well-known/openid-configuration`

The metadata and canonical resource URL use `APP_ORIGIN`. Keep it equal to the exact public web origin. The public gateway must preserve the `/api` route convention (Next and the provided Caddy configuration do this).

## Tools and approval

Read tools: `read_projects`, `read_feed`, `read_article`, `read_articles`, `read_groups`, `read_makers`, `read_setups`, `read_thread`, `read_my_profile`, `read_dashboard`, `read_my_drafts`, and (with private access) `read_messages`, `read_notifications`.

Prepare tools: `prepare_project`, `prepare_project_update`, `prepare_post`, `prepare_reply`, `prepare_profile`, `prepare_group`, `prepare_group_post`, `prepare_article`, `prepare_setup`, `prepare_message`, `prepare_follow`, `prepare_bookmark`, `prepare_membership`, `prepare_project_vote`, `prepare_post_vote`, `prepare_reply_vote`, `prepare_setup_vote`, `prepare_report`.

Tools advertise the scope they require. Calling a tool without its scope returns an OAuth scope challenge, allowing OAuth clients to request additional permission. With a static API key, create a new key with the needed scope; private data is never returned before that permission is granted.

Each prepare tool takes `requestKey` and `data`. Its schema describes the required data. Reuse the same key and payload when retrying; another payload with the same key is rejected. A stable fingerprint preserves retry identity even when a human edits a staged draft. `prepare_post` supports discussion, help and project build updates. Articles include blog, story, guide, idea and podcast types, and require editor privileges.

Preparing returns an owner-only review URL. It does not publish content, update a profile, join a group, vote, or send a message. Draft history keeps the owner and OAuth client ID or API-key identity, and shows the registered MCP client name or API-key name so the member can tell which connected app or agent prepared the change, including after approval. OAuth client names are supplied by the app and are not verified vendor identities. Published content remains attributed to the member who reviewed and approved it. Drafts expire after seven days. The browser review screen shows the payload, supports editing or rejecting it, and requires explicit confirmation. Edits increment a revision so an old confirmation cannot apply new content unseen. Confirmation rechecks current permissions and uses the existing API handlers inside the same transaction that marks the draft applied. Retrying confirmation returns the recorded result without repeating the action. There is deliberately no MCP confirmation tool.

Hints appear in relevant project, community, profile, group, article, setup and message pages. Only site operators with existing editorial permissions can publish articles through review. Payments, subscriptions, bulk moderation and newsletter dispatch are not exposed as MCP actions.

## Production setup

These routes live in **this checkout's `apps/api`**. The separately versioned `vhouse-backend` checkout must not be used as their upstream until it includes the same implementation and migrations. `docker-compose.dev.yml` uses the bundled API. For a self-contained production deployment, use `compose.fullstack.yaml` with this checkout's API.

1. Apply `20261205000000_agent_oauth_drafts`, `20261205000001_agent_request_fingerprint` and `20261205000002_agent_api_keys` with the normal migration command.
2. Generate production keys outside the repository: `node scripts/oauth-keys.mjs /private/path/oauth.env`. The helper creates the file with mode 0600 and refuses to overwrite an existing file.
3. Load `OAUTH_JWKS` and `OAUTH_COOKIE_KEYS` from that file into the API environment. `compose.fullstack.yaml` requires both values; Compose accepts a second `--env-file /private/path/oauth.env`. Keep stable keys across API instances/restarts. Plan rotations before replacing signing keys.
4. Use HTTPS, correct `APP_ORIGIN`, secure cookies, and the trusted-proxy settings in the deployment guide. Production refuses to start without explicitly configured OAuth keys. Local development persists automatically generated keys in the development database only.
5. Back up provider records, API-key hashes and drafts with the database, and restrict access to backups. Expired records may be purged after their expiration; keep applied drafts as the idempotency record for as long as clients may retry.

The current limiter is per-process/per-IP, shared with other API writes. Multiple public API replicas require a shared limiter. Dynamic client registration is public and rate limited. Client-ID metadata-document registration is not implemented; clients should use the advertised registration endpoint. End-to-end compatibility depends on the client supporting OAuth or static Authorization headers; no external client/account configuration is performed automatically.

## Verification

`apps/api/test/agent.test.ts` exercises real authorization-code/PKCE exchange, connection through the official MCP client SDK, scoped tool discovery and challenges, owner isolation, browser-only approval, editing revisions, retries after edits, rejected drafts, refresh rotation, revocation, project ownership, editor restrictions, and every prepare action family against an isolated SQLite database. Docker development also checks real OAuth and MCP requests through Next.js against PostgreSQL. API and web type/build checks cover both sides.

## راهنمای کوتاه فارسی

در صفحهٔ `/mcp` می‌توانید با OAuth وصل شوید یا برای هر ایجنت یک کلید API بسازید. کلید فقط یک‌بار نمایش داده می‌شود؛ آن را در هدر `Authorization: Bearer ...` تنظیم کنید. دسترسی پیام خصوصی اختیاری است و هر کلید را جداگانه می‌توانید لغو کنید. از ایجنت بخواهید کار موردنظر را آماده کند، سپس پیوند بررسی را باز کنید. تا زمانی که در سایت «تأیید و اعمال تغییر» را نزنید، چیزی منتشر یا ارسال نمی‌شود.

## Blog

`/blog` lists published `blog` articles; `/blog/:slug` reads them. Editors create and publish blog posts in `/editor`. Existing premium rules apply. `npm run seed:community --workspace=@vhouse/api` adds fictional local sample content.

References: [official SDK](https://github.com/modelcontextprotocol/typescript-sdk), [HTTP serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/express), [authorization](https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization), [oidc-provider](https://github.com/panva/node-oidc-provider).
