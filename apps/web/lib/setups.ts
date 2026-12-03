import type { Maker } from "./types";

export const setupCategories = {
  skills: "Skill stacks",
  prompts: "Project prompts",
  research: "Research",
  design: "Design",
  recipes: "Recipes",
} as const;

export type SetupCategory = keyof typeof setupCategories;
export type SetupSort = "top" | "latest";

export interface SetupVoteResult {
  votes: number;
  voted: boolean;
}

export interface SetupSummary extends SetupVoteResult {
  id: string;
  category: SetupCategory;
  title: string;
  summary: string;
  createdAt: string;
  maker: Maker;
  outputUrl: string;
  repositoryUrl: string;
}

export interface SetupLink {
  label: string;
  url: string;
}

export interface Setup extends SetupSummary {
  workflow: string;
  tools: string;
  prompt: string;
  outcome: string;
  links: SetupLink[];
}

export interface SetupPage {
  items: SetupSummary[];
  nextCursor: string | null;
}
