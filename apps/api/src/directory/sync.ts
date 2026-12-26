import type { Database } from "../database";
import { Prisma } from "../generated/prisma/client";
import { popularityScore, reservedToolSlugs, slugifyTool, toolCategoryLabel, toolSearchText } from "../tools-directory";
import {
  contentHash, directorySources, entrySearchText, findSource,
  type CatalogEntry, type CatalogTool, type DirectorySource, type EntryKind, type Fetcher,
} from "./sources";

/** Raise this when parsing changes, so an unchanged upstream archive is read again. */
const parserVersion = 3;
const activeWindowMs = 15 * 60_000;

export interface DirectorySyncResult {
  source: string;
  status: "completed" | "unchanged" | "skipped" | "failed";
  created: number;
  updated: number;
  unchanged: number;
  removed: number;
  message: string;
  warnings: string[];
}

interface Counts { created: number; updated: number; unchanged: number; removed: number }

const json = (value: unknown) => value as Prisma.InputJsonValue;
const nameKey = (value: string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

/** A sudden collapse upstream is treated as a bad download, not as mass removal. */
function safeToPrune(existing: number, missing: number) {
  return missing > 0 && (existing < 20 || missing <= existing * 0.4);
}

async function writeEntries(database: Database, source: DirectorySource, incoming: CatalogEntry[], complete: EntryKind[]): Promise<Counts> {
  const counts: Counts = { created: 0, updated: 0, unchanged: 0, removed: 0 };
  const byKind = new Map<EntryKind, CatalogEntry[]>(complete.map((kind) => [kind, []]));
  for (const entry of incoming) byKind.set(entry.kind, [...(byKind.get(entry.kind) ?? []), entry]);

  for (const [kind, entries] of byKind) {
    const rows = await database.aiEntry.findMany({ where: { kind, source: source.id }, select: { id: true, slug: true, contentHash: true } });
    const known = new Map(rows.map((row) => [row.slug, row]));
    const create: Prisma.AiEntryCreateManyInput[] = [];
    const update: Array<Prisma.PrismaPromise<unknown>> = [];
    const seen = new Set<string>();
    for (const entry of entries) {
      if (seen.has(entry.slug)) continue;
      seen.add(entry.slug);
      const searchText = entrySearchText(entry);
      const hash = contentHash(kind === "model" || kind === "open-model" ? { ...entry, searchText } : entry);
      const row = known.get(entry.slug);
      if (row?.contentHash === hash) {
        counts.unchanged += 1;
        continue;
      }
      const data = {
        name: entry.name, tagline: entry.tagline ?? "", description: entry.description ?? "", url: entry.url ?? "",
        category: entry.category ?? "", company: entry.company ?? "", rank: entry.rank ?? 0, data: json(entry.data ?? {}),
        searchText, contentHash: hash, publishedAt: entry.publishedAt ?? null, sourceUrl: entry.sourceUrl ?? null,
      };
      if (row) update.push(database.aiEntry.update({ where: { id: row.id }, data }));
      else create.push({ kind, slug: entry.slug, source: source.id, ...data });
    }
    for (const part of chunks(create, 100)) await database.aiEntry.createMany({ data: part });
    await runEach(update);
    counts.created += create.length;
    counts.updated += update.length;

    const missing = rows.filter((row) => !seen.has(row.slug));
    if (complete.includes(kind) && safeToPrune(rows.length, missing.length)) {
      for (const part of chunks(missing, 200)) await database.aiEntry.deleteMany({ where: { id: { in: part.map((row) => row.id) } } });
      counts.removed += missing.length;
    }
  }
  if (source.retentionDays) {
    const { count } = await database.aiEntry.deleteMany({
      where: { source: source.id, publishedAt: { lt: new Date(Date.now() - source.retentionDays * 86_400_000) } },
    });
    counts.removed += count;
  }
  return counts;
}

/**
 * Records are independent and carry their own hash, so an interrupted sync resumes where it stopped.
 * One transaction around many of them would hit Prisma's five-second limit on a slow disk.
 */
async function runEach(updates: Array<Prisma.PrismaPromise<unknown>>) {
  for (const update of updates) await update;
}

function toolData(tool: CatalogTool, hash: string, votes: { voteCount: number; saveCount: number }) {
  const label = toolCategoryLabel(tool.category);
  return {
    name: tool.name,
    tagline: tool.tagline,
    summary: tool.summary,
    description: tool.description,
    website: tool.website,
    sourceWebsiteUrl: tool.website,
    domain: tool.domain,
    category: tool.category,
    task: "",
    taskSlug: "",
    pricing: tool.pricing,
    pricingModel: tool.pricing,
    openSource: tool.openSource,
    company: tool.company,
    companySlug: tool.companySlug,
    source: "bestofai",
    sourceId: tool.sourceId,
    sourceSlug: tool.sourceId,
    sourceUrl: tool.sourceUrl,
    sourceRefUrl: null,
    sourceRank: tool.leaderboardRank,
    sourceUpdatedAt: tool.addedAt,
    availability: tool.discontinued ? "discontinued" : null,
    popularity: tool.discontinued ? 0 : popularityScore({ weight: tool.weight, leaderboardRank: tool.leaderboardRank, ...votes }),
    sourceTags: json([]),
    sourcePayload: json({ hash, alternatives: tool.alternatives, badge: tool.badge, discontinued: tool.discontinued }),
    searchText: toolSearchText([tool.name, tool.tagline, tool.summary, tool.category, label, tool.company, tool.pricing]),
  };
}

async function writeTools(database: Database, incoming: CatalogTool[]): Promise<Counts> {
  const counts: Counts = { created: 0, updated: 0, unchanged: 0, removed: 0 };
  const rows = await database.tool.findMany({
    select: { id: true, slug: true, name: true, source: true, sourceId: true, status: true, voteCount: true, saveCount: true, sourcePayload: true },
  });
  const slugs = new Set([...rows.map((row) => row.slug), ...reservedToolSlugs]);
  const bySourceId = new Map(rows.filter((row) => row.source === "bestofai").map((row) => [row.sourceId, row]));
  const others = new Map(rows.filter((row) => row.source !== "bestofai").map((row) => [nameKey(row.name), row]));
  const payloadOf = (row: { sourcePayload: unknown }) => (row.sourcePayload ?? {}) as { hash?: string; removedUpstream?: boolean };
  const create: Prisma.ToolCreateManyInput[] = [];
  const update: Array<Prisma.PrismaPromise<unknown>> = [];
  const seen = new Set<string>();

  for (const tool of incoming) {
    if (seen.has(tool.sourceId)) continue;
    seen.add(tool.sourceId);
    const hash = contentHash([parserVersion, tool]);
    let row = bySourceId.get(tool.sourceId);
    if (!row) {
      const twin = others.get(nameKey(tool.name));
      // A member's own submission stays theirs; the catalog does not overwrite or duplicate it.
      if (twin?.source === "community") {
        counts.unchanged += 1;
        continue;
      }
      // The same tool imported earlier from another directory is taken over in place, keeping its votes, saves and URL.
      if (twin) {
        others.delete(nameKey(tool.name));
        row = twin;
      }
    }
    if (row) {
      const payload = payloadOf(row);
      if (row.source === "bestofai" && payload.hash === hash && !payload.removedUpstream) {
        counts.unchanged += 1;
        continue;
      }
      const takeover = row.source !== "bestofai";
      update.push(database.tool.update({
        where: { id: row.id },
        data: {
          ...toolData(tool, hash, row),
          ...(payload.removedUpstream ? { status: "approved" } : {}),
          ...(takeover ? {
            // Claims that came from the previous source are not carried over.
            rating: null, ratingCount: 0, ratingScore: 0, deal: Prisma.DbNull, pricingStartingPrice: null, pricingPriceStr: null,
            pricingBillingFrequency: null, hasApi: false, agentic: false, mcp: false, local: false, noSignup: false, featured: false,
            sota: false, platforms: json({}), taskPath: json([]), detailFetchedAt: null, releaseVersion: null, versionReleasedAt: null,
            launchDate: null, country: null, companyCountry: null, language: null, features: { deleteMany: {} },
          } : {}),
        },
      }));
    } else {
      const base = slugifyTool(tool.sourceId, 64).replace(/[^a-z0-9-]+/g, "") || "tool";
      let slug = base;
      for (let suffix = 2; slugs.has(slug); suffix += 1) slug = `${base}-${suffix}`;
      slugs.add(slug);
      create.push({ slug, status: "approved", submitterId: null, createdAt: tool.addedAt ?? new Date(), ...toolData(tool, hash, { voteCount: 0, saveCount: 0 }) });
    }
  }
  for (const part of chunks(create, 50)) await database.tool.createMany({ data: part });
  await runEach(update);
  counts.created = create.length;
  counts.updated = update.length;

  // Tools dropped upstream are hidden rather than deleted, so votes and saves survive if they return.
  const current = rows.filter((row) => row.source === "bestofai" && row.status === "approved");
  const missing = current.filter((row) => !seen.has(row.sourceId ?? ""));
  if (safeToPrune(current.length, missing.length)) {
    for (const row of missing) {
      await database.tool.update({ where: { id: row.id }, data: { status: "rejected", sourcePayload: json({ ...payloadOf(row), removedUpstream: true }) } });
    }
    counts.removed = missing.length;
  }
  return counts;
}

const running = new Set<string>();

export async function syncDirectorySource(
  database: Database,
  sourceId: string,
  options: { trigger?: string; force?: boolean; fetcher?: Fetcher } = {},
): Promise<DirectorySyncResult> {
  const source = findSource(sourceId);
  if (!source) throw new Error(`Unknown directory source: ${sourceId}`);
  const empty = { source: source.id, created: 0, updated: 0, unchanged: 0, removed: 0, warnings: [] as string[] };
  const active = running.has(source.id) || await database.toolSyncRun.findFirst({
    where: { source: source.id, status: "running", startedAt: { gte: new Date(Date.now() - activeWindowMs) } },
    select: { id: true },
  });
  if (active) return { ...empty, status: "skipped", message: `${source.name} is already syncing.` };

  running.add(source.id);
  let runId: string | null = null;
  try {
    const last = await database.toolSyncRun.findFirst({
      where: { source: source.id, status: { in: ["completed", "unchanged"] } },
      orderBy: { startedAt: "desc" },
      select: { cursor: true },
    });
    const cursor = (last?.cursor ?? {}) as { etag?: string; parser?: number; benchmarkRows?: number };
    const etag = !options.force && cursor.parser === parserVersion ? cursor.etag : undefined;
    runId = (await database.toolSyncRun.create({ data: { source: source.id, status: "running", trigger: options.trigger ?? "cli" } })).id;

    const result = await source.fetch(options.fetcher ?? fetch, etag);
    const scores = result.entries.find(entry => entry.kind === "benchmark")?.data?.items;
    const benchmarkRows = Array.isArray(scores) ? scores.length : undefined;
    if (benchmarkRows !== undefined && cursor.benchmarkRows && benchmarkRows < cursor.benchmarkRows * 0.6) {
      throw new Error("Benchmark lost over 40% of its results. Keeping the previous snapshot.");
    }
    const nextCursor = json({ etag: result.etag ?? null, parser: parserVersion, warnings: result.warnings.slice(0, 20), benchmarkRows });
    if (result.notModified) {
      const message = `${source.name}: nothing changed since the last sync.`;
      await database.toolSyncRun.update({ where: { id: runId }, data: { status: "unchanged", finishedAt: new Date(), requests: 1, cursor: nextCursor, message } });
      return { ...empty, status: "unchanged", message };
    }
    const entries = await writeEntries(database, source, result.entries, result.completeKinds ?? []);
    const tools = result.tools ? await writeTools(database, result.tools) : { created: 0, updated: 0, unchanged: 0, removed: 0 };
    const counts: Counts = {
      created: entries.created + tools.created,
      updated: entries.updated + tools.updated,
      unchanged: entries.unchanged + tools.unchanged,
      removed: entries.removed + tools.removed,
    };
    const message = `${source.name}: ${counts.created} added, ${counts.updated} updated, ${counts.unchanged} unchanged, ${counts.removed} removed.`;
    await database.toolSyncRun.update({
      where: { id: runId },
      data: {
        status: "completed", finishedAt: new Date(), requests: 1, toolsSeen: counts.created + counts.updated + counts.unchanged,
        toolsCreated: counts.created, toolsUpdated: counts.updated, toolsUnchanged: counts.unchanged,
        errors: result.warnings.length, cursor: nextCursor, message,
      },
    });
    // Hourly runs would otherwise grow this log forever.
    await database.toolSyncRun.deleteMany({ where: { source: source.id, startedAt: { lt: new Date(Date.now() - 30 * 86_400_000) } } });
    return { source: source.id, status: "completed", ...counts, message, warnings: result.warnings };
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : "";
    const message = `${error instanceof Error ? error.message : String(error)}${cause}`;
    if (runId) {
      await database.toolSyncRun.update({
        where: { id: runId },
        data: { status: "failed", finishedAt: new Date(), errors: 1, error: message, message: `${source.name} failed: ${message}` },
      }).catch(() => undefined);
    }
    return { ...empty, status: "failed", message };
  } finally {
    running.delete(source.id);
  }
}

/** Sources whose last attempt is older than their interval. Failed sources retry after at most 30 minutes. */
export async function dueSources(database: Database, now = Date.now()) {
  const due: string[] = [];
  for (const source of directorySources) {
    const last = await database.toolSyncRun.findFirst({ where: { source: source.id }, orderBy: { startedAt: "desc" }, select: { startedAt: true, status: true } });
    const wait = last?.status === "failed" ? Math.min(30, source.intervalMinutes) : source.intervalMinutes;
    if (!last || now - last.startedAt.getTime() >= wait * 60_000) due.push(source.id);
  }
  return due;
}

export async function directorySourceStatus(database: Database) {
  return Promise.all(directorySources.map(async (source) => {
    const [last, success, entries, tools] = await Promise.all([
      database.toolSyncRun.findFirst({ where: { source: source.id }, orderBy: { startedAt: "desc" } }),
      database.toolSyncRun.findFirst({
        where: { source: source.id, status: { in: ["completed", "unchanged"] } },
        orderBy: { startedAt: "desc" }, select: { finishedAt: true },
      }),
      database.aiEntry.count({ where: { source: source.id } }),
      source.id === "bestofai" ? database.tool.count({ where: { source: source.id, status: "approved" } }) : 0,
    ]);
    return {
      id: source.id, name: source.name, homepage: source.homepage, license: source.license, provides: source.provides,
      intervalMinutes: source.intervalMinutes, records: entries + tools, lastSuccessAt: success?.finishedAt ?? null,
      latest: last ? {
        status: last.status, startedAt: last.startedAt, finishedAt: last.finishedAt, created: last.toolsCreated, updated: last.toolsUpdated,
        message: last.message, error: last.error, warnings: ((last.cursor ?? {}) as { warnings?: string[] }).warnings ?? [],
      } : null,
    };
  }));
}
