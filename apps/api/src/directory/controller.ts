import { Controller, Get, Inject, NotFoundException, Param, Query, Res } from "@nestjs/common";
import type { Response } from "express";
import { z } from "zod";
import { Database } from "../database";
import { Prisma } from "../generated/prisma/client";
import { normalizeSearchText, toolCategoryLabel } from "../tools-directory";
import { read } from "../validation";
import { logoHost, siteLogo } from "./logos";
import { benchmarkModels, modelGroups } from "./model-groups";
import { entryKinds } from "./sources";
import { directorySourceStatus } from "./sync";

const slugInput = /^[\p{L}\p{N}][\p{L}\p{N}-]{0,119}$/u;
const listKind = z.enum(entryKinds).exclude(["leaderboard"]);
const listQuery = z.object({
  q: z.string().trim().max(80).default(""),
  group: z.string().trim().max(32).default(""),
  category: z.string().trim().max(80).default(""),
  company: z.string().trim().max(80).default(""),
  sort: z.enum(["top", "new", "name"]).default("top"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

const cardSelect = {
  kind: true, slug: true, name: true, tagline: true, url: true, category: true, company: true, rank: true,
  data: true, publishedAt: true, source: true, sourceUrl: true, updatedAt: true,
} satisfies Prisma.AiEntrySelect;

const toolSelect = {
  slug: true, name: true, tagline: true, category: true, pricing: true, company: true, companySlug: true, website: true,
  availability: true, source: true, sourceSlug: true, createdAt: true, voteCount: true,
} satisfies Prisma.ToolSelect;

type ToolRow = Prisma.ToolGetPayload<{ select: typeof toolSelect }>;
const toolCard = (tool: ToolRow) => ({ ...tool, categoryLabel: toolCategoryLabel(tool.category) });

interface BoardItem { slug: string; name: string; rank: number; badge: string }
const boardItems = (data: unknown) => ((data ?? {}) as { items?: BoardItem[] }).items ?? [];

@Controller("ai")
export class AiDirectoryController {
  constructor(@Inject(Database) private readonly database: Database) {}

  @Get("overview")
  async overview() {
    const live = { status: "approved", OR: [{ availability: null }, { availability: { not: "discontinued" } }] } satisfies Prisma.ToolWhereInput;
    const [kinds, tools, newest, openModels, news, board, sources] = await Promise.all([
      this.database.aiEntry.groupBy({ by: ["kind"], _count: { _all: true } }),
      this.database.tool.count({ where: { status: "approved" } }),
      this.database.tool.findMany({ where: live, orderBy: [{ createdAt: "desc" }, { popularity: "desc" }, { slug: "asc" }], take: 8, select: toolSelect }),
      this.database.aiEntry.findMany({ where: { kind: "open-model" }, orderBy: { rank: "desc" }, take: 6, select: cardSelect }),
      this.database.aiEntry.findMany({ where: { kind: "news" }, orderBy: { publishedAt: "desc" }, take: 6, select: cardSelect }),
      this.board(undefined, 10),
      directorySourceStatus(this.database),
    ]);
    return {
      counts: { tool: tools, ...Object.fromEntries(kinds.map((row) => [row.kind, row._count._all])) },
      leaderboard: board,
      newest: newest.map(toolCard),
      openModels,
      news,
      sources: this.publicSources(sources),
    };
  }

  @Get("sources")
  async sources() {
    return { items: this.publicSources(await directorySourceStatus(this.database)) };
  }

  @Get("leaderboard")
  async leaderboard(@Query("month") month?: string) {
    if (month !== undefined && !/^\d{4}-\d{2}$/.test(month)) throw new NotFoundException("Ranking not found.");
    const board = await this.board(month);
    if (!board && month) throw new NotFoundException("Ranking not found.");
    return board ?? { month: null, months: [], items: [] };
  }

  @Get("logos/:kind/:slug")
  async logo(@Param("kind") kind: string, @Param("slug") slug: string, @Res() response: Response) {
    const website = !slugInput.test(slug) ? null
      : kind === "tool" ? (await this.database.tool.findFirst({ where: { slug, status: "approved" }, select: { website: true } }))?.website
        : kind === "company" ? (await this.database.aiEntry.findUnique({ where: { kind_slug: { kind, slug } }, select: { url: true } }))?.url
          : null;
    const host = website ? logoHost(website) : null;
    const logo = host ? await siteLogo(host) : null;
    response.setHeader("X-Content-Type-Options", "nosniff");
    if (!logo) {
      response.setHeader("Cache-Control", "public, max-age=3600");
      response.status(404).end();
      return;
    }
    response.setHeader("Cache-Control", "public, max-age=604800, stale-while-revalidate=2592000");
    response.setHeader("Content-Type", logo.type);
    response.end(logo.body);
  }

  @Get("entries/:kind")
  async list(@Param("kind") rawKind: string, @Query() rawQuery: Record<string, string | undefined>) {
    const kind = this.kind(rawKind);
    const query = read(listQuery, rawQuery);
    const tokens = normalizeSearchText(query.q).split(" ").filter(Boolean);
    const search: Prisma.AiEntryWhereInput = {
      kind,
      ...(query.company ? { company: query.company } : {}),
      ...(tokens.length ? { AND: tokens.map((token) => ({ searchText: { contains: token } })) } : {}),
    };
    const where: Prisma.AiEntryWhereInput = { ...search, ...(query.category ? { category: query.category } : {}) };
    const newest: Prisma.AiEntryOrderByWithRelationInput[] = [{ publishedAt: "desc" }, { name: "asc" }];
    // Prices and headlines have no editorial rank, so their default order is recency.
    const orderBy = query.sort === "name" ? [{ name: "asc" as const }, { slug: "asc" as const }]
      : query.sort === "new" || kind === "news" || kind === "api-model" ? newest
        : [{ rank: "desc" as const }, ...newest];
    if (kind === "model" || kind === "api-model" || kind === "open-model") {
      // Facets overlap. Count each against the other active filters before slicing the page.
      const rows = await this.database.aiEntry.findMany({ where: search, orderBy: [...orderBy, { id: "asc" }], select: cardSelect });
      const groups: Record<string, number> = { all: 0 };
      const types = new Map<string, number>();
      const matches = rows.filter(row => {
        const flags = modelGroups(kind, row.data);
        const typeMatches = !query.category || row.category === query.category;
        const groupMatches = !query.group || flags.includes(query.group);
        if (typeMatches) {
          groups.all++;
          for (const flag of flags) groups[flag] = (groups[flag] ?? 0) + 1;
        }
        if (groupMatches && row.category) types.set(row.category, (types.get(row.category) ?? 0) + 1);
        return typeMatches && groupMatches;
      });
      const total = matches.length;
      const pages = Math.max(1, Math.ceil(total / query.limit));
      return {
        items: matches.slice((query.page - 1) * query.limit, query.page * query.limit),
        meta: { page: query.page, limit: query.limit, total, pages, hasMore: query.page < pages },
        groups,
        categories: Array.from(types, ([value, count]) => ({ value, count })).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
      };
    }
    const [total, items, categories] = await Promise.all([
      this.database.aiEntry.count({ where }),
      this.database.aiEntry.findMany({ where, orderBy, skip: (query.page - 1) * query.limit, take: query.limit, select: cardSelect }),
      this.database.aiEntry.groupBy({ by: ["category"], where: search, _count: { _all: true } }),
    ]);
    const pages = Math.max(1, Math.ceil(total / query.limit));
    return {
      items,
      meta: { page: query.page, limit: query.limit, total, pages, hasMore: query.page < pages },
      categories: categories
        .filter((row) => row.category)
        .map((row) => ({ value: row.category, count: row._count._all }))
        .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
    };
  }

  @Get("entries/:kind/:slug")
  async one(@Param("kind") rawKind: string, @Param("slug") slug: string) {
    const kind = this.kind(rawKind);
    const entry = slugInput.test(slug)
      ? await this.database.aiEntry.findUnique({ where: { kind_slug: { kind, slug } }, select: { ...cardSelect, description: true } })
      : null;
    if (!entry) throw new NotFoundException("Entry not found.");
    if (kind === "benchmark" && entry.slug === "terminal-bench") {
      const models = await this.database.aiEntry.findMany({ where: { kind: "model" }, select: { name: true, company: true, data: true } });
      entry.data = benchmarkModels(entry.data, models);
    }
    const owner = kind === "company" ? entry.slug : kind === "model" || kind === "hardware" ? entry.company : "";
    const order = [{ rank: "desc" as const }, { publishedAt: "desc" as const }];
    const [company, models, hardware, tools] = owner ? await Promise.all([
      kind === "company" ? null : this.database.aiEntry.findUnique({ where: { kind_slug: { kind: "company", slug: owner } }, select: cardSelect }),
      this.database.aiEntry.findMany({ where: { kind: "model", company: owner, slug: { not: slug } }, orderBy: order, take: 12, select: cardSelect }),
      this.database.aiEntry.findMany({ where: { kind: "hardware", company: owner, slug: { not: slug } }, orderBy: order, take: 8, select: cardSelect }),
      this.database.tool.findMany({ where: { companySlug: owner, status: "approved" }, orderBy: { popularity: "desc" }, take: 12, select: toolSelect }),
    ]) : [null, [], [], []];
    return { ...entry, related: { company, models, hardware, tools: tools.map(toolCard) } };
  }

  private kind(value: string) {
    const kind = listKind.safeParse(value);
    if (!kind.success) throw new NotFoundException("Unknown directory section.");
    return kind.data;
  }

  private publicSources(sources: Awaited<ReturnType<typeof directorySourceStatus>>) {
    // Error details stay in the admin panel.
    return sources.map(({ id, name, homepage, license, provides, records, intervalMinutes, lastSuccessAt }) =>
      ({ id, name, homepage, license, provides, records, intervalMinutes, lastSuccessAt }));
  }

  private async board(month?: string, limit = 200) {
    const months = await this.database.aiEntry.findMany({ where: { kind: "leaderboard" }, orderBy: { slug: "desc" }, select: { slug: true } });
    const index = month ? months.findIndex((row) => row.slug === month) : 0;
    if (index < 0 || !months[index]) return null;
    const wanted = [months[index].slug, months[index + 1]?.slug].filter((slug): slug is string => Boolean(slug));
    const rows = await this.database.aiEntry.findMany({ where: { kind: "leaderboard", slug: { in: wanted } }, select: { slug: true, data: true } });
    const items = boardItems(rows.find((row) => row.slug === wanted[0])?.data);
    const before = boardItems(rows.find((row) => row.slug === wanted[1])?.data);
    const previous = new Map(before.map((item) => [item.slug, item.rank]));
    const shown = [...items].sort((a, b) => a.rank - b.rank).slice(0, limit);
    const tools = await this.database.tool.findMany({
      where: { source: "bestofai", status: "approved", sourceId: { in: shown.map((item) => item.slug) } }, select: toolSelect,
    });
    const bySource = new Map(tools.map((tool) => [tool.sourceSlug, tool]));
    return {
      month: months[index].slug,
      months: months.map((row) => row.slug),
      total: items.length,
      items: shown.map((item) => {
        const tool = bySource.get(item.slug);
        const old = previous.get(item.slug);
        return {
          rank: item.rank, name: tool?.name ?? item.name, badge: item.badge || null, tool: tool ? toolCard(tool) : null,
          change: old === undefined ? null : old - item.rank, isNew: before.length > 0 && old === undefined,
        };
      }),
    };
  }
}
