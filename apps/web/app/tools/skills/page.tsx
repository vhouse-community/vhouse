import { directoryMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { ArrowUpRight, Star, TrendingUp } from "lucide-react";
import { Logo } from "../../../components/ai-directory/logo";
import { Chips, DirectoryPage, EmptyResults, Pager, SearchForm, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import styles from "../../../components/ai-directory/directory.module.css";
import { directoryFormats, numeric, one, pageNumber, strings, text, type SearchParams } from "../../../lib/ai-directory";
import { getEntries } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/skills";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  return directoryMetadata(await getLocale(), path, await searchParams);
}

export default async function SkillsPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, locale, params] = await Promise.all([getTranslator(), getLocale(), searchParams]);
  const filters = { q: one(params.q).slice(0, 80), category: one(params.category) };
  const list = await getEntries("skill", { ...filters, page: pageNumber(params.page), limit: 30 });
  const format = directoryFormats(locale);
  return (
    <DirectoryPage active="skills" title={t("Agent skills")} description={t("Open skills that teach coding agents new work, ordered by GitHub stars.")}>
      <SearchForm path={path} query={filters.q} label={t("Search skills by name, author or agent")} keep={{ category: filters.category }} />
      {!list ? <Unavailable retry={path} /> : (
        <>
          <Chips path={path} params={filters} name="category" value={filters.category} all={t("All categories")} label={t("Category")}
            options={list.categories.map((item) => ({ ...item, label: t(item.value) }))} />
          {!list.items.length ? <EmptyResults reset={path} filtered={Boolean(filters.q || filters.category)} /> : (
            <ul className={styles.cards}>
              {list.items.map((skill) => {
                const stars = numeric(skill.data.stars);
                const week = numeric(skill.data.starsThisWeek);
                return (
                  <li key={skill.slug} className={styles.card}>
                    <header>
                      <Logo kind="none" slug={skill.slug} name={skill.name} />
                      <div>
                        <h2 dir="auto"><a href={skill.url} target="_blank" rel="noopener noreferrer">{skill.name}<ArrowUpRight size={14} aria-hidden /></a></h2>
                        <p dir="auto">{text(skill.data.author)}</p>
                      </div>
                    </header>
                    <p dir="auto" lang="en">{skill.tagline}</p>
                    <ul className={styles.tags}>{strings(skill.data.worksWith).slice(0, 4).map((agent) => <li key={agent} dir="ltr">{agent}</li>)}</ul>
                    <footer>
                      {stars !== null && <span title={t("GitHub stars")}><Star size={14} aria-hidden /><bdi dir="ltr">{format.compact(stars)}</bdi></span>}
                      {week !== null && week > 0 && <span data-good><TrendingUp size={14} aria-hidden />{t("{count} this week", { count: format.number(week) })}</span>}
                      <span dir="ltr">{text(skill.data.license)}</span>
                    </footer>
                  </li>
                );
              })}
            </ul>
          )}
          <Pager path={path} params={filters} meta={list.meta} />
        </>
      )}
      <p className={styles.note}>{t("Skills run with your agent's permissions. Read the source before you install one.")}</p>
      <SourceNote ids={["bestofai"]} />
    </DirectoryPage>
  );
}
