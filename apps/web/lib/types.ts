export const categoryLabels = {
  dev: "ابزار توسعه",
  productivity: "بهره‌وری",
  design: "طراحی",
  ai: "هوش مصنوعی",
  other: "سایر",
} as const;

export const stageLabels = {
  idea: "ایده",
  building: "در حال ساخت",
  beta: "نسخه آزمایشی",
  live: "منتشر شده",
  growing: "در حال رشد",
  "open-source": "متن‌باز",
} as const;

export const projectKindLabels = {
  web: "وب‌سایت",
  mobile: "اپ موبایل",
  game: "بازی",
} as const;

export type ProjectKind = keyof typeof projectKindLabels;
export type Category = keyof typeof categoryLabels;
export type Stage = keyof typeof stageLabels;

export interface Maker {
  name: string;
  handle: string;
  bio: string;
  projects?: Project[];
}

export interface ProjectImage {
  id: string;
  url: string;
}

export interface Project {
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
  createdAt: string;
  maker: Maker;
  votes: number;
  voted: boolean;
  art: "code" | "workspace" | "pixel";
}

export type PostKind = "discussion" | "help" | "update";

export interface Post {
  id: string;
  kind: PostKind;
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

export const fa = new Intl.NumberFormat("fa-IR").format;
