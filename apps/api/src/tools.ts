import { queuePublishedTool } from "./integrations";
import { BadRequestException, Body, ConflictException, Controller, Get, Inject, NotFoundException, Param, Post, Put, Query, Req } from "@nestjs/common";
import type { Request } from "express";
import { z } from "zod";
import { Auth } from "./auth";
import { Database, isConflict } from "./database";
import { Prisma } from "./generated/prisma/client";
import { RbacService } from "./rbac";
import { mentionSelect, mentionText } from "./project-translations";
import { projectLocale, read, voteInput, type ProjectLocale } from "./validation";
import {
  normalizeSearchText,
  popularityScore,
  reservedToolSlugs,
  taaftSourceAttribution,
  toolCategoryLabel,
  toolCategorySlugs,
  toolPricingSlugs,
  toolSearchText,
} from "./tools-directory";

import { findIranReview, iranAccessReviews, iranAccessStatuses, publicIranReview } from "./iran-access";
import { directorySources } from "./directory/sources";

const categoryValues = [...toolCategorySlugs] as unknown as [string, ...string[]];
const pricingValues = [...toolPricingSlugs] as unknown as [string, ...string[]];
export const toolCategory = z.enum(categoryValues);
const toolTag = z.enum(["multiple_models", "free", "desktop", "web", "open_source", "self_hosted", "tab_completion"]);
export const toolPricing = z.enum(pricingValues);
const iranAnswer = z.enum(["yes", "no", "unknown"]);
export const toolStatus = z.enum(["pending", "approved", "rejected"]);
const toolSort = z.enum(["top", "used", "new", "rating", "popular"]);
const toolFlag = z.enum(["hasApi", "openSource", "agentic", "mcp", "local", "noSignup", "featured", "sota"]);
const toolSlug = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const catalogHarnessId = z.string().trim().max(120).regex(/^harness\/[a-z0-9][a-z0-9._-]{0,79}$/);
const webLink = z.string().trim().max(2048).refine((value) => {
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const url = new URL(value);
    return Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}, "Enter a full HTTP or HTTPS link.");

export { toolTag, iranAnswer };

const toolFields = {
  name: z.string().trim().min(2).max(60),
  tagline: z.string().trim().min(8).max(140),
  description: z.string().trim().min(20).max(2000),
  website: webLink,
  category: toolCategory,
  tags: z.array(toolTag).max(7).transform((items) => [...new Set(items)]),
  pricing: toolPricing,
  worksFromIran: iranAnswer,
  iranPayment: iranAnswer,
  persianSupport: iranAnswer,
  catalogId: catalogHarnessId.or(z.literal("")),
};

export const toolInput = z.object({
  ...toolFields,
  tags: toolFields.tags.default([]),
  worksFromIran: iranAnswer.default("unknown"),
  iranPayment: iranAnswer.default("unknown"),
  persianSupport: iranAnswer.default("unknown"),
  catalogId: toolFields.catalogId.default(""),
});

// Edits carry no defaults, so omitted fields keep their stored values.
export const toolPatchInput = z.object(toolFields).partial()
  .refine((patch) => Object.keys(patch).length > 0, "Send at least one field to change.");

const listToolsQuery = z.object({
  q: z.string().trim().max(80).default(""),
  category: toolCategory.optional(),
  feature: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{0,89}$/).optional(),
  tag: toolTag.optional(),
  pricing: toolPricing.optional(),
  flag: toolFlag.optional(),
  iran: z.enum(iranAccessStatuses).optional(),
  sort: toolSort.default("top"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(24),
});

const compareQuery = z.object({
  slugs: z.string().trim().min(1).max(500),
});

const saveInput = z.object({ saved: z.boolean() });

// Names compare case-insensitively without spaces or punctuation, so "Claude Code" and "claude-code" match.
function normalizedName(value: string) {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

// Many tools live on shared hosts (a GitHub repo, a marketplace page), so those compare by
// owner/name path; every other website compares by host.
const sharedHosts = new Set([
  "github.com", "gitlab.com", "bitbucket.org", "codeberg.org", "huggingface.co", "npmjs.com",
  "pypi.org", "marketplace.visualstudio.com", "plugins.jetbrains.com", "chromewebstore.google.com",
]);

function websiteKey(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (!sharedHosts.has(host)) return host;
    const path = url.pathname.toLowerCase().split("/").filter(Boolean).slice(0, 2).join("/");
    return path ? `${host}/${path}` : "";
  } catch {
    return "";
  }
}

