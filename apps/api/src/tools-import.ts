import type { Database } from "./database";
import { Prisma } from "./generated/prisma/client";
import {
  normalizeToolPricing,
  popularityScore,
  reservedToolSlugs,
  ratingScore,
  resolvePrimaryCategory,
  slugifyTool,
  taaftFeatureNames,
  taskSlugFor,
  toolCategoryLabel,
} from "./tools-directory";
import {
  buildToolsSnapshot,
  normalizeTaaftTool,
  snapshotSearchText,
  type TaaftFeature,
  type TaaftFeaturePage,
  type TaaftToolDetail,
  type TaaftToolListItem,
  type ToolsSnapshot,
  type ToolsSnapshotFeature,
  type ToolsSnapshotTool,
} from "./tools-snapshot";

export interface ToolsImportReport {
  features: number;
  tools: number;
  created: number;
  updated: number;
  links: number;
}

export interface ToolsImportOptions {
  status?: string;
  preserveStatus?: boolean;
}

export interface ToolPageImportReport {
  feature: string;
  seen: number;
  skipped: number;
  created: number;
  updated: number;
  links: number;
  sourceOffset: number;
  sourceComplete: boolean;
}

export interface ToolDetailImportReport {
  sourceId: string;
  found: boolean;
  created: boolean;
  updated: boolean;
  toolId: string | null;
}

function dateOrNull(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function jsonObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function jsonArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function dealValue(tool: ToolsSnapshotTool): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return tool.deal ? tool.deal as unknown as Prisma.InputJsonValue : Prisma.DbNull;
}

function featureNamesFor(features: ToolsSnapshotFeature[], tools: ToolsSnapshotTool[]) {
  const names: Record<string, string> = { ...taaftFeatureNames };
  for (const feature of features) names[feature.slug] = feature.name || toolCategoryLabel(feature.slug);
  for (const tool of tools) {
    for (const slug of tool.features) {
      if (!names[slug]) names[slug] = toolCategoryLabel(slug);
    }
  }
  return names;
}

function createData(tool: ToolsSnapshotTool, featureNames: Record<string, string>, status: string): Prisma.ToolUncheckedCreateInput {
  const description = tool.description || tool.summary || tool.tagline || tool.name;
  const pricing = normalizeToolPricing(tool.pricingModel || tool.pricing, tool.openSource);
  const category = tool.category || "other";
  return {
    slug: tool.slug,
    name: tool.name,
    tagline: tool.tagline || tool.name,
    description,
    summary: tool.summary || "",
    website: tool.website || tool.sourceUrl,
    category,
    tags: [],
    sourceTags: jsonArray(tool.sourceTags) as Prisma.InputJsonValue,
    pricing,
    status,
    submitterId: null,
    source: "taaft",
    sourceId: tool.sourceId,
    sourceSlug: tool.slug,
    sourceUrl: tool.sourceUrl,
    sourceRefUrl: tool.sourceRefUrl,
    sourceWebsiteUrl: tool.websiteUrl,
    domain: tool.domain,
    company: tool.company,
    companySlug: tool.companySlug,
    companyCountry: tool.companyCountry,
    task: tool.task,
    taskSlug: tool.taskSlug || taskSlugFor(tool.task),
    taskPath: jsonArray(tool.taskPath) as Prisma.InputJsonValue,
    pricingModel: tool.pricingModel || "",
    pricingStartingPrice: tool.pricingStartingPrice,
    pricingBillingFrequency: tool.pricingBillingFrequency,
    pricingPriceStr: tool.pricingPriceStr,
    hasApi: tool.hasApi,
    openSource: tool.openSource,
    agentic: tool.agentic,
    mcp: tool.mcp,
    local: tool.local,
    noSignup: tool.noSignup,
    platforms: jsonObject(tool.platforms) as Prisma.InputJsonValue,
    rating: tool.rating,
    ratingCount: tool.ratingCount,
    ratingScore: ratingScore(tool.rating, tool.ratingCount),
    popularity: popularityScore({
      rating: tool.rating,
      ratingCount: tool.ratingCount,
      featured: tool.featured,
      sota: tool.sota,
      sourceRank: tool.sourceRank,
    }),
    featured: tool.featured,
    sota: tool.sota,
    releaseVersion: tool.releaseVersion,
    versionReleasedAt: dateOrNull(tool.versionReleasedAt),
    launchDate: dateOrNull(tool.launchDate),
    country: tool.country,
    availability: tool.availability,
    language: tool.language,
    deal: dealValue(tool),
    sourceUpdatedAt: dateOrNull(tool.sourceUpdatedAt),
    searchText: snapshotSearchText(tool, featureNames),
    sourceRank: tool.sourceRank,
  };
}

