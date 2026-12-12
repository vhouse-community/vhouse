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
}

export const projectImageKindLabels = { mobile: "Mobile UI", web: "Web UI", tablet: "Tablet UI", cover: "Cover artwork" } as const;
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

export interface Project {
  businessModel?: string;
  monthlyRevenue?: number | null;
  revenueCurrency?: string;
  monthlyEstimates?: ProjectEstimate[];
  businessCategory?: string;
  updatedAt?: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  category: Category;
  kind?: ProjectKind | null;
  stage: Stage;
  website: string;
  repositoryUrl?: string | null;
  images?: ProjectImage[];
  githubUrl?: string | null;
  tags: string[];
  aiStack?: ProjectAiTool[];
  createdAt: string;
  maker: Maker;
  owners?: Maker[];
  votes: number;
  voted: boolean;
  art: "code" | "workspace" | "pixel";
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

export interface Post {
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
