import { sectionMetadata } from "../../lib/seo";
import { getLocale } from "../../lib/locale-server";
import type { Metadata } from "next";
import { Projects } from "../../components/feature/projects";

import { categoryLabels, stageLabels } from "../../lib/types";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/projects");
}

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ category?: string; q?: string | string[]; stage?: string | string[]; sort?: string | string[] }> }) {
  const { q, stage, sort, category } = await searchParams;
  const query = typeof q === "string" ? q : "";
  const initialStage = typeof stage === "string" && Object.hasOwn(stageLabels, stage) ? stage : "";
  const initialSort = sort === "recent" || sort === "updated" ? sort : "votes";
  const initialCategory = typeof category === "string" && Object.hasOwn(categoryLabels, category) ? category : "";
  return <Projects initialCategory={initialCategory} key={JSON.stringify([query, initialStage, initialSort, initialCategory])} initialQuery={query} initialStage={initialStage} initialSort={initialSort} />;
}
