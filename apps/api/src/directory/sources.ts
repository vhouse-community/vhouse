import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import type { ReadableStream } from "node:stream/web";
import { normalizeSearchText, slugifyTool } from "../tools-directory";
import { directoryCategory } from "./categories";
import { parseFrontMatter, parseMapList, type FrontMatter, type FrontMatterValue } from "./front-matter";
import { parseCCBench, parseTerminalBench } from "./benchmarks";
import { readTarball } from "./tarball";

export type Fetcher = (url: string, init?: RequestInit) => Promise<Response>;

export interface CatalogTool {
  sourceId: string;
  name: string;
  tagline: string;
  summary: string;
  description: string;
  website: string;
  domain: string | null;
  category: string;
  pricing: "free" | "freemium" | "paid" | "open_source";
  openSource: boolean;
  company: string | null;
  companySlug: string | null;
  /** Upstream editorial weight from 1 to 10. */
  weight: number;
  leaderboardRank: number | null;
  badge: string | null;
  alternatives: string[];
  addedAt: Date | null;
  discontinued: { reason: string; date: string | null } | null;
  sourceUrl: string;
}

export const entryKinds = ["model", "api-model", "open-model", "company", "hardware", "skill", "news", "leaderboard", "benchmark"] as const;
export type EntryKind = (typeof entryKinds)[number];

export interface CatalogEntry {
  kind: EntryKind;
  slug: string;
  name: string;
  tagline?: string;
  description?: string;
  url?: string;
  category?: string;
  company?: string;
  rank?: number;
  data?: Record<string, unknown>;
  publishedAt?: Date | null;
  sourceUrl?: string | null;
}

export interface SourceResult {
  notModified?: boolean;
  etag?: string | null;
  tools?: CatalogTool[];
  /** Kinds listed here are complete, so rows missing from `entries` can be removed. */
  completeKinds?: EntryKind[];
  entries: CatalogEntry[];
  warnings: string[];
}

export interface DirectorySource {
  id: string;
  name: string;
  homepage: string;
  license: string;
  provides: string;
  intervalMinutes: number;
  /** News accumulates; everything older than this is pruned. */
  retentionDays?: number;
  fetch(fetcher: Fetcher, previousEtag?: string | null): Promise<SourceResult>;
}

const userAgent = "vhouse-ai-directory/1.0 (+https://vhouse.org/tools)";

export function contentHash(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 24);
}

async function request(fetcher: Fetcher, url: string, headers: Record<string, string> = {}, timeoutMs = 30_000) {
  const response = await fetcher(url, {
    headers: { "User-Agent": userAgent, ...headers },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok && response.status !== 304) {
    await response.body?.cancel().catch(() => undefined);
    throw new Error(`${new URL(url).hostname} answered HTTP ${response.status}.`);
  }
  return response;
}

const str = (value: FrontMatterValue | undefined) =>
  typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
const num = (value: FrontMatterValue | undefined) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const list = (value: FrontMatterValue | undefined) =>
  Array.isArray(value) ? value.map((item) => String(item ?? "").trim()).filter(Boolean) : [];

export function webUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password ? url.toString() : null;
  } catch {
    return null;
  }
}