function slugBase(name: string) {
  const slug = name.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64).replace(/-+$/, "");
  return slug || "tool";
}

async function uniqueSlug(database: Database, base: string) {
  let slug = base;
  for (let suffix = 2; reservedToolSlugs.has(slug) || await database.tool.findUnique({ where: { slug }, select: { id: true } }); suffix += 1) {
    slug = `${base}-${suffix}`;
  }
  return slug;
}

const duplicateMessage = "This tool is already listed or waiting for review.";

// Finds an existing tool with the same normalized name or website key, ignoring `excludeId`.
export async function findDuplicateTool(database: Database, name: string, website: string, excludeId?: string) {
  const key = normalizedName(name);
  const site = websiteKey(website);
  const existing = await database.tool.findMany({ select: { id: true, slug: true, name: true, website: true } });
  return existing.find((tool) => tool.id !== excludeId &&
    (normalizedName(tool.name) === key || (site !== "" && websiteKey(tool.website) === site)));
}

// Keeps legacy community submissions searchable alongside ingested directory entries.
export function communityToolSearchText(input: {
  name: string;
  tagline: string;
  description: string;
  category: string;
  tags?: string[];
  pricing: string;
}) {
  return toolSearchText([
    input.name,
    input.tagline,
    input.description,
    input.category,
    toolCategoryLabel(input.category),
    (input.tags ?? []).join(" "),
    input.pricing,
  ]);
}

// Shared by member submissions (pending) and admin creation (usually approved).
export async function createTool(database: Database, submitterId: string, body: unknown, status: z.infer<typeof toolStatus>) {
  const data = read(toolInput, body);
  const duplicate = await findDuplicateTool(database, data.name, data.website);
  if (duplicate) throw new ConflictException({ message: duplicateMessage, slug: duplicate.slug });

  const slug = await uniqueSlug(database, slugBase(data.name));
  try {
    return await database.$transaction(async (tx) => {
      const tool = await tx.tool.create({
        data: {
          ...data,
          slug,
          catalogId: data.catalogId || null,
          status,
          submitterId,
          searchText: communityToolSearchText(data),
        },
        select: { id: true, slug: true, status: true, name: true, tagline: true },
      });
      await queuePublishedTool(tx, tool);
      return { id: tool.id, slug: tool.slug, status: tool.status };
    });
  } catch (error) {
    if (isConflict(error)) throw new ConflictException(duplicateMessage);
    throw error;
  }
}

function tagList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function newestFirst(a: { createdAt: Date; slug: string }, b: { createdAt: Date; slug: string }) {
  return b.createdAt.getTime() - a.createdAt.getTime() || a.slug.localeCompare(b.slug);
}

function toolCardSelect(userId?: string) {
  return {
    slug: true,
    name: true,
    website: true,
    tagline: true,
    summary: true,
    category: true,
    tags: true,
    sourceTags: true,
    pricing: true,
    worksFromIran: true,
    iranPayment: true,
    persianSupport: true,
    catalogId: true,
    createdAt: true,
    voteCount: true,
    saveCount: true,
    viewCount: true,
    rating: true,
    ratingCount: true,
    ratingScore: true,
    popularity: true,
    featured: true,
    sota: true,
    hasApi: true,
    openSource: true,
    agentic: true,
    mcp: true,
    local: true,
    noSignup: true,
    pricingModel: true,
    pricingStartingPrice: true,
    pricingBillingFrequency: true,
    pricingPriceStr: true,
    company: true,
    companySlug: true,
    task: true,
    taskSlug: true,
    launchDate: true,
    source: true,
    sourceUrl: true,
    sourceRefUrl: true,
    sourceSlug: true,
    sourceRank: true,
    availability: true,
    searchText: true,
    votes: { where: { userId: userId ?? "" }, select: { userId: true } },
    saves: { where: { userId: userId ?? "" }, select: { userId: true } },
    features: {
      select: { feature: { select: { slug: true, name: true } } },
      orderBy: [{ feature: { sortOrder: "asc" } }, { featureId: "asc" }],
    },
  } satisfies Prisma.ToolSelect;
}

type RawToolCard = Prisma.ToolGetPayload<{ select: ReturnType<typeof toolCardSelect> }>;

