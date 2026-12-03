import { getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { ProjectDetail } from "../../../components/feature/projects";
import { getProjectPage } from "../../../lib/public-pages";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const project = await getProjectPage((await params).slug);
  return project ? {
    title: project.name,
    description: project.tagline,
    openGraph: { title: project.name, description: project.tagline, locale: "fa_IR", type: "website" },
  } : { title: t("Project") };
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const project = await getProjectPage(slug);
  return <ProjectDetail key={slug} slug={slug} initialProject={project} />;
}
