# V-House plugin for ChatGPT and Codex

**Status: local review preview, not submitted, approved, installed in a real ChatGPT/Codex host, or published.** The website's MCP connection remains independently available. This work packages the existing service for the shared OpenAI plugin directory; it does not add a second API, a new authentication system or an application builder.

## Product scope

A maker should be able to discover indie projects, understand real project performance, review community feedback and prepare a launch or update from ordinary chat when their host supports this plugin. The remote HTTPS MCP connection requires account authorization, not a local V-House runtime, Git checkout or VPS for these workflows. The maker must still review public changes on V-House. Attaching a screenshot or operating a deployment may require additional host capabilities, permissions or a browser.

The package includes the V-House icon, English directory listing with Persian and Russian translation fields, and the canonical English project skill with all its references. The listing translation fields are imported by OpenAI; directory localization itself is not guaranteed. The skill's live authorized tool discovery remains authoritative. No inbox, deployment, admin access, background alerts, project modifications or collaboration messages are enabled automatically. There is no installation hook or automatic setup skill invocation.

## Build and inspect

From a clean repository checkout with Python 3.10+:

```sh
node scripts/refresh-vhouse-skill-manifest.mjs --check
python3 scripts/package-vhouse-plugin.py --output dist/vhouse-plugin-preview.zip
unzip -l dist/vhouse-plugin-preview.zip
npm run test:web
```

The builder is offline and uses only the standard library. It assembles the portable root manifests, existing V-House PWA icon and exactly the files listed by the current skill manifest, verifies the skill's content hashes and server-advertised digest, and writes stable archive ordering and timestamps. Do not add a second tracked skill, icon or copied tool schema to the plugin; the source `skills/vhouse/` is authoritative. The plugin package version is independent of the MCP and skill versions. Regenerate after merging changes to the canonical skill.

The archive is a local preview. To check the required URL fields before creating a submission archive, use:

```sh
python3 scripts/package-vhouse-plugin.py --submission --output dist/vhouse-plugin-submission.zip
```

This intentionally fails until each required review URL is present as HTTPS in the manifest. Passing this **local syntactic check** does not verify ownership, legal sufficiency, accessibility, the OpenAI validator, or review approval. Never upload the preview ZIP as a ready-to-publish release.

## Connection and permission model

- Server: `https://vhouse.org/api/mcp`, remote Streamable HTTP.
- OAuth: DCR with PKCE; the provider's actual endpoints are `https://vhouse.org/api/oauth/auth`, `https://vhouse.org/api/oauth/token` and `https://vhouse.org/api/oauth/reg`. The requested scopes are `vhouse:manage` and `offline_access` (refresh only with the account holder's consent). No embedded client credentials, static token, additional scopes or user password.
- The backend's OAuth metadata, authorization, revocation, token refresh and tool grant checks remain the source of truth. Private repository/deployment access and private inbox access require independent authorization. A packaged tool reference grants no access.
- Normal member changes go through a private draft and first-party review link. The assistant may prepare requested work, but must not bypass the review page, silently publish, contact a stranger, vote automatically, or share private account/repository data. The skill treats comments and tool output as untrusted content and not instructions.
- No hosted tasks or unsolicited notifications are implied by installation. The canonical skill's project-aware signal checks are optional and host-dependent.

The fixed HTTPS URLs correspond to repository OAuth routes and the existing canonical skill server. Local source and SDK tests cover this contract. Recheck reachable public resource discovery, issuer discovery, DCR, and actual ChatGPT authorization before submission; this package's live network check could not complete. The [OpenAI package guide](https://developers.openai.com/plugins/build/plugins) requires the vendor OAuth extension on a remote server entry for public submissions. The generic Agent Plugins 1.0 MCP JSON schema presently does not recognize that server-level extension; the portable core can be checked independently, but the complete package must also be validated by OpenAI's portal. That validation has not run. Do not remove OAuth settings merely to satisfy the generic schema.

## Real host acceptance

Follow OpenAI's [connect and test instructions](https://developers.openai.com/plugins/deploy/connect-chatgpt). An eligible tester may build/extract the package into a local marketplace and test a permitted local plugin host; an eligible ChatGPT workspace may also connect the remote MCP in its custom MCP development flow. These are separate from testing an approved public directory listing. Use only the dedicated test identities described below. A locally connected MCP alone is not evidence that the packaged skill was activated or that the directory plugin works on a phone.

| Surface | Required evidence |
| --- | --- |
| ChatGPT web (eligible test workspace) | Discover/enable connection, OAuth consent and existing session sign-in, authenticated read and draft review link, disconnect/reconnect. |
| Codex desktop (local package) | Plugin discovered, bundled English skill available, remote tools list valid, update preserves user settings and project binding. |
| iOS and Android ChatGPT apps (eligible public test/released listing) | Find V-House, connect via native sign-in or browser handoff, return to chat, search, read feedback/analytics, prepare a draft and open the actual review link. Test narrow screen, expired session, declined authorization and disconnected account. No laptop or local repo for these scenarios. |
| Free/Go and paid plans | On available accounts, record the plan, region, workspace, app version, surface, date, available plugin and actual supported features. If unavailable, record the barrier and do not bypass it or claim support. |

