import { localePath } from "./locale-path";
import { resolveLocale } from "./locale";
import { projectScreens, type Project } from "./types";

export const savedKey = "vhouse:saved-projects";
export const seenKey = "vhouse:seen-projects";

export function readSlugs(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((slug) => typeof slug === "string") : [];
  } catch { return []; }
}

export function discoveryOrder(projects: Project[], seen: string[], saved: string[]) {
  const visited = new Set(seen);
  const unique = [...new Map(projects.map(p => [p.slug, p])).values()];
  const favorites = new Set(saved);
  const interests = new Set(projects.filter(p => favorites.has(p.slug) && p.category !== "other").map(p => p.category));
  const result: Project[] = [];
  for (const repeat of [false, true]) {
    const pool = unique.filter(p => visited.has(p.slug) === repeat);
    const popular = pool.slice().sort((a, b) =>
      Number(!!projectScreens(b).length) - Number(!!projectScreens(a).length)
      || Number(interests.has(b.category)) - Number(interests.has(a.category)) || b.votes - a.votes);
    const recent = pool.slice().sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    const used = new Set<string>();
    let top = 0, fresh = 0;
    while (used.size < pool.length) {
      while (used.has(popular[top]?.slug)) top++;
      while (used.has(recent[fresh]?.slug)) fresh++;
      const next = used.size % 3 === 2 ? recent[fresh++] : popular[top++];
      result.push(next);
      used.add(next.slug);
    }
  }
  return result;
}

export function shareUrl(origin: string, slug: string, locale: string, source: string, surface: string, postId?: string) {
  const path = postId ? "/community/posts/" + encodeURIComponent(postId) : "/projects/" + encodeURIComponent(slug);
  const url = new URL(localePath(path, resolveLocale(locale)), origin);
  url.search = new URLSearchParams({ utm_source: source, utm_medium: "social", utm_campaign: postId ? "test_request" : "launch", utm_content: surface + "_" + (postId ?? slug) }).toString();
  return url.href;
}