function dateValue(value: string): Date | null {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

function clip(value: string, length: number) {
  return value.length <= length ? value : `${value.slice(0, length - 1).trimEnd()}…`;
}

// ---------------------------------------------------------------------------
// best-of-ai: open catalog, content dedicated to the public domain (CC0 1.0)
// ---------------------------------------------------------------------------

const catalogSite = "https://bestofai.io";
const catalogFolders: Record<string, EntryKind | "tool"> = {
  tools: "tool", models: "model", companies: "company", hardware: "hardware", skills: "skill",
};
const catalogFile = /^content\/(tools|models|companies|hardware|skills)\/([^/]+)\.md$/;
const boardFile = /^data\/(?:leaderboard|archive\/leaderboard-(\d{4}-\d{2}))\.yaml$/;

function catalogTool(slug: string, data: FrontMatter, body: string): CatalogTool | null {
  const name = str(data.name) || str(data.title);
  const website = webUrl(str(data.website));
  if (!name || !website) return null;
  const summary = str(data.description);
  // Upstream tags come from keyword rules, so the prose has to agree before a tool is called open source.
  const openSource = list(data.tags).includes("open_source") && /\bopen[- ]source\b/i.test(`${summary} ${body}`);
  const price = str(data.price).toLowerCase();
  return {
    sourceId: slug,
    name,
    tagline: clip(str(data.subtitle) || summary || name, 180),
    summary,
    description: body || summary || name,
    website,
    domain: new URL(website).hostname.replace(/^www\./, ""),
    category: directoryCategory(str(data.category)),
    pricing: price === "paid" ? "paid" : price === "freemium" ? "freemium" : openSource ? "open_source" : "free",
    openSource,
    company: null,
    companySlug: str(data.company) || null,
    weight: Math.max(1, Math.min(10, num(data.rank) ?? 5)),
    leaderboardRank: null,
    badge: null,
    alternatives: list(data.alternatives),
    addedAt: dateValue(str(data.date)),
    discontinued: data.dead === true ? { reason: str(data.dead_reason), date: str(data.dead_date) || null } : null,
    sourceUrl: `${catalogSite}/tools/${slug}/`,
  };
}

function catalogEntry(kind: EntryKind, slug: string, data: FrontMatter, body: string): CatalogEntry | null {
  const name = str(data.name) || str(data.title);
  if (!name) return null;
  const summary = str(data.description);
  const base = {
    kind, slug, name,
    tagline: clip(str(data.subtitle) || summary, 200),
    description: body || summary,
    rank: num(data.rank) ?? 0,
  };
  if (kind === "model") return {
    ...base,
    url: webUrl(str(data.product_url)) ?? "",
    category: str(data.model_type),
    company: str(data.company),
    publishedAt: dateValue(str(data.release_date)),
    sourceUrl: `${catalogSite}/models/${slug}/`,
    data: {
      price: str(data.price), params: str(data.param_count), modality: list(data.modality), openWeight: typeof data.open_weight === "boolean" ? data.open_weight : null,
      license: str(data.license), api: data.api_available === true, access: list(data.access_methods),
      runsAtHome: data.runs_at_home === true, platforms: list(data.platforms), context: num(data.context_window_tokens),
      inputPrice: num(data.input_price_usd_per_m), outputPrice: num(data.output_price_usd_per_m),
      arena: num(data.lmarena_score), releaseDate: str(data.release_date),
    },
  };
  if (kind === "company") return {
    ...base,
    url: webUrl(str(data.website)) ?? "",
    category: data.ai_native === true ? "ai-native" : "ai-adopter",
    company: slug,
    sourceUrl: `${catalogSite}/companies/${slug}/`,
    data: { founded: str(data.founded), headquarters: str(data.headquarters), founders: list(data.founders), aiNative: data.ai_native === true },
  };
  if (kind === "hardware") return {
    ...base,
    url: webUrl(str(data.product_url)) ?? "",
    category: str(data.hardware_type),
    company: str(data.manufacturer),
    publishedAt: dateValue(str(data.release_date)),
    sourceUrl: `${catalogSite}/hardware/${slug}/`,
    data: {
      architecture: str(data.architecture), process: str(data.process_node), memoryGb: num(data.vram_gb), memoryType: str(data.memory_type),
      bandwidthGbps: num(data.memory_bandwidth_gbps), interface: str(data.interface), watts: num(data.tdp_watts),
      teraflops: num(data.fp32_tflops), priceUsd: num(data.msrp_usd), releaseDate: str(data.release_date),
    },
  };
  return {
    ...base,
    url: webUrl(str(data.source_url)) ?? "",
    category: str(data.skill_type),
    company: str(data.author),
    // Stars order skills better than the coarse 1 to 10 weight.
    rank: num(data.stars) ?? 0,
    publishedAt: dateValue(str(data.date)),
    sourceUrl: `${catalogSite}/skills/${slug}/`,
    data: {
      author: str(data.author), worksWith: list(data.compatible_with), install: str(data.install), license: str(data.license),
      stars: num(data.stars), starsThisWeek: num(data.stars_this_week), starsUpdated: str(data.stars_updated),
    },
  };
}

function nextMonth(month: string) {
  const [year, number] = month.split("-").map(Number);
  return number === 12 ? `${year + 1}-01` : `${year}-${String(number + 1).padStart(2, "0")}`;
}

/** Turns the raw catalog files into directory records. Exported for tests. */
export async function readCatalog(files: AsyncIterable<{ path: string; text: string }>): Promise<SourceResult> {
  const tools: CatalogTool[] = [];
  const entries: CatalogEntry[] = [];
  const boards = new Map<string, FrontMatter[]>();
  const warnings: string[] = [];
  for await (const file of files) {
    const board = boardFile.exec(file.path);
    if (board) {
      boards.set(board[1] ?? "current", parseMapList(file.text));
      continue;
    }
    const match = catalogFile.exec(file.path);
    if (!match || match[2] === "_index") continue;
    const { data, body } = parseFrontMatter(file.text);
    const slug = slugifyTool(str(data.slug) || match[2], 80);
    const kind = catalogFolders[match[1]];
    const record = kind === "tool" ? catalogTool(slug, data, body) : catalogEntry(kind, slug, data, body);
    if (!record) warnings.push(`Skipped ${file.path}: missing name or website.`);
    else if (kind === "tool") tools.push(record as CatalogTool);
    else entries.push(record as CatalogEntry);
  }

  const companies = new Map(entries.filter((entry) => entry.kind === "company").map((entry) => [entry.slug, entry.name]));
  for (const tool of tools) {
    if (!tool.companySlug) continue;
    tool.company = companies.get(tool.companySlug) ?? tool.companySlug.replace(/-/g, " ");
    if (!companies.has(tool.companySlug)) tool.companySlug = null;
  }
  for (const entry of entries) {
    if (entry.kind !== "model" && entry.kind !== "hardware") continue;
    entry.data = { ...entry.data, companyName: companies.get(entry.company ?? "") ?? (entry.company ?? "").replace(/-/g, " ") };
  }

  const archived = [...boards.keys()].filter((month) => month !== "current").sort();
  const names = new Map(tools.map((tool) => [tool.sourceId, tool]));
  for (const [key, rows] of boards) {
    const month = key === "current" ? (archived.length ? nextMonth(archived.at(-1)!) : "current") : key;
    const items = rows.flatMap((row) => {
      const slug = str(row.slug);
      const rank = num(row.rank);
      if (!slug || rank === null) return [];
      const tool = names.get(slug);
      if (key === "current" && tool) {
        tool.leaderboardRank = rank;
        tool.badge = str(row.badge) || null;
      }
      return [{ slug, rank, badge: str(row.badge), name: tool?.name ?? slug.replace(/-/g, " ") }];
    });
    entries.push({
      kind: "leaderboard", slug: month, name: month, data: { items, current: key === "current" },
      publishedAt: dateValue(`${month}-01`), sourceUrl: `${catalogSite}/leaderboard/`,
    });
  }
  return { tools, entries, warnings, completeKinds: ["model", "company", "hardware", "skill", "leaderboard"] };
}

const bestOfAi: DirectorySource = {
  id: "bestofai",
  name: "Best of AI",
  homepage: "https://bestofai.io/",
  license: "CC0 1.0",
  provides: "Tools, models, companies, hardware, skills and the monthly ranking",
  intervalMinutes: 360,
  async fetch(fetcher, previousEtag) {
    const url = process.env.BESTOFAI_ARCHIVE_URL || "https://codeload.github.com/best-of-ai/best-of-ai/tar.gz/refs/heads/main";
    const response = await request(fetcher, url, previousEtag ? { "If-None-Match": previousEtag } : {}, 180_000);
    const etag = response.headers.get("etag");
    if (response.status === 304 || (etag && etag === previousEtag)) {
      await response.body?.cancel().catch(() => undefined);
      return { notModified: true, etag: etag ?? previousEtag, entries: [], warnings: [] };
    }
    if (!response.body) throw new Error("The catalog archive was empty.");
    const stream = Readable.fromWeb(response.body as unknown as ReadableStream);
    const result = await readCatalog(readTarball(stream, (path) => catalogFile.test(path) || boardFile.test(path)));
    if (!result.tools?.length) throw new Error("The catalog archive held no tools; its layout may have changed.");
    return { ...result, etag };
  },
};

// ---------------------------------------------------------------------------
// OpenRouter: live API prices and context windows
// ---------------------------------------------------------------------------

interface OpenRouterModel {
  id?: string; name?: string; created?: number; description?: string; context_length?: number; is_open_weight?: boolean;
  hugging_face_id?: string | null; expiration_date?: string | null;
  architecture?: { input_modalities?: string[]; output_modalities?: string[] };
  pricing?: { prompt?: string; completion?: string };
  top_provider?: { max_completion_tokens?: number | null };
  supported_parameters?: string[];
}

function perMillion(value: string | undefined) {
  const price = Number(value);
  // Routers such as "auto" report -1 because the price depends on the chosen model.
  return value === undefined || !Number.isFinite(price) || price < 0 ? null : Math.round(price * 1e6 * 1e4) / 1e4;
}

const openRouter: DirectorySource = {
  id: "openrouter",
  name: "OpenRouter",
  homepage: "https://openrouter.ai/models",
  license: "Public API",
  provides: "Live API prices and context windows",
  intervalMinutes: 180,
  async fetch(fetcher) {
    const response = await request(fetcher, "https://openrouter.ai/api/v1/models");
    const payload = await response.json() as { data?: OpenRouterModel[] };
    if (!Array.isArray(payload.data) || !payload.data.length) throw new Error("OpenRouter returned no models.");
    const seen = new Set<string>();
    const entries = payload.data.flatMap((model): CatalogEntry[] => {
      if (!model.id || !model.name) return [];
      const slug = slugifyTool(model.id, 100);
      if (seen.has(slug)) return [];
      seen.add(slug);
      const [vendor, ...rest] = model.name.split(": ");
      const inputPrice = perMillion(model.pricing?.prompt);
      const outputPrice = perMillion(model.pricing?.completion);
      return [{
        kind: "api-model", slug,
        name: rest.length ? rest.join(": ") : model.name,
        company: rest.length ? vendor : model.id.split("/")[0],
        category: inputPrice === 0 && outputPrice === 0 ? "free" : inputPrice === null ? "variable" : "paid",
        url: `https://openrouter.ai/${model.id}`,
        sourceUrl: `https://openrouter.ai/${model.id}`,
        publishedAt: model.created ? new Date(model.created * 1000) : null,
        data: {
          modelId: model.id, context: model.context_length ?? null, maxOutput: model.top_provider?.max_completion_tokens ?? null,
          inputPrice, outputPrice, input: model.architecture?.input_modalities ?? [], output: model.architecture?.output_modalities ?? [],
          openWeight: model.is_open_weight ?? null, tools: model.supported_parameters?.includes("tools") ?? false,
          reasoning: model.supported_parameters?.includes("reasoning") ?? false, expires: model.expiration_date ?? null,
        },
      }];
    });
    return { entries, completeKinds: ["api-model"], warnings: [] };
  },
};

// ---------------------------------------------------------------------------
// Hugging Face: trending open models
// ---------------------------------------------------------------------------

interface HubModel { id?: string; author?: string; likes?: number; downloads?: number; trendingScore?: number; pipeline_tag?: string; createdAt?: string; tags?: string[] }

const huggingFace: DirectorySource = {
  id: "huggingface",
  name: "Hugging Face",
  homepage: "https://huggingface.co/models?sort=trending",
  license: "Public API",
  provides: "Trending open models",
  intervalMinutes: 180,
  async fetch(fetcher) {
    const response = await request(fetcher, "https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=100");
    const payload = await response.json() as HubModel[];
    if (!Array.isArray(payload) || !payload.length) throw new Error("Hugging Face returned no models.");
    const entries = payload.flatMap((model): CatalogEntry[] => {
      if (!model.id) return [];
      const [author, name] = model.id.includes("/") ? model.id.split("/") : ["", model.id];
      return [{
        kind: "open-model", slug: slugifyTool(model.id, 110), name, company: author,
        category: model.pipeline_tag ?? "", rank: model.trendingScore ?? 0,
        url: `https://huggingface.co/${model.id}`, sourceUrl: `https://huggingface.co/${model.id}`,
        publishedAt: dateValue(model.createdAt ?? ""),
        data: {
          modelId: model.id, likes: model.likes ?? 0, downloads: model.downloads ?? 0,
          license: model.tags?.find((tag) => tag.startsWith("license:"))?.slice(8) ?? "",
        },
      }];
    });
    return { entries, completeKinds: ["open-model"], warnings: [] };
  },
};

// ---------------------------------------------------------------------------
// News: headlines and links only, from publisher feeds and Hacker News
// ---------------------------------------------------------------------------

export const newsFeeds = [
  { id: "openai", name: "OpenAI", url: "https://openai.com/news/rss.xml" },
  { id: "google-ai", name: "Google AI", url: "https://blog.google/technology/ai/rss/" },
  { id: "deepmind", name: "Google DeepMind", url: "https://deepmind.google/blog/rss.xml" },
  { id: "huggingface", name: "Hugging Face", url: "https://huggingface.co/blog/feed.xml" },
] as const;
/** Hacker News search also matches text far from the subject, so the headline itself has to be about AI. */
const aboutAi = /\b(A\.?I|AGI|LLMs?|GPT[-\d.]*|ChatGPT|OpenAI|Anthropic|Claude|Gemini|DeepMind|DeepSeek|Mistral|Llama|Qwen|Grok|Copilot|Codex|Cursor|Hugging ?Face|Nvidia|agentic|agents?|machine learning|neural|transformers?|diffusion|inference|prompts?|RAG|MCP|vibe[- ]cod\w+)\b/i;
const hackerNewsUrl = "https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&numericFilters=points%3E60&hitsPerPage=50";

function decodeXml(value: string) {
  return value
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/<[^>]*>/g, "")
    .replace(/&#(x?)([0-9a-f]+);/gi, (_match, hex: string, code: string) => {
      const point = Number.parseInt(code, hex ? 16 : 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : "";
    })
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ").trim();
}