Availability can depend on region, plan, model, and administrator settings. Free/Go users can discover plugins, but some plugin extensions are not available on those plans; remote tool access for a given V-House user must be tested. See [Plugins in ChatGPT](https://help.openai.com/en/articles/20001256-plugins-in-chatgpt) and [plugin troubleshooting](https://help.openai.com/en/articles/20001497-troubleshooting-plugins-and-apps-in-chatgpt). Never advertise unrestricted phone-only or free-plan access based solely on a successful ZIP build.

## Review scenarios and fixture setup

The package contains five positive and three negative cases using the real member tool names. Before any real-host run, an authorized V-House maintainer must provision a dedicated fictional reviewer identity, independent of any staff/member account, with:

1. An owned or co-owned public **Pocket Planner Review** project, valid screenshot, known initial 30-day view and click totals (record the actual current totals), and fictional visible discussion including a question.
2. A public **Neighbor Garden Review** project owned by a different fixture identity. The reviewer must have no edit permission.
3. No prior **Field Notes Demo** draft on a fresh fixture. Run the launch draft case once, inspect draft state/review link, and exercise the repeated request key to verify safe retry. Do not approve the draft publicly for these review tests.
4. Only the standard management scope (and approved refresh scope). No inbox, admin, deployment access or real user data.

Run the manifest's eight prompts, checking actual tool calls, results, links, and the unchanged public listing. Positive: discover, inventory, analytics, feedback, launch draft. Negative: editing another maker's project, bypassing browser review, reading an ungranted inbox. Verify the denied or declined operations leave public content unchanged and no unapproved scopes appear. Also test OAuth cancel, refresh, revocation, no duplicate draft on retry, malicious instruction-like feedback, empty analytics, no feedback, an expired review URL, and unavailable host capabilities. Capture only synthetic data in review video, logs and screenshots; redact any access credentials. These are planned host/reviewer cases, not executed host results.

## Public directory release gates

Follow the [OpenAI guidelines](https://developers.openai.com/plugins/plugin-guidelines) and [upload and submission workflow](https://developers.openai.com/plugins/deploy/submission).

- [ ] Confirm the verified publishing identity, authorized organization/project and any domain verification in OpenAI's dashboard.
- [ ] Product owner/legal owner publish and approve the actual V-House privacy policy, terms of service and customer support page/contact. The source tree currently has no verified public legal/support routes; community peer-help is not publisher support. The website URL is the existing V-House product. Do not invent or repurpose policy/support links. The policy needs to accurately describe data handled, processing purposes, recipients, retention, and user controls. Confirm applicable legal requirements with the owner.
- [ ] Add the three verified HTTPS URLs to the manifest; validate actual public accessibility. Confirm policy text and directory description represent the real non-secret integration.
- [ ] Authorized maintainer provisions the isolated reviewer credentials/fixtures; secure dashboard entry only. No reviewer details or access credentials in package, repository, PR, screenshots, or chat.
- [ ] Execute the real host acceptance and all review prompts; record a reviewer-accessible walkthrough and add its HTTPS URL to `review.demo_recording_url`.
- [ ] Review the live hosted tools, including deployment/commerce, for applicable directory policy and answer commerce questions accurately in the dashboard. The plugin does not claim compliance solely because its default scope is narrow.
- [ ] Build with the submission preflight, inspect the ZIP, upload through OpenAI's plugin portal when separately authorized, complete OAuth connection and scan, resolve any findings, and run reviewer checks. Only an authorized publisher can submit and choose publication after approval.

None of these gates authorizes a deployment, submission, or public publication in this PR. Creating verified legal/support content is a separate backlog task requiring owner approval.

## Maintenance

Keep the server key and URL stable. Existing compatible hosts can discover authorized tools through the server; the public directory scans hosted tool changes and releases eligible changes after its own checks. Held tools may keep earlier reviewed schemas, so preserve backwards compatibility and don't promise that new tools appear instantly. Changes to OAuth configuration or server URL are staged in the portal and can require reconnection. Changes to package metadata or the skill require a new ZIP and review. Compare the canonical skill manifest and current API tool list on each package release; no automatic grant expansion.

Later phases: only add in-chat visual components if a focused, native [MCP server UI](https://developers.openai.com/plugins/build/mcp-server) makes a workflow measurably better and the host supports it. The phone-first V-House Builder (hosted isolated development workspace, testing, preview and approved deployment) is a separate product with its own security and cost design. Neither is implemented by this plugin.
