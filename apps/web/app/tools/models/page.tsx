import type { Metadata } from "next";
import { ArrowUpRight, Download, Heart } from "lucide-react";
import Link from "../../../components/ui/locale-link";
import { Chips, DirectoryPage, EmptyResults, Pager, SearchForm, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import { Logo } from "../../../components/ai-directory/logo";
import { ModelGroups } from "../../../components/ai-directory/model-groups";
import styles from "../../../components/ai-directory/directory.module.css";
import { directoryFormats, numeric, one, pageNumber, strings, technicalLabel, text, tokenPrice, weightLabel, type DirectoryEntry, type EntryKind, type SearchParams } from "../../../lib/ai-directory";
import { getEntries } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/models";
const views = {
  catalog: { kind: "model", label: "Model catalog", source: "bestofai", search: "Search by model, maker or license" },
  prices: { kind: "api-model", label: "Live API prices", source: "openrouter", search: "Search API models" },
  trending: { kind: "open-model", label: "Trending open models", source: "huggingface", search: "Search trending models" },
} as const satisfies Record<string, { kind: EntryKind; label: string; source: string; search: string }>;
type View = keyof typeof views;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("AI models"), description: t("Find models by license, weight availability and task. Compare context windows and API prices.") };
}

export default async function ModelsPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, locale, params] = await Promise.all([getTranslator(), getLocale(), searchParams]);
  const requested = one(params.view);
  const view: View = Object.hasOwn(views, requested) ? requested as View : "catalog";
  const current = views[view];
  const filters = { view: view === "catalog" ? "" : view, q: one(params.q).slice(0, 80), category: one(params.category), group: one(params.group).slice(0, 32) };
  const list = await getEntries(current.kind, { q: filters.q, category: filters.category, group: filters.group, page: pageNumber(params.page), limit: 40 });
  const format = directoryFormats(locale);
  const reset = view === "catalog" ? path : `${path}?view=${view}`;
  const priceLabels: Record<string, string> = { free: "Free", paid: "Paid", variable: "Variable price" };

  const context = (item: DirectoryEntry) => {
    const tokens = numeric(item.data.context);
    return tokens ? format.compact(tokens) : "—";
  };

  return (
    <DirectoryPage active="models" title={t("AI models")} description={t("Find models by license, weight availability and task. Compare context windows and API prices.")}>
      <ul className={styles.segments} aria-label={t("Model lists")}>
        {(Object.keys(views) as View[]).map((key) => (
          <li key={key}><Link href={key === "catalog" ? path : `${path}?view=${key}`} aria-current={key === view ? "true" : undefined} scroll={false}>{t(views[key].label)}</Link></li>
        ))}
      </ul>
      <SearchForm path={path} query={filters.q} label={t(current.search)} keep={{ view: filters.view, category: filters.category, group: filters.group }} />
      {!list ? <Unavailable retry={reset} /> : (
        <>
          {list.groups && (list.groups.all > 0 || filters.group) && (
            <ModelGroups counts={list.groups} value={filters.group} filters={filters} />
          )}
          {view !== "prices" && list.groups?.["open-source"] ? <p className={styles.modelHint}>
            {t(view === "catalog" ? "Open-source license includes open weights with licenses such as MIT or Apache 2.0. Other open weights may have usage restrictions." : "License categories use the tags published on Hugging Face. Check each model’s terms before use.")}
          </p> : null}
          <Chips path={path} params={filters} name="category" value={filters.category} all={t("All types")} label={t("Type")}
            options={list.categories.map((item) => ({ ...item, label: t(view === "prices" ? priceLabels[item.value] ?? item.value : view === "trending" ? technicalLabel(item.value) : item.value) }))} />
          {!list.items.length ? <EmptyResults reset={reset} filtered={Boolean(filters.q || filters.category || filters.group)} /> : (
            <div className={styles.tableWrap}>
              <table className={`${styles.table} ${styles.modelTable}`}>
                <thead><tr>
                  <th scope="col">{t("Name")}</th>
                  {view === "trending" ? <>
                    <th scope="col">{t("Type")}</th><th scope="col">{t("Downloads")}</th><th scope="col">{t("Likes")}</th><th scope="col">{t("License")}</th>
                  </> : <>
                    {view === "catalog" && <th scope="col">{t("Type")}</th>}
                    <th scope="col">{t("Context")}</th><th scope="col">{t("Input / output, per 1M tokens")}</th>
                    <th scope="col">{view === "catalog" ? t("Weights and license") : t("Weights")}</th>{view === "prices" && <th scope="col">{t("Accepts")}</th>}
                  </>}
                  <th scope="col">{t("Released")}</th>
                </tr></thead>
                <tbody>
                  {list.items.map((item) => (
                    <tr key={item.slug}>
                      <th scope="row">
                        <div className={styles.modelTitle}>
                          <Logo name={text(item.data.companyName) || item.company || item.name} kind="none" slug="" size="small" />
                          <span>
                            {view === "catalog"
                              ? <Link href={`${path}/${encodeURIComponent(item.slug)}`} dir="auto">{item.name}</Link>
                              : <a href={item.url} target="_blank" rel="noopener noreferrer" dir="ltr">{item.name}<ArrowUpRight size={13} aria-hidden /></a>}
                            <small dir="auto">{text(item.data.companyName) || item.company}</small>
                          </span>
                        </div>
                      </th>
                      {view === "trending" ? <>
                        <td data-label={t("Type")}>{item.category ? t(technicalLabel(item.category)) : "—"}</td>
                        <td data-label={t("Downloads")}><span className={styles.metric}><Download size={13} aria-hidden /><bdi dir="ltr">{format.compact(numeric(item.data.downloads) ?? 0)}</bdi></span></td>
                        <td data-label={t("Likes")}><span className={styles.metric}><Heart size={13} aria-hidden /><bdi dir="ltr">{format.compact(numeric(item.data.likes) ?? 0)}</bdi></span></td>
                        <td data-label={t("License")}><bdi dir="ltr">{text(item.data.license) || "—"}</bdi></td>
                      </> : <>
                        {view === "catalog" && <td data-label={t("Type")}>{t(item.category)}</td>}
                        <td data-label={t("Context")}><bdi dir="ltr">{context(item)}</bdi></td>
                        <td data-label={t("Price")}><bdi dir="ltr">{tokenPrice(item.data, t, format.dollars) || "—"}</bdi></td>
                        <td data-label={view === "catalog" ? t("Weights and license") : t("Weights")}>
                          <span className={styles.weights} data-open={item.data.openWeight === true || undefined}>{t(weightLabel(item.data))}</span>
                          {view === "catalog" && text(item.data.license) && <small dir="ltr">{text(item.data.license)}</small>}
                        </td>
                        {view === "prices" && <td data-label={t("Accepts")}>{strings(item.data.input).map((kind) => t(technicalLabel(kind))).join(locale === "fa" ? "، " : ", ")}</td>}
                      </>}
                      <td data-label={t("Released")}>{format.date(item.publishedAt) || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pager path={path} params={filters} meta={list.meta} />
        </>
      )}
      {view === "prices" && <p className={styles.note}>{t("Prices are what OpenRouter charges. Buying directly from the maker can cost more or less.")}</p>}
      <SourceNote ids={[current.source]} />
    </DirectoryPage>
  );
}