function formatTool<T extends {
  name: string;
  website: string;
  category: string;
  voteCount: number;
  votes: unknown[];
  saves: unknown[];
  tags: unknown;
  sourceTags: unknown;
  features: Array<{ feature: { slug: string; name: string } }>;
  searchText?: string;
}>(row: T) {
  const { voteCount, votes, saves, tags, sourceTags, features, website, searchText: _searchText, ...tool } = row;
  return {
    ...tool,
    iranAccess: findIranReview({ name: row.name, website }),
    tags: tagList(tags),
    sourceTags: tagList(sourceTags),
    features: features.map((link) => ({ slug: link.feature.slug, name: link.feature.name })),
    categoryLabel: toolCategoryLabel(tool.category),
    votes: voteCount,
    voted: votes.length > 0,
    saved: saves.length > 0,
  };
}

function toolSearchHaystack(card: ReturnType<typeof formatTool<RawToolCard>> & { popularity?: number }) {
  const featureText = card.features.map((feature) => `${feature.slug} ${feature.name}`).join(" ");
  return normalizeSearchText([
    card.name,
    card.tagline,
    card.summary,
    card.task,
    card.company,
    card.category,
    toolCategoryLabel(card.category),
    card.tags.join(" "),
    card.sourceTags.join(" "),
    card.pricing,
    featureText,
  ].join(" "));
}

function relevanceScore(card: ReturnType<typeof formatTool<RawToolCard>>, normalizedQuery: string) {
  if (!normalizedQuery) return 0;
  const name = normalizeSearchText(card.name);
  let score = 0;
  if (name === normalizedQuery) score += 100;
  else if (name.startsWith(normalizedQuery)) score += 70;
  else if (name.includes(normalizedQuery)) score += 50;
  else if (normalizeSearchText(card.tagline).includes(normalizedQuery)) score += 20;
  if (normalizeSearchText(card.task) === normalizedQuery) score += 15;
  if (card.company && normalizeSearchText(card.company).includes(normalizedQuery)) score += 10;
  return score;
}

// Member activity moves the score by its own share only, so it never erases what a source contributed.
function popularityChange(
  tool: { availability: string | null; voteCount?: number; saveCount?: number },
  before: { voteCount?: number; saveCount?: number },
  after: { voteCount?: number; saveCount?: number },
) {
  if (tool.availability === "discontinued") return { increment: 0 };
  return { increment: popularityScore({ ...tool, ...after }) - popularityScore({ ...tool, ...before }) };
}

type ProjectUse = { slug: string; name: string; tagline: string };

function stackCatalogIds(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const id = (item as { id?: unknown } | null)?.id;
    return typeof id === "string" ? [id] : [];
  });
}

