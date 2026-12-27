import { one, pageNumber, type SearchParams } from "../../lib/ai-directory";
import { directoryMetadata } from "../../lib/seo";
import { getToolsPage } from "../../lib/public-pages";
import { getLocale } from "../../lib/locale-server";
import type { Metadata } from "next";
import { ToolsBoard } from "../../components/feature/tools";
import { Highlights } from "../../components/ai-directory/highlights";
import { getOverview } from "../../lib/ai-directory-server";
import { iranAccessLabels, toolsPath, toolSorts, type ToolSort } from "../../lib/tools";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  return directoryMetadata(await getLocale(), "/tools", await searchParams);
}

export default async function ToolsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const sortValue = one(params.sort);
  const iran = one(params.iran);
  const filters = {
    q: one(params.q).slice(0, 80),
    category: one(params.category),
    feature: one(params.feature),
    pricing: one(params.pricing),
    flag: one(params.flag),
    iran: Object.hasOwn(iranAccessLabels, iran) ? iran : "",
  };
  const sort = Object.hasOwn(toolSorts, sortValue) ? sortValue as ToolSort : "popular";
  const page = pageNumber(params.page);
  const path = toolsPath(filters, sort, page);
  const [initialData, overview] = await Promise.all([getToolsPage(path), getOverview()]);
  return <ToolsBoard key={path} initialData={initialData ?? undefined} counts={overview?.counts}
    highlights={overview && <Highlights overview={overview} />} initial={{ ...filters, sort, page }} />;
}
