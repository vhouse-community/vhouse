import type { RequestHandler } from "express";

const windowMs = 60_000;
const maxTrackedClients = 20_000;

const quotas = { auth: 12, photo: 12, content: 60, event: 180 };

type Window = { used: number; expires: number };

export function limitWrites(now: () => number = Date.now): RequestHandler {
  const windows = new Map<string, Window>();
  let nextCleanup = 0;

  return (request, response, next) => {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method)) return next();

    const path = request.path.toLowerCase().replace(/\/$/, "");
    const bucket = /^\/auth\/(login|register(?:\/(?:resend|verify))?)$/.test(path) ? "auth" :
      path === "/auth/me/avatar/prepare" ? "photo" :
      /^\/projects\/[^/]+\/event$/.test(path) ? "event" : "content";
    const key = `${bucket}:${request.ip ?? "unknown"}`;
    const at = now();

    if (at >= nextCleanup) {
      for (const [entry, value] of windows) {
        if (value.expires <= at) windows.delete(entry);
      }
      nextCleanup = at + windowMs;
    }

    const aggregate = windows.get(key);
    if ((!aggregate && windows.size >= maxTrackedClients) ||
        (aggregate && aggregate.expires > at && aggregate.used >= quotas[bucket])) {
      const remaining = aggregate ? Math.max(1, Math.ceil((aggregate.expires - at) / 1000)) : 60;
      response.setHeader("Retry-After", String(remaining));
      response.status(429).json({ statusCode: 429, message: "درخواست‌های زیادی فرستادی. کمی صبر کن و دوباره امتحان کن." });
      return;
    }

    if (!aggregate || aggregate.expires <= at) windows.set(key, { used: 1, expires: at + windowMs });
    else aggregate.used++;
    next();
  };
}

// Explicit allowlist of currently non-mutating tools. Unrecognized/mixed
// requests use the write budget; adding a tool never implicitly relaxes limits.
const mcpReadTools = new Set([
  "list_my_projects", "read_my_projects", "read_my_project", "read_my_profile",
  "search_projects", "read_public_project", "search_makers", "read_public_maker",
  "search_community", "read_discussion", "read_project_feedback",
  "get_vhouse_agent_manifest", "read_project_signals", "read_project_health", "find_similar_projects",
  "search_ai_tools", "read_ai_tool", "search_groups", "read_group", "read_group_members", "read_maker_connections", "search_articles", "read_public_article",
  "read_my_project_analytics", "read_my_drafts", "read_draft_status", "read_my_notifications",
  "read_deployment_status", "read_deployment_repositories", "inspect_deployment_repository",
  "read_deployment_destinations", "read_deployment_logs", "read_deployment_requests",
  "admin_get_overview", "admin_list_articles", "admin_get_article",
  "admin_list_blog_submissions", "admin_get_blog_submission",
  "admin_list_projects", "admin_get_project", "admin_list_users", "admin_get_user",
  "admin_list_roles", "admin_list_posts", "admin_list_replies", "admin_list_setups",
  "admin_list_tools", "admin_get_tool", "admin_directory_status", "admin_tools_sync_status",
  "admin_list_groups", "admin_list_reports", "admin_get_newsletter",
  "admin_list_advertising", "admin_list_subscriptions",
]);
const mcpReadMethods = new Set(["initialize", "ping", "tools/list", "notifications/initialized", "notifications/cancelled"]);

function isMcpRead(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) return false;
  const { method, params } = body as { method?: unknown; params?: { name?: unknown } };
  return typeof method === "string" && (mcpReadMethods.has(method) ||
    (method === "tools/call" && typeof params?.name === "string" && mcpReadTools.has(params.name)));
}

export function createMcpRateLimits(now: () => number = Date.now): {
  preAuth: RequestHandler;
  authenticated: RequestHandler;
} {
  const windows = new Map<string, Window>();
  const pending = new WeakMap<object, { key: string; window: Window }>();
  let nextCleanup = 0;

  type Candidate = { key: string; limit: number; window: Window };
  function charge(entries: { key: string; limit: number }[], units: number): { retry: number } | { candidates: Candidate[] } {
    const at = now();
    if (at >= nextCleanup) {
      for (const [key, window] of windows) if (window.expires <= at) windows.delete(key);
      nextCleanup = at + windowMs;
    }
    const candidates = entries.map(({ key, limit }) => {
      const old = windows.get(key);
      return { key, limit, window: old && old.expires > at ? old : { used: 0, expires: at + windowMs } };
    });
    const overflow = candidates.find(({ limit, window }) => window.used + units > limit);
    if (overflow) return { retry: Math.max(1, Math.ceil((overflow.window.expires - at) / 1000)) } as const;
    const additions = candidates.filter(({ key }) => !windows.has(key)).length;
    if (windows.size + additions > maxTrackedClients) return { retry: 60 } as const;
    for (const { key, window } of candidates) {
      window.used += units;
      windows.set(key, window);
    }
    return { candidates } as const;
  }

  function reject(response: Parameters<RequestHandler>[1], retry: number) {
    response.setHeader("Retry-After", String(retry));
    response.status(429).json({ statusCode: 429, message: "Too many MCP requests. Retry after the indicated interval." });
  }

  const preAuth: RequestHandler = (request, response, next) => {
    // Charge before parsing the body and before expensive token verification.
    // Only verified callers release this reservation: missing/invalid tokens
    // and malformed requests remain bounded per source IP.
    const result = charge([{ key: JSON.stringify(["mcp-ingress", request.ip ?? "unknown"]), limit: quotas.content }], 1);
    if ("retry" in result) return reject(response, result.retry);
    const [reservation] = result.candidates;
    pending.set(request, reservation);
    next();
  };

  const authenticated: RequestHandler = (request, response, next) => {
    const auth = request.auth;
    const userId = auth?.extra?.userId;
    const clientId = auth?.clientId;
    if (typeof userId !== "string" || !userId || typeof clientId !== "string" || !clientId) {
      response.status(401).json({ statusCode: 401, message: "MCP authentication required." });
      return;
    }

    const reservation = pending.get(request);
    pending.delete(request);
    if (reservation && windows.get(reservation.key) === reservation.window) {
      reservation.window.used--;
      if (reservation.window.used === 0) windows.delete(reservation.key);
    }

    const calls = Array.isArray(request.body) ? request.body : [request.body];
    const reading = request.method === "GET" ||
      (request.method === "POST" && calls.length > 0 && calls.every(isMcpRead));
    const bucket = reading ? "read" : "write";
    // Charge both authenticated user and client, preventing token/key
    // multiplication from bypassing a member's aggregate rate. Count each
    // batch element against its budget, including unsupported/malformed batches.
    const result = charge([
      { key: JSON.stringify(["mcp", bucket, userId]), limit: reading ? 600 : quotas.content },
      { key: JSON.stringify(["mcp", bucket, userId, clientId]), limit: reading ? 300 : quotas.content },
    ], Math.max(1, calls.length));
    if ("retry" in result) return reject(response, result.retry);
    next();
  };
  return { preAuth, authenticated };
}
