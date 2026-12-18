# vhouse MCP

Open `/mcp` (or the existing `/submit/mcp` shortcut) to connect an assistant, manage connections, and review agent drafts. MCP is limited to a member’s own projects and profile. Interface text, consent, dates and task examples support Persian, English and Russian. Member content retains its original language and direction.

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

The API stores only a SHA-256 hash of each key. Keys expire after 90 days and can be individually revoked in `/mcp`; the list shows their names, scope, last use and expiry, never their secrets. Every new key receives the single `vhouse:manage` scope, limited to the member’s own projects and profile. There are no separate private-content or community permissions. Use a separate key per agent so draft history shows which named key prepared each change. OAuth remains available. Existing keys with older scopes must be replaced, and OAuth clients may need to reconnect once to request the new scope.

The official TypeScript SDK v2 handles protocol negotiation, discovery, tool validation and Streamable HTTP. Modern requests use JSON replies; the SDK supports 2025 clients through its stateless legacy transport, which may reply with SSE. The dedicated Next.js route passes protocol and authentication headers and streams responses. Production Caddy can route `/api/mcp` directly to the bundled API.

OAuth uses `oidc-provider`, authorization code + required S256 PKCE, dynamic client registration, opaque access tokens and rotating refresh tokens. Authorization-server discovery, resource discovery, revocation and audience checking are provided. Provider artifacts are persisted in `OAuthRecord`; there is no in-memory-only token store. Access tokens last one hour; refresh tokens/grants last up to 30 days. Revoke a connection in `/mcp` to invalidate its grant and tokens. OAuth credentials cannot authenticate the browser-only confirmation routes.

Scopes:

| Scope | Permission |
| --- | --- |
| `vhouse:manage` | Read your own projects and profile, and prepare project or profile changes for your review |

Discovery URLs:

- `/.well-known/oauth-protected-resource/api/mcp`
- `/.well-known/oauth-authorization-server/api/oauth`
- `/api/oauth/.well-known/openid-configuration`

The metadata and canonical resource URL use `APP_ORIGIN`. Keep it equal to the exact public web origin. The public gateway must preserve the `/api` route convention (Next and the provided Caddy configuration do this).

## Tools and approval

Read tools: `read_my_projects`, `read_my_project`, `read_my_profile`.

Prepare tools: `prepare_project`, `prepare_project_update`, `prepare_project_delete`, `prepare_profile`.

All tools require `vhouse:manage`. Project reads return only projects the authenticated member owns or co-owns. Profile reads return only that member’s public profile fields; email and other account data are excluded. MCP has no tools for feeds, messages, notifications, groups, posts, voting, setups, analytics, or editorial content.

Each prepare tool takes `requestKey` and `data`. Its schema describes the required data. Reuse the same key and payload when retrying; another payload with the same key is rejected. A stable fingerprint preserves retry identity even when a human edits a staged draft. Project creation and updates use the normal project validation and ownership rules. Only the primary owner can prepare a project deletion; co-owners can read and update their shared projects. A member profile is created at registration, so MCP can read and update it but cannot create or delete the account.

Preparing returns an owner-only review URL. It does not change a project or profile until the member confirms in the browser. Draft history shows the registered MCP client name or API-key name so the member can tell which connected app or agent prepared the change. OAuth client names are supplied by the app and are not verified vendor identities. Changes remain attributed to the member who reviewed and approved them. Drafts expire after seven days. The browser review screen supports editing or rejecting a draft and requires explicit confirmation. Project deletion is clearly labeled and names the project before confirmation. Confirmation rechecks ownership and uses the existing API handlers inside the same transaction that marks the draft applied. There is deliberately no MCP confirmation tool.

Agent hints and example requests appear only on project and profile pages. Existing pending drafts for other action types are hidden and cannot be edited or confirmed through the agent review routes.

## Production setup

The MCP and project-delete implementations are kept in both **this checkout's `apps/api`** and the standalone `vhouse-backend` checkout. Keep their API and OAuth changes aligned when deploying either configuration. `docker-compose.dev.yml` uses the bundled API. For a self-contained production deployment, use `compose.fullstack.yaml` with this checkout's API.

1. Apply `20261205000000_agent_oauth_drafts`, `20261205000001_agent_request_fingerprint` and `20261205000002_agent_api_keys` with the normal migration command.
2. Generate production keys outside the repository: `node scripts/oauth-keys.mjs /private/path/oauth.env`. The helper creates the file with mode 0600 and refuses to overwrite an existing file.
3. Load `OAUTH_JWKS` and `OAUTH_COOKIE_KEYS` from that file into the API environment. `compose.fullstack.yaml` requires both values; Compose accepts a second `--env-file /private/path/oauth.env`. Keep stable keys across API instances/restarts. Plan rotations before replacing signing keys.
4. Use HTTPS, correct `APP_ORIGIN`, secure cookies, and the trusted-proxy settings in the deployment guide. Production refuses to start without explicitly configured OAuth keys. Local development persists automatically generated keys in the development database only.
5. Back up provider records, API-key hashes and drafts with the database, and restrict access to backups. Expired records may be purged after their expiration; keep applied drafts as the idempotency record for as long as clients may retry.

The current limiter is per-process/per-IP, shared with other API writes. Multiple public API replicas require a shared limiter. Dynamic client registration is public and rate limited. Client-ID metadata-document registration is not implemented; clients should use the advertised registration endpoint. End-to-end compatibility depends on the client supporting OAuth or static Authorization headers; no external client/account configuration is performed automatically.

## Verification

Inspect `tools/list` after connecting: it should contain exactly the three read tools and four prepare tools listed above. Project reads and writes are restricted to the authenticated member; project deletion is limited to the primary owner and requires browser confirmation. Reconnect older OAuth clients and replace keys that do not carry `vhouse:manage`.

## راهنمای کوتاه فارسی

در صفحهٔ `/mcp` می‌توانید با OAuth وصل شوید یا برای هر ایجنت یک کلید API بسازید. کلید فقط یک‌بار نمایش داده می‌شود؛ آن را در هدر `Authorization: Bearer ...` تنظیم کنید. ایجنت فقط پروژه‌ها و پروفایل خودتان را می‌خواند و می‌تواند تغییرات پروژه یا پروفایل را برای بررسی آماده کند. حذف پروژه فقط برای مالک اصلی ممکن است و به تأیید در سایت نیاز دارد. تا وقتی تغییر را در سایت تأیید نکنید، اعمال نمی‌شود. کلیدهای قدیمی را با کلید تازه جایگزین کنید و اتصال OAuth را دوباره برقرار کنید.

## Blog

`/blog` lists published `blog` articles; `/blog/:slug` reads them. Editors create and publish blog posts in `/editor`. Existing premium rules apply. `npm run seed:community --workspace=@vhouse/api` adds fictional local sample content.

References: [official SDK](https://github.com/modelcontextprotocol/typescript-sdk), [HTTP serving](https://ts.sdk.modelcontextprotocol.io/v2/serving/express), [authorization](https://ts.sdk.modelcontextprotocol.io/v2/serving/authorization), [oidc-provider](https://github.com/panva/node-oidc-provider).
