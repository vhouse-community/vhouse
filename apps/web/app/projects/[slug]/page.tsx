import { localePath } from "../../../lib/locale-path";
import { openGraphLocale, type Locale } from "../../../lib/locale";
import { CollectionPage, collectionMetadata } from "../../../components/feature/collection";
import { isCollection } from "../../../lib/collections";
import { getLocale, getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { ProjectDetail } from "../../../components/feature/projects";
import { cupEnabled } from "../../../lib/cup-server";
import { getProjectPage } from "../../../lib/public-pages";
import { siteOrigin, siteUrl } from "../../../lib/site";
import { projectIcon, projectScreens, type Project } from "../../../lib/types";

type Props = { params: Promise<{ slug: string }> };

const pagePath = (slug: string) => `/projects/${encodeURIComponent(slug)}`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const locale = await getLocale();
  const { slug } = await params;
  const project = await getProjectPage(slug);
  const path = "/projects/" + slug;
  if (!project && isCollection(path)) return collectionMetadata(path);
  if (!project) return { title: t("Project") };
  // The share image comes from opengraph-image.tsx in this folder.
  return {
    title: project.name,
    description: project.tagline,
    alternates: { canonical: localePath(pagePath(project.slug), locale) },
    openGraph: { title: project.name, description: project.tagline, locale: openGraphLocale(locale), type: "website", url: localePath(pagePath(project.slug), locale) },
    twitter: { card: "summary_large_image", title: project.name, description: project.tagline },
  };
}

function structuredData(project: Project, locale: Locale) {
  const icon = projectIcon(project);
  const owners = project.owners?.length ? project.owners : [project.maker];
  return JSON.stringify({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: project.name,
    headline: project.tagline,
    description: project.description || project.tagline,
    url: siteUrl(localePath(pagePath(project.slug), locale)),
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

export default async function ProjectPage({ params, searchParams }: Props & { searchParams: Promise<{ cup?: string }> }) {
  const locale = await getLocale();
  const { slug } = await params;
  const project = await getProjectPage(slug);
  const path = "/projects/" + slug;
  if (!project && isCollection(path)) return <CollectionPage path={path} />;
  return <>
    {project && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: structuredData(project, locale) }} />}
    <ProjectDetail cup={(await searchParams).cup === "vibe" && await cupEnabled()} key={slug} slug={slug} initialProject={project} badgeOrigin={process.env.NODE_ENV === "production" ? siteOrigin : undefined} />
  </>;
}