function updateData(
  tool: ToolsSnapshotTool,
  featureNames: Record<string, string>,
  existing: Prisma.ToolGetPayload<object>,
  options: { detail?: boolean } = {},
): Prisma.ToolUncheckedUpdateInput {
  const fromDetail = options.detail === true;
  const description = tool.description || tool.summary || tool.tagline || existing.description;
  const pricing = normalizeToolPricing(tool.pricingModel || tool.pricing, tool.openSource);
  const incomingTags = jsonArray(tool.sourceTags);
  const sourceTags = fromDetail ? incomingTags : incomingTags.length ? incomingTags : jsonArray(existing.sourceTags);
  const keepExistingDescription = existing.detailFetchedAt && !tool.sourceUpdatedAt && !fromDetail;
  const finalDescription = keepExistingDescription ? existing.description : description;
  const finalSummary = tool.summary || existing.summary;
  const finalTagline = tool.tagline || existing.tagline;
  const finalTask = tool.task || existing.task;
  const finalCompany = tool.company ?? existing.company;
  const hasIncomingPlatforms = Object.keys(tool.platforms ?? {}).length > 0;
  const detailField = <T>(incoming: T, previous: T) => (fromDetail ? incoming : incoming ?? previous);
  const flag = (incoming: boolean, previous: boolean) =>
    fromDetail ? incoming : existing.detailFetchedAt ? previous || incoming : incoming;
  const searchText = snapshotSearchText({
    name: tool.name,
    tagline: finalTagline,
    summary: finalSummary,
    description: finalDescription,
    task: finalTask,
    company: finalCompany,
    sourceTags,
    features: tool.features,
  } as ToolsSnapshotTool, featureNames);
  return {
    name: tool.name,
    tagline: finalTagline,
    description: finalDescription,
    summary: finalSummary,
    website: tool.website || tool.sourceUrl || existing.website,
    category: tool.category || existing.category,
    sourceTags: sourceTags as Prisma.InputJsonValue,
    pricing,
    source: "taaft",
    sourceSlug: tool.slug,
    sourceUrl: tool.sourceUrl,
    sourceRefUrl: tool.sourceRefUrl,
    sourceWebsiteUrl: tool.websiteUrl,
    domain: detailField(tool.domain, existing.domain),
    company: finalCompany,
    companySlug: detailField(tool.companySlug, existing.companySlug),
    companyCountry: detailField(tool.companyCountry, existing.companyCountry),
    task: finalTask,
    taskSlug: tool.taskSlug || taskSlugFor(finalTask),
    taskPath: jsonArray(tool.taskPath).length ? jsonArray(tool.taskPath) as Prisma.InputJsonValue : existing.taskPath as Prisma.InputJsonValue,
    pricingModel: tool.pricingModel || existing.pricingModel,
    pricingStartingPrice: detailField(tool.pricingStartingPrice, existing.pricingStartingPrice),
    pricingBillingFrequency: detailField(tool.pricingBillingFrequency, existing.pricingBillingFrequency),
    pricingPriceStr: detailField(tool.pricingPriceStr, existing.pricingPriceStr),
    hasApi: flag(tool.hasApi, existing.hasApi),
    openSource: fromDetail ? tool.openSource : existing.openSource || tool.openSource,
    agentic: flag(tool.agentic, existing.agentic),
    mcp: flag(tool.mcp, existing.mcp),
    local: flag(tool.local, existing.local),
    noSignup: flag(tool.noSignup, existing.noSignup),
    platforms: fromDetail
      ? jsonObject(tool.platforms) as Prisma.InputJsonValue
      : hasIncomingPlatforms
        ? jsonObject(tool.platforms) as Prisma.InputJsonValue
        : existing.platforms as Prisma.InputJsonValue,
    rating: tool.rating ?? existing.rating,
    ratingCount: tool.ratingCount || existing.ratingCount,
    ratingScore: ratingScore(tool.rating ?? existing.rating, tool.ratingCount || existing.ratingCount),
    popularity: popularityScore({
      rating: tool.rating ?? existing.rating,
      ratingCount: tool.ratingCount || existing.ratingCount,
      featured: tool.featured || existing.featured,
      sota: tool.sota || existing.sota,
      sourceRank: tool.sourceRank ?? existing.sourceRank,
      voteCount: existing.voteCount,
      saveCount: existing.saveCount,
    }),
    featured: fromDetail ? tool.featured : tool.featured || existing.featured,
    sota: fromDetail ? tool.sota : tool.sota || existing.sota,
    releaseVersion: detailField(tool.releaseVersion, existing.releaseVersion),
    versionReleasedAt: detailField(dateOrNull(tool.versionReleasedAt), existing.versionReleasedAt),
    launchDate: detailField(dateOrNull(tool.launchDate), existing.launchDate),
    country: detailField(tool.country, existing.country),
    availability: detailField(tool.availability, existing.availability),
    language: detailField(tool.language, existing.language),
    deal: fromDetail
      ? tool.deal ? dealValue(tool) : Prisma.DbNull
      : tool.deal ? dealValue(tool) : existing.deal ? existing.deal as Prisma.InputJsonValue : Prisma.DbNull,
    sourceUpdatedAt: dateOrNull(tool.sourceUpdatedAt) ?? existing.sourceUpdatedAt,
    searchText,
    sourceRank: tool.sourceRank ?? existing.sourceRank,
  };
}