export function parseFeed(xml: string): Array<{ title: string; link: string; publishedAt: Date }> {
  return [...xml.matchAll(/<(item|entry)[\s>]([\s\S]*?)<\/\1>/g)].flatMap(([, , block]) => {
    const tag = (name: string) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`).exec(block)?.[1] ?? "";
    const title = decodeXml(tag("title"));
    const link = webUrl(decodeXml(tag("link")) || decodeXml(/<link[^>]*\shref="([^"]+)"/.exec(block)?.[1] ?? ""));
    const publishedAt = dateValue(decodeXml(tag("pubDate") || tag("published") || tag("updated") || tag("dc:date")));
    return title && link && publishedAt ? [{ title, link, publishedAt }] : [];
  });
}

function newsEntry(source: { id: string; name: string }, title: string, link: string, publishedAt: Date, data: Record<string, unknown> = {}): CatalogEntry {
  return {
    kind: "news", slug: contentHash(link), name: clip(title, 240), url: link, sourceUrl: link,
    category: source.id, company: source.name, publishedAt, data: { host: new URL(link).hostname.replace(/^www\./, ""), ...data },
  };
}

const newsRetentionDays = 45;

const news: DirectorySource = {
  id: "news",
  name: "Publisher feeds and Hacker News",
  homepage: "https://news.ycombinator.com/",
  license: "Headlines and links only",
  provides: "AI news",
  intervalMinutes: 60,
  retentionDays: newsRetentionDays,
  async fetch(fetcher) {
    const cutoff = Date.now() - newsRetentionDays * 86_400_000;
    const latest = Date.now() + 86_400_000;
    const warnings: string[] = [];
    const jobs = [
      ...newsFeeds.map(async (feed) => {
        const items = parseFeed(await (await request(fetcher, feed.url)).text());
        if (!items.length) throw new Error("the feed held no readable items");
        return items.map((item) => newsEntry(feed, item.title, item.link, item.publishedAt));
      }),
      (async () => {
        const payload = await (await request(fetcher, hackerNewsUrl)).json() as {
          hits?: Array<{ objectID: string; title?: string; url?: string; created_at?: string; points?: number; num_comments?: number }>;
        };
        return (payload.hits ?? []).flatMap((hit) => {
          const discussion = `https://news.ycombinator.com/item?id=${hit.objectID}`;
          const link = webUrl(hit.url ?? discussion);
          const date = dateValue(hit.created_at ?? "");
          return hit.title && aboutAi.test(hit.title) && link && date
            ? [newsEntry({ id: "hackernews", name: "Hacker News" }, hit.title, link, date, { points: hit.points ?? 0, comments: hit.num_comments ?? 0, discussion })]
            : [];
        });
      })(),
    ];
    const settled = await Promise.allSettled(jobs);
    const labels = [...newsFeeds.map((feed) => feed.name), "Hacker News"];
    const entries = new Map<string, CatalogEntry>();
    settled.forEach((result, index) => {
      if (result.status === "rejected") {
        warnings.push(`${labels[index]}: ${result.reason instanceof Error ? result.reason.message : String(result.reason)}`);
        return;
      }
      for (const entry of result.value) {
        const time = entry.publishedAt?.getTime() ?? 0;
        // The publisher's own feed wins over a Hacker News link to the same page.
        if (time >= cutoff && time <= latest && !entries.has(entry.slug)) entries.set(entry.slug, entry);
      }
    });
    if (settled.every((result) => result.status === "rejected")) throw new Error(`No news feed could be read. ${warnings.join(" ")}`);
    return { entries: [...entries.values()], warnings };
  },
};

