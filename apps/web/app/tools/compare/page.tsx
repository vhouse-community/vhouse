import { sectionMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { getLocale } from "../../../lib/locale-server";
import { ToolCompare } from "../../../components/feature/tools";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/tools/compare");
}

type Props = { searchParams: Promise<{ slugs?: string | string[] }> };

export default async function ToolComparePage({ searchParams }: Props) {
  const { slugs } = await searchParams;
  const raw = Array.isArray(slugs) ? slugs.join(",") : slugs ?? "";
  return <ToolCompare slugs={raw.split(",").map((slug) => slug.trim()).filter(Boolean)} />;
}