function normalizeFeature(feature: ToolsSnapshotFeature) {
  return {
    slug: feature.slug,
    name: feature.name || toolCategoryLabel(feature.slug),
    sourceId: typeof feature.sourceId === "number" ? feature.sourceId : null,
    toolsCount: Math.max(0, Math.round(feature.toolsCount ?? 0)),
    modelsCount: Math.max(0, Math.round(feature.modelsCount ?? 0)),
    canonicalUrl: feature.canonicalUrl,
    url: feature.url,
  };
}

async function uniqueToolSlug(database: Database, input: ToolsSnapshotTool): Promise<string> {
  const base = slugifyTool(input.slug || input.name, 64);
  let slug = base;
  let suffix = 2;
  while (reservedToolSlugs.has(slug) || await database.tool.findUnique({ where: { slug }, select: { id: true } })) {
    const tail = `-${suffix}`;
    slug = `${base.slice(0, 64 - tail.length)}${tail}`;
    suffix += 1;
  }
  return slug;
}

// Stores the feature list returned by TAAFT while preserving local paging
// progress for features that already exist.
export async function syncFeatureCatalog(
  database: Database,
  features: TaaftFeature[],
  fetchedAt = new Date(),
): Promise<number> {
  const sorted = [...features]
    .filter((feature) => feature && typeof feature.slug === "string" && feature.slug.trim())
    .sort((a, b) => (b.tools_count ?? 0) - (a.tools_count ?? 0) || a.slug.localeCompare(b.slug));
  let index = 0;
  for (const feature of sorted) {
    const name = feature.name || toolCategoryLabel(feature.slug);
    const data = {
      name,
      source: "taaft",
      sourceId: typeof feature.id === "number" ? feature.id : null,
      toolsCount: Math.max(0, Math.round(feature.tools_count ?? 0)),
      modelsCount: Math.max(0, Math.round(feature.models_count ?? 0)),
      canonicalUrl: feature.canonical_url ?? null,
      url: feature.url ?? null,
      sortOrder: index,
    };
    await database.toolFeature.upsert({
      where: { slug: feature.slug },
      create: {
        slug: feature.slug,
        ...data,
        sourceOffset: 0,
        sourceComplete: data.toolsCount === 0,
        lastSyncedAt: fetchedAt,
      },
      update: data,
    });
    index += 1;
  }
  return sorted.length;
}

