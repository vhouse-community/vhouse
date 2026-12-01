import { cache } from "react";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import type { Maker, Project } from "./types";

const apiOrigin = process.env.API_ORIGIN || "http://127.0.0.1:4000";

async function getPageData<T>(path: string): Promise<T | null> {
  const token = (await cookies()).get("shipir_session")?.value;
  let response: Response;
  try {
    response = await fetch(new URL(path, apiOrigin), {
      cache: "no-store",
      signal: AbortSignal.timeout(3000),
      headers: token && /^[a-f0-9]{64}$/.test(token) ? { Cookie: `shipir_session=${token}` } : {},
    });
  } catch {
    return null;
  }
  if (response.status === 404) notFound();
  if (!response.ok) return null;
  return response.json();
}

export const getProjectPage = cache((slug: string) =>
  getPageData<Project>(`/projects/${encodeURIComponent(slug)}`));

export const getMakerPage = cache((handle: string) =>
  getPageData<Maker & { projects: Project[] }>(`/makers/${encodeURIComponent(handle)}`));
