import type { Locale } from "./locale";

export const categoryLabels = {
  dev: "Developer tools",
  productivity: "Productivity",
  design: "Design",
  ai: "AI",
  other: "Other",
} as const;

export const stageLabels = {
  idea: "Idea",
  building: "In development",
  beta: "Beta",
  live: "Live",
  growing: "Growing",
  "open-source": "Open source",
} as const;

export const projectKindLabels = {
  web: "Website",
  mobile: "Mobile app",
  game: "Game",
} as const;

export type ProjectKind = keyof typeof projectKindLabels;
export type Category = keyof typeof categoryLabels;
export type Stage = keyof typeof stageLabels;

export const availabilityLabels = {
  not_looking: "Not looking right now",
  open: "Open to collaboration",
  cofounder: "Looking for a co-founder",
  feedback: "Available for feedback",
} as const;
export type Availability = keyof typeof availabilityLabels;

export interface RoleSummary {
  id: string;
  key: string;
  name: string;
  color: string;
  isSystem: boolean;
  permissions: string[];
}

export interface Maker {
  skills?: string;
  lookingFor?: string;
  availability?: Availability;
  contactUrl?: string;
  socialLinks?: Partial<Record<"github" | "linkedin" | "x" | "telegram", string>>;
  aiStack?: AiTool[];
  avatarMimeType?: string | null;
  name: string;
  handle: string;
  bio: string;
  projects?: Project[];
  roles?: RoleSummary[];
  permissions?: string[];
  isAdmin?: boolean;
  canUseAdminMcp?: boolean;
}

export const projectImageKindLabels = { mobile: "Mobile UI", web: "Web UI", tablet: "Tablet UI", cover: "Cover artwork", icon: "App icon" } as const;
export type ProjectImageKind = keyof typeof projectImageKindLabels;

export interface ProjectImage {
  id: string;
  url: string;
  kind?: ProjectImageKind | null;
}

export interface ProjectEstimate {
  month: string;
  users: number | null;
  revenue: number | null;
  currency: "USD" | "IRR" | "EUR";
}

/** Everything a maker writes about a project that visitors read. */
export interface ProjectText {
  name: string;
  tagline: string;
  description: string;
  tags: string[];
  links?: { url: string; label: string }[];
  aiStack?: ProjectAiTool[];
}
export type SkillText = { id: string; name?: string; notes?: string };
/** A field is null until the maker or the translator writes it. */
export type ProjectTranslation = { [Field in Exclude<keyof ProjectText, "aiStack">]?: ProjectText[Field] | null } & { skills?: SkillText[] | null };

/** The API translates the text when a page asks for its locale; otherwise it returns the original with every translation. */
export interface Project extends ProjectText {
  /** Language of the text in this response. */
  language?: Locale;
  /** Set when they are a translation. "auto" is machine-written. */
  translatedBy?: "maker" | "auto";
  original?: ProjectText & { language: Locale };
  translations?: Partial<Record<Locale, ProjectTranslation>>;
  viewCount?: number;
  commentCount?: number;
  feedback?: { id: string; title: string };
  openTest?: { id: string; title: string; minutes: number };
  preview?: { url: string; expiresAt: string } | null;
  businessModel?: string;
  monthlyRevenue?: number | null;
  revenueCurrency?: string;
  monthlyEstimates?: ProjectEstimate[];
  businessCategory?: string;
  updatedAt?: string;
  slug: string;
  category: Category;
  kind?: ProjectKind | null;
  stage: Stage;
  website: string;
  repositoryUrl?: string | null;
  images?: ProjectImage[];
  githubUrl?: string | null;
  createdAt: string;
  maker: Maker;
  owners?: Maker[];
  votes: number;
  voted: boolean;
  art: "code" | "workspace" | "pixel";
}

/** The square logo shown next to the project name. It never appears in the gallery. */
export function projectIcon(project: Pick<Project, "images">): ProjectImage | undefined {
  return project.images?.find(({ kind }) => kind === "icon");
}

const screenOrder: Record<string, number> = { web: 0, mobile: 0, tablet: 1, cover: 2 };

/** Gallery images with the product's own website and app UI first and cover artwork last. */
export function projectScreens(project: Pick<Project, "images">): ProjectImage[] {
  return (project.images ?? [])
    .filter(({ kind }) => kind !== "icon")
    .map((image, index) => ({ image, index }))
    .sort((a, b) => (screenOrder[a.image.kind ?? ""] ?? 1) - (screenOrder[b.image.kind ?? ""] ?? 1) || a.index - b.index)
    .map(({ image }) => image);
}

/** The website and mobile UI pair that leads a project card and page. */
export function projectShowcase(screens: ProjectImage[]) {
  const web = screens.find(({ kind }) => kind === "web" || kind === "tablet");
  const mobile = screens.find(({ kind }) => kind === "mobile");
  return web && mobile ? { web, mobile } : undefined;
}

export function projectOwners(project: Project): Maker[] {
  return project.owners?.length ? project.owners : [project.maker];
}

export type AiToolKind = "model" | "harness" | "other";
export interface AiTool {
  id: string;
  name: string;
  kind: AiToolKind;
}
export type ProjectAiTool = (AiTool & { primary?: boolean }) | {
  id: string;
  name: string;
  kind: "skill";
  notes?: string;
  primary?: never;
};
export const aiToolKindLabels = {
  model: "Model",
  harness: "Agent harness",
  other: "Custom",
} as const;

export type PostKind = "discussion" | "help" | "update";

export const postTopicLabels = {
  help: "Ask for help",
  feedback: "Request feedback",
  idea: "Share an idea",
} as const;

export type PostTopic = keyof typeof postTopicLabels;

export interface TestRequest {
  ownerHandles: string[];
  open: boolean;
  audience: string;
  demoUrl: string;
  minutes: number;
  target: number;
  count: number;
}

export interface Post {
  testRequest?: TestRequest;
  id: string;
  kind: PostKind;
  topic?: PostTopic | null;
  title: string;
  body: string;
  createdAt: string;
  maker: Maker;
  projectSlug?: string | null;
  project?: (Pick<Project, "slug" | "name" | "category" | "art"> & { openSource: boolean; githubUrl: string | null }) | null;
  replyCount: number;
}

export interface MakerPageData extends Maker {
  projects: Project[];
  posts: Post[];
}

export interface Reply {
  id: string;
  body: string;
  createdAt: string;
  maker: Maker;
}

export interface ReplyPage {
  items: Reply[];
  nextCursor: string | null;
}

export const formatNumber = new Intl.NumberFormat("en-US").format;
