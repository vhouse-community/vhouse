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

export const articlePath = (article: Pick<PublicArticle, "kind" | "slug">) =>
  `/${article.kind === "blog" ? "blog" : "stories"}/${encodeURIComponent(article.slug)}`;

export function publicContent() {
  return Promise.all([
    publicList<Project>("/projects"),
    publicList<PublicMaker>("/makers"),
    publicList<Post>("/posts"),
    publicList<PublicArticle>("/hub/articles"),
    publicList<PublicSetup>("/setups"),
  ]);
}

/** Public pages that do not depend on a record. Private and account routes stay out. */
export const staticRoutes: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/projects", priority: 0.9, changeFrequency: "daily" },
  { path: "/launches", priority: 0.8, changeFrequency: "daily" },
  { path: "/community", priority: 0.8, changeFrequency: "daily" },
  { path: "/builders", priority: 0.7, changeFrequency: "daily" },
  { path: "/setups", priority: 0.7, changeFrequency: "weekly" },
  { path: "/blog", priority: 0.6, changeFrequency: "weekly" },
  { path: "/peer-groups", priority: 0.5, changeFrequency: "weekly" },
  { path: "/ideas", priority: 0.5, changeFrequency: "weekly" },
  { path: "/build-board", priority: 0.5, changeFrequency: "weekly" },
  { path: "/starting-up", priority: 0.5, changeFrequency: "monthly" },
  { path: "/podcast", priority: 0.4, changeFrequency: "weekly" },
  { path: "/help", priority: 0.4, changeFrequency: "monthly" },
  { path: "/mcp", priority: 0.4, changeFrequency: "monthly" },
  { path: "/plus", priority: 0.3, changeFrequency: "monthly" },
];