function benchmark(id: string, name: string, homepage: string, parse: (html: string) => {
  agent: string; model: string; effort?: string; score: number;
}[]): DirectorySource {
  return {
    id, name, homepage, license: "Public results", provides: "Coding benchmarks", intervalMinutes: 24 * 60,
    async fetch(fetcher) {
      const response = await request(fetcher, homepage);
      if (!response.body) throw new Error("Missing benchmark response.");
      const chunks: Uint8Array[] = [];
      let bytes = 0;
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > 5_000_000) throw new Error("Benchmark response exceeds 5 MB.");
        chunks.push(chunk);
      }
      const items = parse(Buffer.concat(chunks).toString("utf8")).sort((a, b) => b.score - a.score);
      const ids = new Set(items.map(row => JSON.stringify([row.agent, row.model, row.effort])));
      if (!items.length || ids.size !== items.length) throw new Error("Empty or duplicate benchmark results.");
      // One atomic row per leaderboard. A failed parse cannot replace any of yesterday's scores.
      return {
        entries: [{ kind: "benchmark", slug: id, name, sourceUrl: homepage, data: { items },
          publishedAt: new Date(new Date().toISOString().slice(0, 10)) }],
        warnings: [],
      };
    },
  };
}

const terminalBench = benchmark("terminal-bench", "Terminal-Bench 4.1", "https://www.tbench.ai/?version=4.1&efforts=all", parseTerminalBench);
const ccBench = benchmark("ccbench", "CCBench", "https://ccbench.org/", html => parseCCBench(html, decodeXml));

export const directorySources: readonly DirectorySource[] = [bestOfAi, openRouter, huggingFace, news, terminalBench, ccBench];

export function findSource(id: string) {
  return directorySources.find((source) => source.id === id);
}

export function entrySearchText(entry: CatalogEntry) {
  const data = entry.data ?? {};
  return normalizeSearchText([
    entry.name, entry.tagline, entry.category, entry.company, data.companyName, data.modelId, data.headquarters, data.architecture,
    entry.kind === "model" || entry.kind === "open-model" ? data.license : "",
    ...(Array.isArray(data.founders) ? data.founders : []), ...(Array.isArray(data.worksWith) ? data.worksWith : []),
  ].filter((part): part is string => typeof part === "string").join(" "));
}