export interface ToolPageFeature {
  slug: string;
  name?: string | null;
  sourceId?: number | null;
  toolsCount?: number;
  modelsCount?: number;
  canonicalUrl?: string | null;
  url?: string | null;
}

// Imports one page of list_feature_tools results. Only the paged feature's
// cursor is advanced, so daily quota remaining is resumable across runs.
export async function importToolPage(
  database: Database,
  feature: ToolPageFeature,
  page: TaaftFeaturePage,
  options: { status?: string } = {},
): Promise<ToolPageImportReport> {
  const fetchedAt = new Date();
  const status = options.status ?? "approved";
  const tools = Array.isArray(page.tools) ? page.tools : [];
  const offset = Math.max(0, Math.round(page.offset ?? 0));
  const existingFeature = await database.toolFeature.findUnique({ where: { slug: feature.slug } });
  const knownNames = Object.fromEntries(
    (await database.toolFeature.findMany({ select: { slug: true, name: true } })).map((row) => [row.slug, row.name]),
  ) as Record<string, string>;
  const featureName = feature.name || existingFeature?.name || toolCategoryLabel(feature.slug);
  knownNames[feature.slug] = featureName;

  const featureForBuild: TaaftFeature = {
    id: feature.sourceId ?? existingFeature?.sourceId ?? 0,
    name: featureName,
    slug: feature.slug,
    tools_count: Math.max(0, Math.round(page.total ?? feature.toolsCount ?? existingFeature?.toolsCount ?? tools.length)),
    models_count: Math.max(0, Math.round(feature.modelsCount ?? existingFeature?.modelsCount ?? 0)),
    canonical_url: feature.canonicalUrl ?? existingFeature?.canonicalUrl ?? undefined,
    url: feature.url ?? existingFeature?.url ?? undefined,
  };
  const snapshot = buildToolsSnapshot(
    [featureForBuild],
    [{ feature: featureForBuild, pages: [{ offset, tools }] }],
    fetchedAt.toISOString(),
  );

  const incoming: ToolsSnapshotTool[] = snapshot.tools;
  const sourceIds = incoming.map((tool) => tool.sourceId);
  const existingTools = sourceIds.length
    ? await database.tool.findMany({ where: { source: "taaft", sourceId: { in: sourceIds } } })
    : [];
  const bySourceId = new Map(existingTools.map((tool) => [tool.sourceId ?? "", tool]));

  const linkSlugs = new Set<string>([feature.slug]);
  for (const tool of incoming) for (const slug of tool.features) linkSlugs.add(slug);
  const featureRows = await database.toolFeature.findMany({ where: { slug: { in: [...linkSlugs] } }, select: { id: true, slug: true, name: true } });
  const featureIdBySlug = new Map(featureRows.map((row) => [row.slug, row.id]));
  for (const slug of linkSlugs) {
    if (featureIdBySlug.has(slug)) continue;
    knownNames[slug] ??= toolCategoryLabel(slug);
    const createdFeature = await database.toolFeature.create({
      data: {
        slug,
        name: knownNames[slug] ?? toolCategoryLabel(slug),
        source: "taaft",
        sortOrder: 10000,
        sourceOffset: 0,
        sourceComplete: false,
        lastSyncedAt: fetchedAt,
      },
      select: { id: true, slug: true },
    });
    featureIdBySlug.set(slug, createdFeature.id);
  }

  const received = tools.length;
  const end = offset + received;
  const total = featureForBuild.tools_count;
  const nextFromPage = typeof page.next_offset === "number" ? Math.max(0, Math.round(page.next_offset)) : null;
  const hasMore = typeof page.has_more === "boolean"
    ? page.has_more
    : nextFromPage !== null
      ? nextFromPage > offset
      : total > 0
        ? end < total
        : received > 0;
  const sourceComplete = hasMore === false || received === 0;
  const sourceOffset = sourceComplete ? end : (nextFromPage ?? end);

  const featureData: Prisma.ToolFeatureUncheckedUpdateInput = {
    name: featureName,
    ...(feature.sourceId !== undefined && feature.sourceId !== null ? { sourceId: feature.sourceId } : {}),
    toolsCount: total,
    modelsCount: featureForBuild.models_count,
    ...(feature.canonicalUrl !== undefined ? { canonicalUrl: feature.canonicalUrl } : {}),
    ...(feature.url !== undefined ? { url: feature.url } : {}),
    sourceOffset,
    sourceComplete,
    lastSyncedAt: fetchedAt,
  };
  if (existingFeature) {
    await database.toolFeature.update({ where: { slug: feature.slug }, data: featureData });
  } else {
    await database.toolFeature.create({
      data: {
        slug: feature.slug,
        name: featureName,
        source: "taaft",
        sourceId: feature.sourceId ?? null,
        toolsCount: total,
        modelsCount: featureForBuild.models_count,
        canonicalUrl: feature.canonicalUrl ?? null,
        url: feature.url ?? null,
        sortOrder: 10000,
        sourceOffset,
        sourceComplete,
        lastSyncedAt: fetchedAt,
      },
    });
  }

  const featureNames: Record<string, string> = { ...taaftFeatureNames, ...knownNames };
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const pendingLinks: Array<{ toolId: string; featureId: number }> = [];
  for (const input of incoming) {
    if (!input || typeof input.sourceId !== "string" || !input.sourceId || !input.name) {
      skipped += 1;
      continue;
    }
    let toolId: string;
    const existing = bySourceId.get(input.sourceId);
    if (existing) {
      await database.tool.update({ where: { id: existing.id }, data: updateData(input, featureNames, existing) });
      toolId = existing.id;
      updated += 1;
    } else {
      const slug = await uniqueToolSlug(database, input);
      const createdTool = await database.tool.create({ data: createData({ ...input, slug }, featureNames, status) });
      bySourceId.set(input.sourceId, createdTool);
      toolId = createdTool.id;
      created += 1;
    }
    for (const slug of new Set(input.features)) {
      const featureId = featureIdBySlug.get(slug);
      if (featureId !== undefined) pendingLinks.push({ toolId, featureId });
    }
  }

  const linkToolIds = [...new Set(pendingLinks.map((link) => link.toolId))];
  const existingLinks = new Set<string>();
  for (let index = 0; index < linkToolIds.length; index += 400) {
    const chunk = linkToolIds.slice(index, index + 400);
    const rows = await database.toolFeatureLink.findMany({
      where: { toolId: { in: chunk } },
      select: { toolId: true, featureId: true },
    });
    for (const row of rows) existingLinks.add(`${row.toolId}:${row.featureId}`);
  }
  const missingLinks = pendingLinks.filter((link) => !existingLinks.has(`${link.toolId}:${link.featureId}`));
  if (missingLinks.length) await database.toolFeatureLink.createMany({ data: missingLinks });

  return {
    feature: feature.slug,
    seen: incoming.length,
    skipped,
    created,
    updated,
    links: missingLinks.length,
    sourceOffset,
    sourceComplete,
  };
}

