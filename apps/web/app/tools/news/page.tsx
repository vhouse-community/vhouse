import { directoryMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { NewsList } from "../../../components/ai-directory/news";
import { Chips, DirectoryPage, EmptyResults, Pager, SearchForm, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import { one, pageNumber, type SearchParams } from "../../../lib/ai-directory";
import { getEntries } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/news";
const publishers: Record<string, string> = {
  openai: "OpenAI", "google-ai": "Google AI", deepmind: "Google DeepMind", huggingface: "Hugging Face", hackernews: "Hacker News",
};

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  return directoryMetadata(await getLocale(), path, await searchParams);
}

export default async function NewsPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, params] = await Promise.all([getTranslator(), searchParams]);
  const filters = { q: one(params.q).slice(0, 80), category: one(params.category) };
  const list = await getEntries("news", { ...filters, page: pageNumber(params.page), limit: 40 });
  return (
    <DirectoryPage active="news" title={t("AI news")} description={t("Headlines from AI labs and Hacker News, refreshed every hour. Links open the original page.")}>
      <SearchForm path={path} query={filters.q} label={t("Search headlines")} keep={{ category: filters.category }} />
      {!list ? <Unavailable retry={path} /> : (
        <>
          <Chips path={path} params={filters} name="category" value={filters.category} all={t("All sources")} label={t("Source")}
            options={list.categories.map((item) => ({ ...item, label: publishers[item.value] ?? item.value }))} />
          {list.items.length ? <NewsList items={list.items} /> : <EmptyResults reset={path} filtered={Boolean(filters.q || filters.category)} />}
          <Pager path={path} params={filters} meta={list.meta} />
        </>
      )}
      <SourceNote ids={["news"]} />
    </DirectoryPage>
  );
}
