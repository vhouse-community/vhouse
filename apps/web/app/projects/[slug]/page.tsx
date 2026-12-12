import { getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { ProjectDetail } from "../../../components/feature/projects";
import { getProjectPage } from "../../../lib/public-pages";
import { siteUrl } from "../../../lib/site";
import { projectIcon, projectScreens, type Project } from "../../../lib/types";

type Props = { params: Promise<{ slug: string }> };

const pagePath = (slug: string) => `/projects/${encodeURIComponent(slug)}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const project = await getProjectPage((await params).slug);
  if (!project) return { title: t("Project") };
  const images = projectScreens(project).slice(0, 4).map((image) => ({ url: image.url, alt: project.name }));
  return {
    title: project.name,
    description: project.tagline,
    alternates: { canonical: pagePath(project.slug) },
    openGraph: { title: project.name, description: project.tagline, locale: "fa_IR", type: "website", url: pagePath(project.slug), images },
    twitter: { card: images.length ? "summary_large_image" : "summary", title: project.name, description: project.tagline },
  };
}

function structuredData(project: Project) {
  const icon = projectIcon(project);
  const owners = project.owners?.length ? project.owners : [project.maker];
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: project.name,
    headline: project.tagline,
    description: project.description || project.tagline,
    url: siteUrl(pagePath(project.slug)),
    sameAs: [project.website, project.repositoryUrl || project.githubUrl, ...(project.links ?? []).map(({ url }) => url)].filter(Boolean),
    image: projectScreens(project).map((image) => siteUrl(image.url)),
    thumbnailUrl: icon ? siteUrl(icon.url) : undefined,
    applicationCategory: "WebApplication",
    keywords: project.tags.join(", ") || undefined,
    datePublished: project.createdAt,
    dateModified: project.updatedAt,
    creator: owners.map((owner) => ({ "@type": "Person", name: owner.name, url: siteUrl(`/builders/${encodeURIComponent(owner.handle)}`) })),
    interactionStatistic: { "@type": "InteractionCounter", interactionType: "https://schema.org/LikeAction", userInteractionCount: project.votes },
  }).replace(/</g, "\\u003c");
}

export default async function ProjectPage({ params }: Props) {
  const { slug } = await params;
  const project = await getProjectPage(slug);
  return <>
    {project && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(project) }} />}
    <ProjectDetail key={slug} slug={slug} initialProject={project} />
  </>;
}