// Imports rich get_tool detail, preserving feature links, category and
// community-maintained fields from the existing directory entry.
export async function importToolDetail(
  database: Database,
  detail: TaaftToolDetail,
  options: { status?: string; fetchedAt?: Date } = {},
): Promise<ToolDetailImportReport> {
  const sourceId = String(detail?.ai_id ?? "");
  if (!detail || !sourceId || typeof detail.name !== "string" || !detail.name.trim()) {
    return { sourceId, found: false, created: false, updated: false, toolId: null };
  }
  const fetchedAt = options.fetchedAt ?? new Date();
  const status = options.status ?? "approved";
  const existing = await database.tool.findUnique({
    where: { source_sourceId: { source: "taaft", sourceId } },
    include: { features: { include: { feature: { select: { slug: true, name: true } } } } },
  });
  const featureSlugs = existing?.features.map((link) => link.feature.slug) ?? [];
  const featureNames: Record<string, string> = { ...taaftFeatureNames };
  for (const link of existing?.features ?? []) featureNames[link.feature.slug] = link.feature.name;

  const normalized = normalizeTaaftTool(detail, featureSlugs, existing?.sourceRank ?? 1);
  if (!normalized) return { sourceId, found: Boolean(existing), created: false, updated: false, toolId: existing?.id ?? null };
  const category = existing?.category ?? resolvePrimaryCategory(normalized.task, featureSlugs) ?? normalized.category ?? "other";
  const input: ToolsSnapshotTool = { ...normalized, category, features: featureSlugs };
  const detailJson = detail as unknown as Prisma.InputJsonValue;

  if (existing) {
    const data: Prisma.ToolUncheckedUpdateInput = {
      ...updateData(input, featureNames, existing, { detail: true }),
      detailFetchedAt: fetchedAt,
      sourcePayload: detailJson,
    };
    await database.tool.update({ where: { id: existing.id }, data });
    return { sourceId, found: true, created: false, updated: true, toolId: existing.id };
  }

  const slug = await uniqueToolSlug(database, input);
  const created = await database.tool.create({
    data: {
      ...createData({ ...input, slug }, featureNames, status),
      detailFetchedAt: fetchedAt,
      sourcePayload: detailJson,
    },
    select: { id: true },
  });
  return { sourceId, found: false, created: true, updated: false, toolId: created.id };
}

