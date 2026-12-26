import { entries, paths } from "../lib/collections";
import { localePath } from "../lib/locale-path";
import type { MetadataRoute } from "next";
import { setupExamples } from "../lib/setup-examples";
import { articlePath, publicContent, publicTools, siteUrl, staticRoutes } from "../lib/site";

export const dynamic = "force-dynamic";

const date = (value?: string) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value) : undefined);

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [projects, makers, posts, articles, setups] = await publicContent();
  const tools = await publicTools();
  const now = new Date();
  const existing = new Set([...projects.map(p => "/projects/" + p.slug), ...makers.map(m => "/builders/" + m.handle), ...tools.map(t => "/tools/" + t.slug)]);
  const records: MetadataRoute.Sitemap = [
    ...paths.filter(path => !existing.has(path) && entries(path, projects, tools, makers).length)
      .map(path => ({ url: siteUrl(path), changeFrequency: "daily" as const, priority: 0.75 })),
    ...staticRoutes.map(({ path, priority, changeFrequency }) => ({ url: siteUrl(path), lastModified: now, changeFrequency, priority })),
    ...projects.map((project) => ({
      url: siteUrl(`/projects/${encodeURIComponent(project.slug)}`),
      lastModified: date(project.updatedAt) ?? date(project.createdAt),
      changeFrequency: "weekly" as const,
      priority: 0.8,
      images: (project.images ?? []).filter(({ kind }) => kind !== "icon").slice(0, 3).map(({ url }) => siteUrl(url)),
    })),
    ...makers.filter((maker) => (maker.projectCount ?? 0) + (maker.postCount ?? 0) > 0).map((maker) => ({
      url: siteUrl(`/builders/${encodeURIComponent(maker.handle)}`), changeFrequency: "weekly" as const, priority: 0.6,
    })),
    ...posts.map((post) => ({
      url: siteUrl(`/community/posts/${encodeURIComponent(post.id)}`), lastModified: date(post.createdAt), changeFrequency: "weekly" as const, priority: 0.5,
    })),
    ...articles.map((article) => ({ url: siteUrl(articlePath(article)), lastModified: date(article.createdAt), changeFrequency: "monthly" as const, priority: 0.6 })),
    ...setups.map((setup) => ({
      url: siteUrl(`/setups/${encodeURIComponent(setup.id)}`), lastModified: date(setup.updatedAt) ?? date(setup.createdAt), changeFrequency: "monthly" as const, priority: 0.5,
    })),
    ...setupExamples.map(({ slug }) => ({ url: siteUrl(`/setups/examples/${slug}`), changeFrequency: "monthly" as const, priority: 0.4 })),
    ...tools.map((tool) => ({
      url: siteUrl(`/tools/${encodeURIComponent(tool.slug)}`), lastModified: date(tool.createdAt), changeFrequency: "weekly" as const, priority: 0.5,
    })),
  ];
  return records.map(record => {
    const path = new URL(record.url).pathname;
    return { ...record, alternates: { languages: { fa: record.url, en: siteUrl(localePath(path, "en")), ru: siteUrl(localePath(path, "ru")), "x-default": record.url } } };
  });
}