// Maps each AI catalog id to the projects whose aiStack includes it, newest project first.
async function projectsByCatalogId(database: Database, locale?: ProjectLocale) {
  const projects = await database.project.findMany({
    select: { ...mentionSelect, slug: true, aiStack: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  const usage = new Map<string, ProjectUse[]>();
  for (const { aiStack, ...project } of projects) {
    for (const catalogId of new Set(stackCatalogIds(aiStack))) {
      const uses = usage.get(catalogId) ?? [];
      uses.push({ slug: project.slug, ...mentionText(project, locale) });
      usage.set(catalogId, uses);
    }
  }
  return usage;
}

// Reads every matching card without per-row relation filters. Those become one bound parameter per
// tool, which exceeds SQLite's limit once the directory holds about a thousand tools.
async function loadCards(database: Database, where: Prisma.ToolWhereInput): Promise<Array<RawToolCard & { id: string }>> {
  const { votes: _votes, saves: _saves, features: _features, ...scalars } = toolCardSelect();
  const [rows, links, features] = await Promise.all([
    database.tool.findMany({ where, select: { id: true, ...scalars } }),
    database.toolFeatureLink.findMany({ where: { tool: where }, select: { toolId: true, featureId: true } }),
    database.toolFeature.findMany({ select: { id: true, slug: true, name: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  const position = new Map(features.map((feature, index) => [feature.id, index]));
  const byTool = new Map<string, number[]>();
  for (const link of links) {
    const index = position.get(link.featureId);
    if (index === undefined) continue;
    const list = byTool.get(link.toolId);
    if (list) list.push(index);
    else byTool.set(link.toolId, [index]);
  }
  return rows.map((row) => ({
    ...row,
    votes: [],
    saves: [],
    features: (byTool.get(row.id) ?? []).sort((a, b) => a - b)
      .map((index) => ({ feature: { slug: features[index].slug, name: features[index].name } })),
  }));
}

// The signed-in member's own votes and saves, read only for the tools about to be returned.
async function memberMarks(database: Database, userId: string | undefined, toolIds: string[]) {
  if (!userId || !toolIds.length) return { voted: new Set<string>(), saved: new Set<string>() };
  const where = { userId, toolId: { in: toolIds } };
  const [votes, saves] = await Promise.all([
    database.toolVote.findMany({ where, select: { toolId: true } }),
    database.toolSave.findMany({ where, select: { toolId: true } }),
  ]);
  return { voted: new Set(votes.map((row) => row.toolId)), saved: new Set(saves.map((row) => row.toolId)) };
}

type FormattedToolCard = ReturnType<typeof formatTool<RawToolCard>>;

function decorateCard({ id, ...row }: RawToolCard & { id: string }, usage: Map<string, ProjectUse[]>) {
  const card = formatTool(row);
  return {
    id,
    card,
    searchText: row.searchText ?? "",
    usedBy: row.catalogId ? (usage.get(row.catalogId)?.length ?? 0) : 0,
    haystack: toolSearchHaystack(card),
  };
}

function matchesCardFilters(
  entry: ReturnType<typeof decorateCard>,
  filters: Partial<z.infer<typeof listToolsQuery>>,
  skip?: "category" | "feature" | "tag" | "pricing" | "flag",
) {
  const { card } = entry;
  if (skip !== "category" && filters.category && card.category !== filters.category) return false;
  if (skip !== "feature" && filters.feature && !card.features.some((feature) => feature.slug === filters.feature)) return false;
  if (skip !== "tag" && filters.tag && !card.tags.includes(filters.tag)) return false;
  if (skip !== "pricing" && filters.pricing && card.pricing !== filters.pricing) return false;
  if (skip !== "flag" && filters.flag && !card[filters.flag]) return false;
  return true;
}

function compareCards(sort: z.infer<typeof toolSort>, normalizedQuery: string) {
  return (
    a: ReturnType<typeof decorateCard>,
    b: ReturnType<typeof decorateCard>,
  ) => {
    const { card: left } = a;
    const { card: right } = b;
    if (sort === "new") return newestFirst(left, right);
    if (sort === "used") return b.usedBy - a.usedBy || right.votes - left.votes || newestFirst(left, right);
    if (sort === "rating") {
      return right.ratingScore - left.ratingScore || right.ratingCount - left.ratingCount
        || right.votes - left.votes || newestFirst(left, right);
    }
    if (sort === "popular") {
      const match = normalizedQuery ? relevanceScore(right, normalizedQuery) - relevanceScore(left, normalizedQuery) : 0;
      return match || right.popularity - left.popularity || right.votes - left.votes
        || right.ratingCount - left.ratingCount || newestFirst(left, right);
    }
    const relevance = normalizedQuery ? relevanceScore(right, normalizedQuery) - relevanceScore(left, normalizedQuery) : 0;
    return relevance || right.votes - left.votes || newestFirst(left, right);
  };
}

function catalogExtras(value: unknown) {
  const payload = (value ?? {}) as { alternatives?: unknown; badge?: unknown; discontinued?: { reason?: unknown; date?: unknown } | null };
  return {
    alternatives: tagList(payload.alternatives),
    badge: typeof payload.badge === "string" ? payload.badge : null,
    discontinued: payload.discontinued
      ? { reason: String(payload.discontinued.reason ?? ""), date: typeof payload.discontinued.date === "string" ? payload.discontinued.date : null }
      : null,
  };
}

@Controller("tools")
export class ToolsController {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(Auth) private readonly auth: Auth,
    @Inject(RbacService) private readonly rbac: RbacService,
  ) {}

  @Get()
  async list(@Req() request: Request, @Query() rawQuery: Record<string, string | undefined>) {
    const query = read(listToolsQuery, rawQuery);
    const user = await this.auth.current(request);
    const normalizedQuery = normalizeSearchText(query.q);
    const tokens = normalizedQuery ? normalizedQuery.split(" ").filter(Boolean) : [];

    const [rows, usage] = await Promise.all([
      loadCards(this.database, { status: "approved" }),
      projectsByCatalogId(this.database),
    ]);
    const decorated = rows.map((row) => decorateCard(row, usage));
    const matchingSearch = tokens.length
      ? decorated.filter((entry) => tokens.every((token) => entry.haystack.includes(token)))
      : decorated;
    const matchingAccess = query.iran
      ? matchingSearch.filter(({ card }) => (card.iranAccess?.status ?? "unknown") === query.iran)
      : matchingSearch;
    const filtered = matchingAccess.filter((entry) => matchesCardFilters(entry, query));
    filtered.sort(compareCards(query.sort, normalizedQuery));

    const total = filtered.length;
    const pages = Math.max(1, Math.ceil(total / query.limit));
    const start = (query.page - 1) * query.limit;
    const shown = filtered.slice(start, start + query.limit);
    const marks = await memberMarks(this.database, user?.id, shown.map((entry) => entry.id));
    const items = shown.map((entry) => ({
      ...entry.card,
      voted: marks.voted.has(entry.id),
      saved: marks.saved.has(entry.id),
      usedBy: entry.usedBy,
    }));

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        pages,
        hasMore: start + query.limit < total,
      },
      facets: this.buildFacets(matchingAccess),
      query: {
        q: query.q,
        category: query.category ?? null,
        feature: query.feature ?? null,
        tag: query.tag ?? null,
        pricing: query.pricing ?? null,
        flag: query.flag ?? null,
        iran: query.iran ?? null,
        sort: query.sort,
        page: query.page,
        limit: query.limit,
      },
    };
  }

  @Get("iran")
  async iranDirectory(@Query("locale") locale?: string) {
    const [tools, usage] = await Promise.all([
      this.database.tool.findMany({
        where: { status: "approved" },
        select: { name: true, website: true, slug: true, catalogId: true },
        orderBy: [{ popularity: "desc" }, { slug: "asc" }],
      }),
      projectsByCatalogId(this.database, projectLocale.safeParse(locale).data),
    ]);
    const reviewTools = new Map<string, (typeof tools)[number]>();
    for (const tool of tools) {
      const review = findIranReview(tool);
      if (review && !reviewTools.has(review.name)) reviewTools.set(review.name, tool);
    }
    return {
      items: iranAccessReviews.map((review) => {
        const tool = reviewTools.get(review.name);
        return {
          ...publicIranReview(review),
          slug: tool?.slug ?? null,
          projects: tool?.catalogId ? (usage.get(tool.catalogId) ?? []).slice(0, 3) : [],
        };
      }),
    };
  }

  @Get("meta")
  async meta() {
    const [rows, featureRows] = await Promise.all([
      this.database.tool.findMany({
        where: { status: "approved" },
        select: {
          category: true,
          pricing: true,
          tags: true,
          sourceTags: true,
          source: true,
          hasApi: true,
          openSource: true,
          agentic: true,
          mcp: true,
          local: true,
          noSignup: true,
          featured: true,
          sota: true,
          features: { select: { feature: { select: { slug: true, name: true } } } },
        },
      }),
      this.database.toolFeature.findMany({
        orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
        select: {
          slug: true,
          name: true,
          sourceOffset: true,
          sourceComplete: true,
          lastSyncedAt: true,
          toolsCount: true,
        },
      }),
    ]);

    const categoryCounts = new Map<string, number>();
    const featureCounts = new Map<string, number>();
    const featureLabels = new Map<string, string>();
    const pricingCounts = new Map<string, number>();
    const tagCounts = new Map<string, number>();
    const flagCounts = new Map<string, number>();
    const sourceCounts = new Map<string, number>();
    let featured = 0;
    for (const row of rows) {
      categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + 1);
      pricingCounts.set(row.pricing, (pricingCounts.get(row.pricing) ?? 0) + 1);
      sourceCounts.set(row.source, (sourceCounts.get(row.source) ?? 0) + 1);
      if (row.featured) featured += 1;
      for (const tag of tagList(row.tags)) tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      for (const flag of ["hasApi", "openSource", "agentic", "mcp", "local", "noSignup", "featured", "sota"] as const) {
        if (row[flag]) flagCounts.set(flag, (flagCounts.get(flag) ?? 0) + 1);
      }
      for (const link of row.features) {
        const slug = link.feature.slug;
        featureCounts.set(slug, (featureCounts.get(slug) ?? 0) + 1);
        featureLabels.set(slug, link.feature.name);
      }
    }
    for (const feature of featureRows) featureLabels.set(feature.slug, feature.name);
    const categories = [...categoryCounts.entries()]
      .map(([value, count]) => ({ value, label: toolCategoryLabel(value), count }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    const features = [...featureLabels.entries()]
      .map(([value, label]) => ({ value, label, count: featureCounts.get(value) ?? 0 }))
      .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
    const syncedFeatures = featureRows.map((feature) => ({
      slug: feature.slug,
      name: feature.name,
      toolsCount: feature.toolsCount,
      count: featureCounts.get(feature.slug) ?? 0,
      sourceComplete: feature.sourceComplete,
      lastSyncedAt: feature.lastSyncedAt,
    }));

    return {
      totals: {
        approved: rows.length,
        featured,
        features: featureRows.length,
        bySource: Object.fromEntries(sourceCounts),
      },
      categories,
      features,
      syncedFeatures,
      pricing: [...pricingCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
      tags: [...tagCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
      flags: [...flagCounts.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
      sorts: ["top", "popular", "rating", "used", "new"],
      sources: directorySources.map(({ id, name, homepage, license }) => ({ id, name, url: homepage, license })),
      attribution: taaftSourceAttribution(),
    };
  }

  @Get("compare")
  async compare(@Query() rawQuery: Record<string, string | undefined>, @Req() request: Request) {
    const parsed = read(compareQuery, rawQuery);
    const slugs = [...new Set(parsed.slugs.split(",").map((slug) => slug.trim()).filter(Boolean))];
    if (!slugs.length || slugs.length > 4 || slugs.some((slug) => !toolSlug.safeParse(slug).success)) {
      throw new BadRequestException("Choose one to four valid tool slugs to compare.");
    }
    const user = await this.auth.current(request);
    const [rows, usage] = await Promise.all([
      this.database.tool.findMany({
        where: { status: "approved", slug: { in: slugs } },
        select: {
          ...toolCardSelect(user?.id),
          description: true,
          website: true,
          status: true,
          domain: true,
          companyCountry: true,
          sourceWebsiteUrl: true,
          releaseVersion: true,
          versionReleasedAt: true,
          country: true,
          availability: true,
          language: true,
          sourceUpdatedAt: true,
          platforms: true,
          taskPath: true,
          deal: true,
        },
      }),
      projectsByCatalogId(this.database),
    ]);
    const bySlug = new Map(rows.map((row) => [row.slug, row]));
    const items = slugs.flatMap((slug) => {
      const row = bySlug.get(slug);
      if (!row) return [];
      const card = formatTool(row);
      return [{
        ...card,
        description: row.description,
        website: row.website,
        domain: row.domain,
        companyCountry: row.companyCountry,
        sourceWebsiteUrl: row.sourceWebsiteUrl,
        releaseVersion: row.releaseVersion,
        versionReleasedAt: row.versionReleasedAt,
        country: row.country,
        availability: row.availability,
        language: row.language,
        sourceUpdatedAt: row.sourceUpdatedAt,
        platforms: row.platforms,
        taskPath: row.taskPath,
        deal: row.deal,
        usedBy: row.catalogId ? (usage.get(row.catalogId)?.length ?? 0) : 0,
      }];
    });
    return { items, missing: slugs.filter((slug) => !bySlug.has(slug)) };
  }

  @Post()
  async create(@Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { slug, status } = await createTool(this.database, user.id, body, "pending");
    return { slug, status };
  }

  @Put(":slug/vote")
  async vote(@Param("slug") rawSlug: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { voted } = read(voteInput, body);
    const tool = toolSlug.safeParse(rawSlug).success
      ? await this.database.tool.findUnique({ where: { slug: rawSlug }, select: { id: true, status: true } })
      : null;
    if (!tool || tool.status !== "approved") throw new NotFoundException("Tool not found.");
    const toolId = tool.id;
    const key = { toolId, userId: user.id };

    try {
      return await this.database.$transaction(async (tx) => {
        // Acquire the tool write lock before reading vote state on either database.
        const current = await tx.tool.update({
          where: { id: toolId },
          data: { voteCount: { increment: 0 } },
          select: { voteCount: true },
        });
        const existing = await tx.toolVote.findUnique({
          where: { toolId_userId: key },
          select: { userId: true },
        });
        if (Boolean(existing) === voted) return { voted, votes: current.voteCount };

        if (voted) await tx.toolVote.create({ data: key });
        else await tx.toolVote.delete({ where: { toolId_userId: key } });

        const state = await tx.tool.findUniqueOrThrow({
          where: { id: toolId },
          select: { availability: true, saveCount: true },
        });
        const nextVotes = current.voteCount + (voted ? 1 : -1);
        const updated = await tx.tool.update({
          where: { id: toolId },
          data: {
            voteCount: { increment: voted ? 1 : -1 },
            popularity: popularityChange(state, { voteCount: current.voteCount }, { voteCount: nextVotes }),
          },
          select: { voteCount: true },
        });
        return { voted, votes: updated.voteCount };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new NotFoundException("Tool not found.");
      }
      throw error;
    }
  }

  @Put(":slug/save")
  async save(@Param("slug") rawSlug: string, @Body() body: unknown, @Req() request: Request) {
    const user = await this.auth.require(request);
    const { saved } = read(saveInput, body);
    const tool = toolSlug.safeParse(rawSlug).success
      ? await this.database.tool.findUnique({ where: { slug: rawSlug }, select: { id: true, status: true } })
      : null;
    if (!tool || tool.status !== "approved") throw new NotFoundException("Tool not found.");
    const toolId = tool.id;
    const key = { toolId, userId: user.id };

    try {
      return await this.database.$transaction(async (tx) => {
        const current = await tx.tool.update({
          where: { id: toolId },
          data: { saveCount: { increment: 0 } },
          select: { saveCount: true },
        });
        const existing = await tx.toolSave.findUnique({ where: { toolId_userId: key }, select: { userId: true } });
        if (Boolean(existing) === saved) return { saved, saves: current.saveCount };

        if (saved) await tx.toolSave.create({ data: key });
        else await tx.toolSave.delete({ where: { toolId_userId: key } });

        const state = await tx.tool.findUniqueOrThrow({
          where: { id: toolId },
          select: { availability: true, voteCount: true },
        });
        const nextSaves = current.saveCount + (saved ? 1 : -1);
        const updated = await tx.tool.update({
          where: { id: toolId },
          data: {
            saveCount: { increment: saved ? 1 : -1 },
            popularity: popularityChange(state, { saveCount: current.saveCount }, { saveCount: nextSaves }),
          },
          select: { saveCount: true },
        });
        return { saved, saves: updated.saveCount };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") {
        throw new NotFoundException("Tool not found.");
      }
      throw error;
    }
  }

  @Get(":slug/alternatives")
  async alternatives(
    @Param("slug") rawSlug: string,
    @Req() request: Request,
    @Query("limit") rawLimit?: string,
  ) {
    if (!toolSlug.safeParse(rawSlug).success) throw new NotFoundException("Tool not found.");
    const limit = read(z.coerce.number().int().min(1).max(12).default(6), rawLimit ?? 6);
    const user = await this.auth.current(request);
    const [current, usage] = await Promise.all([
      this.database.tool.findUnique({
        where: { slug: rawSlug },
        select: {
          id: true,
          slug: true,
          category: true,
          status: true,
          features: { select: { feature: { select: { slug: true } } } },
        },
      }),
      projectsByCatalogId(this.database),
    ]);
    if (!current || current.status !== "approved") throw new NotFoundException("Tool not found.");
    const items = await this.alternativesFor(
      { ...current, features: current.features.map((link) => ({ slug: link.feature.slug })) },
      user?.id,
      limit,
      usage,
    );
    return { items };
  }

  @Get(":slug")
  async one(@Param("slug") rawSlug: string, @Req() request: Request, @Query("locale") locale?: string) {
    if (!toolSlug.safeParse(rawSlug).success) throw new NotFoundException("Tool not found.");
    const user = await this.auth.current(request);
    const row = await this.database.tool.findUnique({
      where: { slug: rawSlug },
      select: {
        ...toolCardSelect(user?.id),
        id: true,
        description: true,
        website: true,
        status: true,
        submitterId: true,
        domain: true,
        companyCountry: true,
        sourceWebsiteUrl: true,
        releaseVersion: true,
        versionReleasedAt: true,
        country: true,
        availability: true,
        language: true,
        sourceUpdatedAt: true,
        platforms: true,
        taskPath: true,
        deal: true,
        sourcePayload: true,
      },
    });
    if (!row) throw new NotFoundException("Tool not found.");
    const { submitterId, sourcePayload, ...tool } = row;
    const extras = tool.source === "bestofai" ? catalogExtras(sourcePayload) : null;
    if (tool.status !== "approved" && !(await this.canReview(user?.id, submitterId))) {
      throw new NotFoundException("Tool not found.");
    }

    let viewCount = tool.viewCount;
    if (tool.status === "approved") {
      const updated = await this.database.tool.update({
        where: { slug: rawSlug },
        data: { viewCount: { increment: 1 } },
        select: { viewCount: true },
      });
      viewCount = updated.viewCount;
    }
    const usageByCatalog = await projectsByCatalogId(this.database, projectLocale.safeParse(locale).data);
    const usage = tool.catalogId ? (usageByCatalog.get(tool.catalogId) ?? []) : [];
    const formatted = formatTool(tool);
    const alternatives = tool.status === "approved"
      ? await this.alternativesFor(
        { id: tool.id, slug: tool.slug, category: tool.category, features: formatted.features },
        user?.id,
        6,
        usageByCatalog,
        extras?.alternatives,
      )
      : [];
    return {
      ...formatted,
      website: tool.website,
      viewCount,
      badge: extras?.badge ?? null,
      discontinued: extras?.discontinued ?? null,
      usedBy: usage.length,
      projects: usage.slice(0, 6),
      alternatives,
    };
  }

  private buildFacets(entries: Array<ReturnType<typeof decorateCard>>) {
    const categories = new Map<string, number>();
    const features = new Map<string, { label: string; count: number }>();
    const pricing = new Map<string, number>();
    const tags = new Map<string, number>();
    const flags = new Map<string, number>();
    for (const { card } of entries) {
      categories.set(card.category, (categories.get(card.category) ?? 0) + 1);
      pricing.set(card.pricing, (pricing.get(card.pricing) ?? 0) + 1);
      for (const tag of card.tags) tags.set(tag, (tags.get(tag) ?? 0) + 1);
      for (const flag of ["hasApi", "openSource", "agentic", "mcp", "local", "noSignup", "featured", "sota"] as const) {
        if (card[flag]) flags.set(flag, (flags.get(flag) ?? 0) + 1);
      }
      for (const feature of card.features) {
        const current = features.get(feature.slug) ?? { label: feature.name, count: 0 };
        current.count += 1;
        features.set(feature.slug, current);
      }
    }
    return {
      categories: [...categories.entries()]
        .map(([value, count]) => ({ value, label: toolCategoryLabel(value), count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
      features: [...features.entries()]
        .map(([value, item]) => ({ value, label: item.label, count: item.count }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
      pricing: [...pricing.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
      tags: [...tags.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
      flags: [...flags.entries()]
        .map(([value, count]) => ({ value, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  private async alternativesFor(
    current: { id: string; slug: string; category: string; features: Array<{ slug: string }> },
    userId: string | undefined,
    limit: number,
    usage: Map<string, ProjectUse[]>,
    curated: string[] = [],
  ) {
    const featureSlugs = current.features.map((feature) => feature.slug);
    const or: Prisma.ToolWhereInput[] = [{ category: current.category }];
    if (curated.length) or.push({ source: "bestofai", sourceId: { in: curated } });
    if (featureSlugs.length) {
      or.push({ features: { some: { feature: { slug: { in: featureSlugs } } } } });
    }
    const rows = await loadCards(this.database, { status: "approved", id: { not: current.id }, OR: or });
    const featureSet = new Set(featureSlugs);
    const ranked = rows.map(({ id, ...row }) => {
      const card = formatTool(row);
      const shared = card.features.filter((feature) => featureSet.has(feature.slug)).map((feature) => feature.slug);
      const sameCategory = card.category === current.category;
      // Alternatives named by the catalog's editors come first, in their order.
      const position = card.source === "bestofai" && card.sourceSlug ? curated.indexOf(card.sourceSlug) : -1;
      const score = (position >= 0 ? 10_000 - position : 0) + shared.length * 100 + (sameCategory ? 25 : 0)
        - (card.availability === "discontinued" ? 20_000 : 0);
      return { id, card, shared, score };
    }).sort((a, b) => b.score - a.score || b.card.popularity - a.card.popularity
      || b.card.votes - a.card.votes || b.card.ratingScore - a.card.ratingScore
      || a.card.name.localeCompare(b.card.name));
    const shown = ranked.slice(0, limit);
    const marks = await memberMarks(this.database, userId, shown.map((entry) => entry.id));
    return shown.map(({ id, card, shared }) => ({
      ...card,
      voted: marks.voted.has(id),
      saved: marks.saved.has(id),
      sharedFeatures: shared,
      usedBy: card.catalogId ? (usage.get(card.catalogId)?.length ?? 0) : 0,
    }));
  }

  // Pending and rejected tools are visible to their submitter and to members who can moderate tools.
  private async canReview(userId: string | undefined, submitterId: string | null) {
    if (!userId) return false;
    if (submitterId && userId === submitterId) return true;
    const access = await this.rbac.getUserAccess(userId);
    return this.rbac.hasPermission(access, "tools.moderate");
  }
}