// Imports a normalized public snapshot into the directory. Existing community
// edits, moderation status and member metadata are preserved on updates.
export async function importToolsSnapshot(
  database: Database,
  snapshot: ToolsSnapshot,
  options: ToolsImportOptions = {},
): Promise<ToolsImportReport> {
  if (!snapshot || !Array.isArray(snapshot.features) || !Array.isArray(snapshot.tools)) {
    throw new Error("Snapshot is missing features or tools.");
  }
  const status = options.status ?? "approved";
  const featureNames = featureNamesFor(snapshot.features, snapshot.tools);

  const explicitSlugs = new Set(snapshot.features.map((feature) => feature.slug));
  const featureSlugs = new Set(explicitSlugs);
  for (const tool of snapshot.tools) for (const slug of tool.features) featureSlugs.add(slug);
  const allFeatures: ToolsSnapshotFeature[] = [
    ...snapshot.features,
    ...[...featureSlugs]
      .filter((slug) => !explicitSlugs.has(slug))
      .map((slug): ToolsSnapshotFeature => ({
        slug,
        sourceId: null,
        name: featureNames[slug] ?? toolCategoryLabel(slug),
        toolsCount: 0,
        modelsCount: 0,
        canonicalUrl: null,
        url: null,
      })),
  ];
  const sortedFeatures = [...allFeatures].sort((a, b) => (b.toolsCount ?? 0) - (a.toolsCount ?? 0) || a.slug.localeCompare(b.slug));
  const sortOrder = new Map(sortedFeatures.map((feature, index) => [feature.slug, index]));
  const fetchedAt = dateOrNull(snapshot.fetchedAt) ?? new Date();

  for (const feature of snapshot.features) {
    const data = normalizeFeature(feature);
    await database.toolFeature.upsert({
      where: { slug: feature.slug },
      create: {
        ...data,
        source: "taaft",
        sortOrder: sortOrder.get(feature.slug) ?? 0,
        sourceOffset: Math.max(0, feature.sourceOffset ?? 0),
        sourceComplete: feature.sourceComplete ?? data.toolsCount === 0,
        lastSyncedAt: fetchedAt,
      },
      update: {
        ...data,
        sortOrder: sortOrder.get(feature.slug) ?? 0,
        ...(feature.sourceOffset === undefined ? {} : { sourceOffset: Math.max(0, feature.sourceOffset) }),
        ...(feature.sourceComplete === undefined ? {} : { sourceComplete: feature.sourceComplete }),
        lastSyncedAt: fetchedAt,
      },
    });
  }
  for (const feature of allFeatures.filter((item) => !explicitSlugs.has(item.slug))) {
    const existing = await database.toolFeature.findUnique({ where: { slug: feature.slug }, select: { id: true } });
    if (existing) continue;
    const data = normalizeFeature(feature);
    await database.toolFeature.create({
      data: {
        ...data,
        source: "taaft",
        sortOrder: sortOrder.get(feature.slug) ?? sortedFeatures.length,
        sourceOffset: 0,
        sourceComplete: false,
        lastSyncedAt: fetchedAt,
      },
    });
  }

  const featureRows = await database.toolFeature.findMany({ where: { slug: { in: [...featureSlugs] } }, select: { id: true, slug: true } });
  const featureIdBySlug = new Map(featureRows.map((row) => [row.slug, row.id]));

  const existingTools = await database.tool.findMany({ where: { source: "taaft", sourceId: { not: null } } });
  const bySourceId = new Map<string, Prisma.ToolGetPayload<object>>();
  for (const row of existingTools) if (row.sourceId) bySourceId.set(row.sourceId, row);

  let created = 0;
  let updated = 0;
  const toolIds: string[] = [];
  const pendingLinks: Array<{ toolId: string; featureId: number }> = [];

  for (const input of snapshot.tools) {
    if (!input || typeof input.sourceId !== "string" || !input.sourceId || !input.name) continue;
    const existing = bySourceId.get(input.sourceId);
    let toolId: string;
    if (existing) {
      await database.tool.update({ where: { id: existing.id }, data: updateData(input, featureNames, existing) });
      toolId = existing.id;
      updated += 1;
    } else {
      const slug = await uniqueToolSlug(database, input);
      const createdTool = await database.tool.create({ data: createData({ ...input, slug }, featureNames, status) });
      bySourceId.set(input.sourceId, createdTool);
      toolId = createdTool.id;
      created += 1;
    }
    toolIds.push(toolId);
    for (const featureSlug of new Set(input.features)) {
      const featureId = featureIdBySlug.get(featureSlug);
      if (featureId !== undefined) pendingLinks.push({ toolId, featureId });
    }
  }

  const linkToolIds = [...new Set(toolIds)];
  const existingLinks = new Set<string>();
  for (let index = 0; index < linkToolIds.length; index += 400) {
    const chunk = linkToolIds.slice(index, index + 400);
    const rows = await database.toolFeatureLink.findMany({
      where: { toolId: { in: chunk } },
      select: { toolId: true, featureId: true },
    });
    for (const row of rows) existingLinks.add(`${row.toolId}:${row.featureId}`);
  }
  const missingLinks = pendingLinks.filter((link) => !existingLinks.has(`${link.toolId}:${link.featureId}`));
  for (let index = 0; index < missingLinks.length; index += 500) {
    await database.toolFeatureLink.createMany({ data: missingLinks.slice(index, index + 500) });
  }

  return {
    features: explicitSlugs.size,
    tools: toolIds.length,
    created,
    updated,
    links: missingLinks.length,
  };
}

