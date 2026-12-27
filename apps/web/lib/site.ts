import type { ToolSummary } from "./tools";
import type { Maker, Post, Project } from "./types";

/** Public origin used for canonical URLs, the sitemap and robots.txt. */
export const siteOrigin = (process.env.SITE_ORIGIN || process.env.APP_ORIGIN || "https://vhouse.org").replace(/\/+$/, "");

export const siteUrl = (path = "/") => new URL(path, `${siteOrigin}/`).toString();

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

/** Anonymous, short-lived read of a public API list. Returns an empty list when the API is unreachable. */
export async function publicList<T>(path: string): Promise<T[]> {
  try {
    const response = await fetch(new URL(path, apiOrigin), { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) return [];
    const data: unknown = await response.json();
    if (Array.isArray(data)) return data as T[];
    const items = (data as { items?: unknown } | null)?.items;
    return Array.isArray(items) ? items as T[] : [];
  } catch {
    return [];
  }
}

export type PublicArticle = { slug: string; title: string; summary?: string; kind: string; createdAt: string };
export type PublicMaker = Pick<Maker, "handle" | "name"> & { bio?: string | null; projectCount?: number; postCount?: number };
export type PublicSetup = { id: string; title?: string; summary?: string; updatedAt?: string; createdAt?: string };
export type PublicTool = { slug: string; createdAt?: string };

export const articlePath = (article: Pick<PublicArticle, "kind" | "slug">) =>
  `/${article.kind === "blog" ? "blog" : "stories"}/${encodeURIComponent(article.slug)}`;

export function publicContent() {
  return Promise.all([
    publicList<Project>("/projects"),
    publicList<Maker & PublicMaker>("/makers"),
    publicList<Post>("/posts"),
    publicList<PublicArticle>("/hub/articles"),
    publicList<PublicSetup>("/setups"),
  ]);
}

/** Reads the public tool directory page by page; the API caps each page at 100 items. */
export async function publicTools(maxPages = 100, query = "sort=popular"): Promise<ToolSummary[]> {
  const tools = new Map<string, ToolSummary>();
  for (let page = 1; page <= maxPages; page += 1) {
    try {
      const response = await fetch(new URL(`/tools?limit=100&page=${page}&${query}`, apiOrigin), {
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      });
      if (!response.ok) break;
      const data = await response.json() as { items?: ToolSummary[]; meta?: { hasMore?: boolean } };
      if (!Array.isArray(data.items) || !data.items.length) break;
      const previous = tools.size;
      for (const item of data.items) tools.set(item.slug, item);
      if (!data.meta?.hasMore || previous === tools.size) break;
    } catch {
      break;
    }
  }
  return [...tools.values()];
}

/** Public pages that do not depend on a record. Private and account routes stay out. */
export const staticRoutes: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/projects", priority: 0.9, changeFrequency: "daily" },
  { path: "/community", priority: 0.8, changeFrequency: "daily" },
  { path: "/builders", priority: 0.7, changeFrequency: "daily" },
  { path: "/setups", priority: 0.7, changeFrequency: "weekly" },
  { path: "/tools/iran", priority: 0.7, changeFrequency: "weekly" },
  { path: "/tools/advisor", priority: 0.7, changeFrequency: "weekly" },
  { path: "/tools", priority: 0.9, changeFrequency: "daily" },
  { path: "/tools/benchmarks", priority: 0.7, changeFrequency: "monthly" },
  { path: "/tools/leaderboard", priority: 0.7, changeFrequency: "monthly" },
  { path: "/tools/models", priority: 0.7, changeFrequency: "daily" },
  { path: "/tools/companies", priority: 0.6, changeFrequency: "weekly" },
  { path: "/tools/skills", priority: 0.6, changeFrequency: "weekly" },
  { path: "/tools/hardware", priority: 0.5, changeFrequency: "weekly" },
  { path: "/tools/news", priority: 0.6, changeFrequency: "daily" },
  { path: "/blog", priority: 0.6, changeFrequency: "weekly" },
  { path: "/peer-groups", priority: 0.5, changeFrequency: "weekly" },
  { path: "/ideas", priority: 0.5, changeFrequency: "weekly" },
  { path: "/build-board", priority: 0.5, changeFrequency: "weekly" },
  { path: "/starting-up", priority: 0.5, changeFrequency: "monthly" },
  { path: "/podcast", priority: 0.4, changeFrequency: "weekly" },
  { path: "/mcp", priority: 0.4, changeFrequency: "monthly" },
  { path: "/docs", priority: 0.6, changeFrequency: "monthly" },
  { path: "/mcp/docs", priority: 0.5, changeFrequency: "monthly" },
  { path: "/plus", priority: 0.3, changeFrequency: "monthly" },
];
