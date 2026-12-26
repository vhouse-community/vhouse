import { cache } from "react";
import { notFound } from "next/navigation";
import type { DirectoryEntryPage, DirectoryList, DirectoryOverview, EntryKind, Leaderboard } from "./ai-directory";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

/** Public, anonymous reads. Null means the API is unreachable, which pages show as a retryable state. */
async function directory<T>(path: string, optional = false): Promise<T | null> {
  let response: Response;
  try {
    response = await fetch(new URL(`/ai/${path}`, apiOrigin), { cache: "no-store", signal: AbortSignal.timeout(6000) });
  } catch {
    return null;
  }
  if (response.status === 404 && !optional) notFound();
  return response.ok ? response.json() as Promise<T> : null;
}

export const getOverview = cache(() => directory<DirectoryOverview>("overview", true));

export const getLeaderboard = cache((month: string) =>
  directory<Leaderboard>(month ? `leaderboard?month=${encodeURIComponent(month)}` : "leaderboard"));

export function getEntries(kind: EntryKind, query: Record<string, string | number>) {
  const params = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== "").map(([key, value]) => [key, String(value)]));
  return directory<DirectoryList>(`entries/${kind}?${params}`);
}

export const getEntry = cache((kind: EntryKind, slug: string) =>
  directory<DirectoryEntryPage>(`entries/${kind}/${encodeURIComponent(slug)}`));

export async function getBenchmark<T>(source: "terminal-bench" | "ccbench", fallback: T[]) {
  const entry = await directory<{ data: { items: T[] }; publishedAt: string }>(`entries/benchmark/${source}`, true);
  return entry?.data.items.length ? { items: entry.data.items, checkedAt: entry.publishedAt } : { items: fallback, checkedAt: null };
}