export async function exportToolsSnapshot(database: Database): Promise<ToolsSnapshot> {
  const [features, tools] = await Promise.all([
    database.toolFeature.findMany({
      where: { source: "taaft" },
      orderBy: [{ sortOrder: "asc" }, { slug: "asc" }],
      select: {
        id: true,
        slug: true,
        name: true,
        sourceId: true,
        toolsCount: true,
        modelsCount: true,
        canonicalUrl: true,
        url: true,
        sourceOffset: true,
        sourceComplete: true,
      },
    }),
    database.tool.findMany({
      where: { source: "taaft", sourceId: { not: null } },
      include: { features: { include: { feature: { select: { slug: true } } } } },
      orderBy: [{ sourceRank: "asc" }, { name: "asc" }],
    }),
  ]);
  const featureNames: Record<string, string> = { ...taaftFeatureNames };
  for (const feature of features) featureNames[feature.slug] = feature.name;
  return {
    version: 1,
    source: "taaft",
    fetchedAt: new Date().toISOString(),
    attribution: {
      name: "There's An AI For That",
      url: "https://theresanaiforthat.com/",
      mcpUrl: "https://theresanaiforthat.com/mcp/",
    },
    features: features.map((feature) => ({
      slug: feature.slug,
      sourceId: feature.sourceId,
      name: feature.name,
      toolsCount: feature.toolsCount,
      modelsCount: feature.modelsCount,
      canonicalUrl: feature.canonicalUrl,
      url: feature.url,
      sourceOffset: feature.sourceOffset,
      sourceComplete: feature.sourceComplete,
    })),
    tools: tools.map((tool): ToolsSnapshotTool => ({
      source: "taaft",
      sourceId: tool.sourceId ?? "",
      slug: tool.sourceSlug ?? tool.slug,
      name: tool.name,
      tagline: tool.tagline,
      summary: tool.summary,
      description: tool.description,
      website: tool.website,
      sourceUrl: tool.sourceUrl ?? `https://theresanaiforthat.com/ai/${tool.sourceSlug ?? tool.slug}/`,
      sourceRefUrl: tool.sourceRefUrl ?? tool.sourceUrl ?? `https://theresanaiforthat.com/ai/${tool.sourceSlug ?? tool.slug}/`,
      websiteUrl: tool.sourceWebsiteUrl,
      domain: tool.domain,
      company: tool.company,
      companySlug: tool.companySlug,
      companyCountry: tool.companyCountry,
      task: tool.task,
      taskSlug: tool.taskSlug,
      pricingModel: tool.pricingModel,
      pricing: tool.pricing,
      category: tool.category,
      rating: tool.rating,
      ratingCount: tool.ratingCount,
      deal: (tool.deal && typeof tool.deal === "object" && !Array.isArray(tool.deal) ? tool.deal : null) as ToolsSnapshotTool["deal"],
      sourceRank: tool.sourceRank ?? 0,
      features: tool.features.map((link) => link.feature.slug),
      sourceTags: jsonArray(tool.sourceTags).filter((item): item is string => typeof item === "string"),
      hasApi: tool.hasApi,
      openSource: tool.openSource,
      agentic: tool.agentic,
      mcp: tool.mcp,
      local: tool.local,
      noSignup: tool.noSignup,
      featured: tool.featured,
      sota: tool.sota,
      pricingStartingPrice: tool.pricingStartingPrice,
      pricingBillingFrequency: tool.pricingBillingFrequency,
      pricingPriceStr: tool.pricingPriceStr,
      releaseVersion: tool.releaseVersion,
      versionReleasedAt: tool.versionReleasedAt?.toISOString() ?? null,
      launchDate: tool.launchDate?.toISOString() ?? null,
      country: tool.country,
      availability: tool.availability,
      language: tool.language,
      sourceUpdatedAt: tool.sourceUpdatedAt?.toISOString() ?? null,
      platforms: jsonObject(tool.platforms) as Record<string, string>,
      taskPath: jsonArray(tool.taskPath).filter((item): item is string => typeof item === "string"),
    })),
  };
}

