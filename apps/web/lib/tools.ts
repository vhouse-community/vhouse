import type { Maker } from "./types";

// Legacy community submission categories stay available in the composer.
// Directory entries can belong to any TAAFT task/category slug; labels come
// from the API (`categoryLabel`) and fall back to the slug.
export const toolCategories = {
  ide: "IDE",
  ide_plugin: "IDE plugin",
  cli: "Command line",
  app_builder: "App builder",
  agent: "Agent",
  code_review: "Code review",
  other: "Other",
} as const;

export const toolTags = {
  multiple_models: "Multiple models",
  free: "Free",
  desktop: "Desktop",
  web: "Web",
  open_source: "Open source",
  self_hosted: "Self-hosted",
  tab_completion: "Tab completion",
} as const;

export const toolPricing = {
  free: "Free",
  freemium: "Freemium",
  paid: "Paid",
  open_source: "Open source",
  trial: "Free trial",
  contact: "Contact sales",
} as const;

export const iranAnswers = {
  yes: "Yes",
  no: "No",
  unknown: "Unknown",
} as const;

export const iranAccessLabels = {
  verified: "Verified from Iran",
  restricted: "Officially unsupported",
  offline: "Runs offline after setup",
  unknown: "Access unknown",
  stale: "Review out of date",
} as const;

export type IranAccessStatus = keyof typeof iranAccessLabels;

export interface IranAccessReview {
  name: string;
  checkedAt: string;
  status: IranAccessStatus;
  basis: "provider" | "connection";
  source: string;
  note: string;
}

export interface IranDirectory {
  items: Array<IranAccessReview & { slug: string | null; projects: ToolProjectUse[] }>;
}

export const iranFields = [
  ["worksFromIran", "Works without VPN"],
  ["iranPayment", "Accepts Iranian cards or crypto"],
  ["persianSupport", "Persian support"],
] as const;

export const toolSorts = {
  top: "Most votes",
  popular: "Most popular",
  rating: "Highest rated",
  used: "Most used",
  new: "Newest",
} as const;

export const toolFlags = {
  hasApi: "API",
  openSource: "Open source",
  agentic: "Agentic",
  mcp: "MCP server",
  local: "Runs locally",
  noSignup: "No signup",
  featured: "Featured",
  sota: "State of the art",
} as const;

export type ToolCategory = keyof typeof toolCategories;
export type ToolTag = keyof typeof toolTags;
export type ToolPricing = keyof typeof toolPricing;
export type IranAnswer = keyof typeof iranAnswers;
export type ToolSort = keyof typeof toolSorts;
export type ToolFlag = keyof typeof toolFlags;

export interface ToolVoteResult {
  votes: number;
  voted: boolean;
}

export interface ToolSaveResult {
  saved: boolean;
  saves: number;
}

export interface ToolFeatureRef {
  slug: string;
  name: string;
}

export interface ToolDeal {
  has_deal?: boolean;
  code?: string | null;
  deal_type?: string | null;
  discount_percent?: number | null;
  discount_amount?: number | null;
  credits_amount?: number | null;
  free_trial_days?: number | null;
  applies_to?: string | null;
  expires_at?: string | null;
  description_trial_days?: string | null;
  is_lifetime_plan?: boolean;
}

export interface ToolSummary extends ToolVoteResult {
  slug: string;
  name: string;
  tagline: string;
  summary: string;
  category: string;
  categoryLabel?: string;
  tags: string[];
  sourceTags: string[];
  features: ToolFeatureRef[];
  pricing: string;
  worksFromIran: IranAnswer;
  iranAccess?: IranAccessReview | null;
  iranPayment: IranAnswer;
  persianSupport: IranAnswer;
  catalogId: string | null;
  createdAt: string;
  usedBy: number;
  saved: boolean;
  saveCount: number;
  viewCount: number;
  rating: number | null;
  ratingCount: number;
  ratingScore: number;
  popularity: number;
  featured: boolean;
  sota: boolean;
  hasApi: boolean;
  openSource: boolean;
  agentic: boolean;
  mcp: boolean;
  local: boolean;
  noSignup: boolean;
  pricingModel: string;
  pricingStartingPrice: number | null;
  pricingBillingFrequency: string | null;
  pricingPriceStr: string | null;
  company: string | null;
  companySlug: string | null;
  task: string | null;
  taskSlug: string | null;
  launchDate: string | null;
  source: string;
  sourceUrl: string | null;
  sourceRefUrl: string | null;
  sourceSlug: string | null;
  sourceRank: number | null;
  availability: string | null;
}

export interface ToolAlternative extends ToolSummary {
  sharedFeatures: string[];
}

export interface ToolProjectUse {
  slug: string;
  name: string;
  tagline: string;
}

export interface Tool extends ToolSummary {
  description: string;
  website: string;
  status: "pending" | "approved" | "rejected";
  projects: ToolProjectUse[];
  alternatives: ToolAlternative[];
  domain: string | null;
  companyCountry: string | null;
  sourceWebsiteUrl: string | null;
  releaseVersion: string | null;
  versionReleasedAt: string | null;
  country: string | null;
  language: string | null;
  sourceUpdatedAt: string | null;
  platforms: Record<string, string> | null;
  taskPath: string[] | null;
  deal: ToolDeal | null;
  badge?: string | null;
  discontinued?: { reason: string; date: string | null } | null;
}

export interface ToolFacet {
  value: string;
  label?: string;
  count: number;
}

export interface ToolsPageMeta {
  page: number;
  limit: number;
  total: number;
  pages: number;
  hasMore: boolean;
}

export interface ToolsFacets {
  categories: ToolFacet[];
  features: ToolFacet[];
  pricing: ToolFacet[];
  tags: ToolFacet[];
  flags: ToolFacet[];
}

export interface ToolsQuery {
  q: string;
  category: string | null;
  feature: string | null;
  tag: string | null;
  pricing: string | null;
  flag: string | null;
  sort: ToolSort;
  page: number;
  limit: number;
}

export interface ToolsPage {
  items: ToolSummary[];
  meta: ToolsPageMeta;
  facets?: ToolsFacets;
  query?: ToolsQuery;
}

export interface ToolsMeta {
  totals: {
    approved: number;
    featured: number;
    features: number;
    bySource: Record<string, number>;
  };
  categories: ToolFacet[];
  features: ToolFacet[];
  syncedFeatures: Array<{
    slug: string;
    name: string;
    toolsCount: number;
    count: number;
    sourceComplete: boolean;
    lastSyncedAt: string | null;
  }>;
  pricing: ToolFacet[];
  tags: ToolFacet[];
  flags: ToolFacet[];
  sorts: ToolSort[];
  attribution: {
    name: string;
    url: string;
    mcpUrl: string;
  };
}

export interface ToolCompareItem extends ToolSummary {
  description?: string;
  website?: string;
  domain?: string | null;
  companyCountry?: string | null;
  sourceWebsiteUrl?: string | null;
  releaseVersion?: string | null;
  versionReleasedAt?: string | null;
  country?: string | null;
  language?: string | null;
  sourceUpdatedAt?: string | null;
  platforms?: Record<string, string> | null;
  taskPath?: string[] | null;
  deal?: ToolDeal | null;
}

export interface ToolCompareResult {
  items: ToolCompareItem[];
  missing: string[];
}

export type ToolViewer = Maker | null;

export function toolsPath(filters: Record<string, string>, sort: ToolSort, page: number) {
  const params = new URLSearchParams({ sort, page: String(page), limit: "24" });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return `/tools?${params}`;
}
