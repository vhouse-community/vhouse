import { localePath } from "../../../lib/locale-path";
import { openGraphLocale, type Locale } from "../../../lib/locale";
import { CollectionPage, collectionMetadata } from "../../../components/feature/collection";
import { isCollection } from "../../../lib/collections";
import { getLocale, getTranslator } from "../../../lib/locale-server";
import type { Metadata } from "next";
import { ToolDetail } from "../../../components/feature/tools";
import { getToolPage } from "../../../lib/public-pages";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslator();
  const locale = await getLocale();
  const { slug } = await params;
  const tool = await getToolPage(slug);
  const path = "/tools/" + slug;
  if (!tool && isCollection(path)) return collectionMetadata(path);
  if (!tool) return { title: t("Tool") };
  return { title: tool.name, description: tool.tagline, openGraph: { title: tool.name, description: tool.tagline, locale: openGraphLocale(locale), url: localePath(`/tools/${tool.slug}`, locale) }, twitter: { card: "summary_large_image", title: tool.name, description: tool.tagline } };
}

export default async function ToolEntryPage({ params }: Props) {
  const { slug } = await params;
  const tool = await getToolPage(slug);
  const path = "/tools/" + slug;
  if (!tool && isCollection(path)) return <CollectionPage path={path} />;
  return <ToolDetail slug={slug} key={slug} initialTool={tool} />;
}