export function parseToolsSnapshot(value: unknown): ToolsSnapshot {
  if (!value || typeof value !== "object") throw new Error("Snapshot must be a JSON object.");
  const snapshot = value as Partial<ToolsSnapshot>;
  if (snapshot.source !== "taaft") throw new Error("Snapshot source must be taaft.");
  if (!Array.isArray(snapshot.features) || !Array.isArray(snapshot.tools)) {
    throw new Error("Snapshot must contain features and tools arrays.");
  }
  for (const feature of snapshot.features) {
    if (!feature || typeof feature.slug !== "string" || !feature.slug.trim()) throw new Error("Snapshot feature is missing a slug.");
  }
  for (const tool of snapshot.tools) {
    if (!tool || typeof tool.sourceId !== "string" || !tool.sourceId || typeof tool.name !== "string" || typeof tool.slug !== "string") {
      throw new Error("Snapshot tool is missing sourceId, name or slug.");
    }
    if (!Array.isArray(tool.features)) tool.features = [];
  }
  return snapshot as ToolsSnapshot;
}

export function snapshotFeaturesFromPage(
  feature: { slug: string; sourceId?: number | null; name: string; toolsCount?: number; modelsCount?: number; canonicalUrl?: string | null; url?: string | null; sourceOffset?: number; sourceComplete?: boolean },
): ToolsSnapshotFeature {
  return {
    slug: feature.slug,
    sourceId: feature.sourceId ?? null,
    name: feature.name,
    toolsCount: feature.toolsCount ?? 0,
    modelsCount: feature.modelsCount ?? 0,
    canonicalUrl: feature.canonicalUrl ?? null,
    url: feature.url ?? null,
    sourceOffset: feature.sourceOffset,
    sourceComplete: feature.sourceComplete,
  };
}
