import type { Locale, Translate } from "./locale";

export type EntryKind = "model" | "api-model" | "open-model" | "company" | "hardware" | "skill" | "news";

export interface DirectoryEntry {
  kind: EntryKind;
  slug: string;
  name: string;
  tagline: string;
  url: string;
  category: string;
  company: string;
  rank: number;
  data: Record<string, unknown>;
  publishedAt: string | null;
  source: string;
  sourceUrl: string | null;
}

export interface DirectoryTool {
  slug: string;
  name: string;
  tagline: string;
  category: string;
  categoryLabel: string;
  pricing: string;
  company: string | null;
  companySlug: string | null;
  availability: string | null;
}

export interface DirectoryEntryPage extends DirectoryEntry {
  description: string;
  related: { company: DirectoryEntry | null; models: DirectoryEntry[]; hardware: DirectoryEntry[]; tools: DirectoryTool[] };
}

export interface DirectoryList {
  groups?: Record<string, number>;
  items: DirectoryEntry[];
  meta: { page: number; limit: number; total: number; pages: number; hasMore: boolean };
  categories: Array<{ value: string; count: number }>;
}

export interface LeaderboardItem {
  rank: number;
  name: string;
  badge: string | null;
  tool: DirectoryTool | null;
  /** Places gained since the previous month; null when there is nothing to compare with. */
  change: number | null;
  isNew: boolean;
}

export interface Leaderboard {
  month: string | null;
  months: string[];
  total?: number;
  items: LeaderboardItem[];
}

export interface DirectorySource {
  id: string;
  name: string;
  homepage: string;
  license: string;
  provides: string;
  records: number;
  intervalMinutes: number;
  lastSuccessAt: string | null;
}

export interface DirectoryOverview {
  counts: Partial<Record<EntryKind | "tool" | "leaderboard", number>>;
  leaderboard: Leaderboard | null;
  newest: DirectoryTool[];
  openModels: DirectoryEntry[];
  news: DirectoryEntry[];
  sources: DirectorySource[];
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function one(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

export function pageNumber(value: string | string[] | undefined) {
  const page = Number.parseInt(one(value), 10);
  return Number.isFinite(page) && page > 0 ? Math.min(page, 10_000) : 1;
}

/** Builds a link that keeps the current filters, drops empty ones and leaves page 1 implicit. */
export function withQuery(path: string, values: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === "" || (key === "page" && Number(value) <= 1)) continue;
    params.set(key, String(value));
  }
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}

export const text = (value: unknown) => (typeof value === "string" ? value : "");
export const numeric = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
export const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item !== "") : []);

export function directoryFormats(locale: Locale) {
  const tag = locale === "fa" ? "fa-IR" : locale === "ru" ? "ru-RU" : "en-US";
  const number = new Intl.NumberFormat(tag, { maximumFractionDigits: 2 });
  // Token counts and prices are technical values, so they stay in Latin digits in both languages.
  const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
  const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 0, maximumFractionDigits: 3 });
  const day = new Intl.DateTimeFormat(tag, { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Tehran" });
  // Rankings follow Gregorian months, so the calendar is fixed even in Persian.
  const month = new Intl.DateTimeFormat(locale === "fa" ? "fa-IR-u-ca-gregory" : locale === "ru" ? "ru-RU" : "en-US", { year: "numeric", month: "long", timeZone: "UTC" });
  const relative = new Intl.RelativeTimeFormat(tag, { numeric: "auto" });
  return {
    number: (value: number) => number.format(value),
    compact: (value: number) => compact.format(value),
    dollars: (value: number) => dollars.format(value),
    date: (value: string | null) => (value && !Number.isNaN(Date.parse(value)) ? day.format(new Date(value)) : ""),
    month: (value: string) => (/^\d{4}-\d{2}$/.test(value) ? month.format(new Date(`${value}-01T00:00:00Z`)) : value),
    ago: (value: string | null, now = Date.now()) => {
      const time = value ? Date.parse(value) : Number.NaN;
      if (Number.isNaN(time)) return "";
      const minutes = Math.round((time - now) / 60_000);
      if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
      const hours = Math.round(minutes / 60);
      return Math.abs(hours) < 24 ? relative.format(hours, "hour") : relative.format(Math.round(hours / 24), "day");
    },
  };
}

export function weightLabel(data: Record<string, unknown>) {
  return data.openWeight === true ? "Open weights" : data.openWeight === false ? "Closed weights" : "Unspecified";
}

export function tokenPrice(data: Record<string, unknown>, t: Translate, dollars: (value: number) => string) {
  const input = numeric(data.inputPrice);
  const output = numeric(data.outputPrice);
  if (input === 0 && output === 0) return t("Free");
  if (input === null && output === null) return "";
  return `${input === null ? "—" : dollars(input)} / ${output === null ? "—" : dollars(output)}`;
}

const technicalLabels: Record<string, string> = {
  text: "Text", image: "Image", audio: "Audio", video: "Video", code: "Code", file: "File",
  "text-generation": "Text Generation", "image-text-to-text": "Image and text to text", "text-to-image": "Text to image",
  "text-to-speech": "Text to speech", "text-to-audio": "Text to audio", "text-to-video": "Text to video", "text-to-3d": "Text to 3D",
  "automatic-speech-recognition": "Speech recognition", "image-to-image": "Image to image", "image-to-3d": "Image to 3D",
  "image-to-video": "Image to video", "image-text-to-image": "Image and text to image", "image-text-to-video": "Image and text to video",
  "video-text-to-text": "Video and text to text", "audio-text-to-text": "Audio and text to text", "audio-to-audio": "Audio to audio",
  "any-to-any": "Any to any", "feature-extraction": "Feature extraction", "image-feature-extraction": "Image feature extraction",
  "mask-generation": "Mask generation",
};

/** Readable, translatable name for a modality or Hugging Face task; unknown ones are shown as plain words. */
export function technicalLabel(value: string) {
  return technicalLabels[value] ?? value.replace(/-/g, " ");
}
