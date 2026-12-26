import type { ReactNode } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, RefreshCw, Search } from "lucide-react";
import Link from "../ui/locale-link";
import { getLocale, getTranslator } from "../../lib/locale-server";
import { localePath } from "../../lib/locale-path";
import { directoryFormats, withQuery, type DirectoryList, type DirectorySource, type DirectoryTool } from "../../lib/ai-directory";
import { getOverview } from "../../lib/ai-directory-server";
import { toolPricing } from "../../lib/tools";
import { Logo } from "./logo";
import { DirectoryNav, type DirectorySection } from "./nav";
import styles from "./directory.module.css";

export async function DirectoryPage({ active, title, description, children }: {
  active: DirectorySection;
  title: string;
  description: string;
  children: ReactNode;
}) {
  const overview = await getOverview();
  return (
    <div className={`shell ${styles.shell}`}>
      <DirectoryNav active={active} counts={overview?.counts} />
      <header className={styles.head}>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      {children}
    </div>
  );
}

export async function SourceNote({ ids, sources }: { ids: string[]; sources?: DirectorySource[] }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const rows = (sources ?? (await getOverview())?.sources ?? []).filter((source) => ids.includes(source.id));
  if (!rows.length) return null;
  const format = directoryFormats(locale);
  return (
    <footer className={styles.sources}>
      <RefreshCw size={14} aria-hidden />
      <ul>
        {rows.map((source) => (
          <li key={source.id}>
            <a href={source.homepage} target="_blank" rel="noopener noreferrer">{source.name}<ArrowUpRight size={12} aria-hidden /></a>
            <span>{t(source.license)}</span>
            {source.lastSuccessAt && <span>{t("checked {when}", { when: format.ago(source.lastSuccessAt) })}</span>}
          </li>
        ))}
      </ul>
    </footer>
  );
}

export async function Unavailable({ retry }: { retry: string }) {
  const t = await getTranslator();
  return (
    <div className={styles.empty} role="alert">
      <h2>{t("This section could not be loaded.")}</h2>
      <p>{t("The directory service did not answer. Try again in a moment.")}</p>
      <Link className="button" href={retry} prefetch={false}>{t("Try again")}</Link>
    </div>
  );
}

export async function EmptyResults({ reset, filtered }: { reset: string; filtered: boolean }) {
  const t = await getTranslator();
  return (
    <div className={styles.empty}>
      <h2>{filtered ? t("Nothing matches this search.") : t("This section is filling up.")}</h2>
      <p>{filtered ? t("Try fewer words or clear the filters.") : t("Data arrives with the first sync, usually within a minute of starting the server.")}</p>
      {filtered && <Link className="button" href={reset}>{t("Clear filters")}</Link>}
    </div>
  );
}

/** A plain GET form, so search works before hydration and every result has a shareable address. */
export async function SearchForm({ path, query, label, keep = {} }: {
  path: string;
  query: string;
  label: string;
  keep?: Record<string, string>;
}) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  return (
    <form className={styles.search} role="search" action={localePath(path, locale)} method="get">
      <Search size={18} aria-hidden />
      <input key={query} type="search" name="q" defaultValue={query} maxLength={80} placeholder={label} aria-label={label} dir="auto" />
      {Object.entries(keep).map(([name, value]) => value ? <input key={name} type="hidden" name={name} value={value} /> : null)}
      <button className="button" type="submit">{t("Search")}</button>
    </form>
  );
}

export async function Chips({ path, params, name, value, options, all, label }: {
  path: string;
  params: Record<string, string>;
  name: string;
  value: string;
  options: Array<{ value: string; label: string; count?: number }>;
  all?: string;
  label: string;
}) {
  const locale = await getLocale();
  const format = directoryFormats(locale);
  const items = all ? [{ value: "", label: all }, ...options] : options;
  return (
    <ul className={styles.chips} aria-label={label}>
      {items.map((option: { value: string; label: string; count?: number }) => (
        <li key={option.value}>
          <Link href={withQuery(path, { ...params, [name]: option.value, page: "" })} aria-current={option.value === value ? "true" : undefined} scroll={false}>
            {option.label}{option.count !== undefined && <small>{format.number(option.count)}</small>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

export async function Pager({ path, params, meta }: { path: string; params: Record<string, string>; meta: DirectoryList["meta"] }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  if (meta.pages <= 1) return null;
  const format = directoryFormats(locale);
  return (
    <nav className={styles.pager} aria-label={t("Pages")}>
      {meta.page > 1
        ? <Link className="button" href={withQuery(path, { ...params, page: meta.page - 1 })} rel="prev"><ChevronLeft size={16} aria-hidden className={styles.flip} />{t("Previous page")}</Link>
        : <span />}
      <span>{t("Page {page} of {pages}", { page: format.number(meta.page), pages: format.number(meta.pages) })}</span>
      {meta.hasMore
        ? <Link className="button" href={withQuery(path, { ...params, page: meta.page + 1 })} rel="next">{t("Next page")}<ChevronRight size={16} aria-hidden className={styles.flip} /></Link>
        : <span />}
    </nav>
  );
}

export async function ToolRows({ tools }: { tools: DirectoryTool[] }) {
  const t = await getTranslator();
  return (
    <ul className={styles.toolRows}>
      {tools.map((tool) => (
        <li key={tool.slug}>
          <Link href={`/tools/${encodeURIComponent(tool.slug)}`}>
            <Logo company={tool.companySlug ?? tool.company} slug={tool.slug} name={tool.name} size="small" />
            <span>
              <strong dir="auto">{tool.name}</strong>
              <small>{t(tool.categoryLabel)}</small>
            </span>
            <em>{tool.availability === "discontinued" ? t("Discontinued") : t((toolPricing as Record<string, string>)[tool.pricing] ?? tool.pricing)}</em>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function Paragraphs({ children }: { children: string }) {
  return children.split(/\n{2,}/).map((part, index) => <p key={index} dir="auto">{part}</p>);
}

export function Facts({ rows }: { rows: Array<[label: string, value: ReactNode] | null | false | "" | 0> }) {
  const shown = rows.filter((row): row is [string, ReactNode] => Boolean(row) && (row as [string, ReactNode])[1] !== "" && (row as [string, ReactNode])[1] !== null);
  if (!shown.length) return null;
  return <dl className={styles.facts}>{shown.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
