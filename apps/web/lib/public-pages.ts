import { isCollection } from "./collections";
import { getLocale } from "./locale-server";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { Setup } from "./setups";
import type { IranDirectory, Tool, ToolsPage } from "./tools";
import type { MakerPageData, Post, Project } from "./types";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";
// Match the standalone API's session cookie so existing sessions still work.
const sessionCookie = "vhouse_session";

async function getPageData<T>(path: string): Promise<T | null> {
  const token = (await cookies()).get(sessionCookie)?.value;
  let response: Response;
  try {
    response = await fetch(new URL(path, apiOrigin), {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
      headers: token && /^[a-f0-9]{64}$/.test(token) ? { Cookie: `${sessionCookie}=${token}` } : {},
    });
  } catch {
    return null;
  }
  if (response.status === 404 && !isCollection(path.split("?")[0].replace("/makers/", "/builders/"))) notFound();
  if (!response.ok) return null;
  return response.json();
}

export const getProjectPage = cache(async (slug: string) =>
  getPageData<Project>(`/projects/${encodeURIComponent(slug)}?locale=${await getLocale()}`));

export const getMakerPage = cache(async (handle: string) =>
  getPageData<MakerPageData>(`/makers/${encodeURIComponent(handle)}?locale=${await getLocale()}`));

export const getPostPage = cache(async (id: string) =>
  getPageData<Post>(`/posts/${encodeURIComponent(id)}?locale=${await getLocale()}`));

export const getSetupPage = cache((id: string) =>
  getPageData<Setup>(`/setups/${encodeURIComponent(id)}`));

export type BlogArticle = {
  slug: string; title: string; summary: string; body?: string; kind: string;
  published: boolean; locked?: boolean; premium?: boolean; createdAt?: string; updatedAt?: string;
  publishedAt?: string | null; audioUrl?: string; projectSlug?: string;
  author?: { name: string; handle: string };
};

export const getBlogArticle = cache((slug: string) =>
  getPageData<BlogArticle>(`/hub/articles/${encodeURIComponent(slug)}`));

export const getToolPage = cache(async (slug: string) =>
  getPageData<Tool>(`/tools/${encodeURIComponent(slug)}?locale=${await getLocale()}`));

export const getToolsPage = (path: string) => getPageData<ToolsPage>(path);

export const getIranDirectory = async () => getPageData<IranDirectory>(`/tools/iran?locale=${await getLocale()}`);
