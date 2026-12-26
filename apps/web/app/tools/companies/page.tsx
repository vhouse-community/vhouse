import { directoryMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import Link from "../../../components/ui/locale-link";
import { Logo } from "../../../components/ai-directory/logo";
import { Chips, DirectoryPage, EmptyResults, Pager, SearchForm, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import styles from "../../../components/ai-directory/directory.module.css";
import { one, pageNumber, text, type SearchParams } from "../../../lib/ai-directory";
import { getEntries } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/companies";
const labels: Record<string, string> = { "ai-native": "AI-first companies", "ai-adopter": "Companies adding AI" };

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  return directoryMetadata(await getLocale(), path, await searchParams);
}

export default async function CompaniesPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, params] = await Promise.all([getTranslator(), searchParams]);
  const filters = { q: one(params.q).slice(0, 80), category: one(params.category) };
  const list = await getEntries("company", { ...filters, page: pageNumber(params.page), limit: 36 });
  return (
    <DirectoryPage active="companies" title={t("AI companies")} description={t("Who builds the tools and models, where they are based and what else they make.")}>
      <SearchForm path={path} query={filters.q} label={t("Search by company, founder or city")} keep={{ category: filters.category }} />
      {!list ? <Unavailable retry={path} /> : (
        <>
          <Chips path={path} params={filters} name="category" value={filters.category} all={t("All companies")} label={t("Type")}
            options={list.categories.map((item) => ({ ...item, label: t(labels[item.value] ?? item.value) }))} />
          {!list.items.length ? <EmptyResults reset={path} filtered={Boolean(filters.q || filters.category)} /> : (
            <ul className={styles.cards}>
              {list.items.map((company) => (
                <li key={company.slug} className={styles.card}>
                  <header>
                    <Logo kind="company" slug={company.slug} name={company.name} />
                    <div>
                      <h2 dir="auto"><Link href={`${path}/${encodeURIComponent(company.slug)}`}>{company.name}</Link></h2>
                      <p dir="auto">{text(company.data.headquarters)}</p>
                    </div>
                  </header>
                  <p dir="auto" lang="en">{company.tagline}</p>
                  {text(company.data.founded) && <footer><span>{t("Founded {year}", { year: text(company.data.founded) })}</span></footer>}
                </li>
              ))}
            </ul>
          )}
          <Pager path={path} params={filters} meta={list.meta} />
        </>
      )}
      <SourceNote ids={["bestofai"]} />
    </DirectoryPage>
  );
}
