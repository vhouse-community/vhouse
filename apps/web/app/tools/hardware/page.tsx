import { directoryMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import Link from "../../../components/ui/locale-link";
import { Chips, DirectoryPage, EmptyResults, Pager, SearchForm, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import styles from "../../../components/ai-directory/directory.module.css";
import { directoryFormats, numeric, one, pageNumber, text, type SearchParams } from "../../../lib/ai-directory";
import { getEntries } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/hardware";

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  return directoryMetadata(await getLocale(), path, await searchParams);
}

export default async function HardwarePage({ searchParams }: { searchParams: SearchParams }) {
  const [t, locale, params] = await Promise.all([getTranslator(), getLocale(), searchParams]);
  const filters = { q: one(params.q).slice(0, 80), category: one(params.category) };
  const list = await getEntries("hardware", { ...filters, page: pageNumber(params.page), limit: 40 });
  const format = directoryFormats(locale);
  const unit = (value: unknown, suffix: string) => numeric(value) === null ? "—" : `${new Intl.NumberFormat("en-US").format(value as number)} ${suffix}`;
  return (
    <DirectoryPage active="hardware" title={t("AI hardware")} description={t("Memory, bandwidth, power and launch price of the chips that run AI models.")}>
      <SearchForm path={path} query={filters.q} label={t("Search by chip, maker or architecture")} keep={{ category: filters.category }} />
      {!list ? <Unavailable retry={path} /> : (
        <>
          <Chips path={path} params={filters} name="category" value={filters.category} all={t("All hardware")} label={t("Type")}
            options={list.categories.map((item) => ({ ...item, label: t(item.value) }))} />
          {!list.items.length ? <EmptyResults reset={path} filtered={Boolean(filters.q || filters.category)} /> : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead><tr>
                  <th scope="col">{t("Name")}</th><th scope="col">{t("Memory")}</th><th scope="col">{t("Bandwidth")}</th>
                  <th scope="col">{t("Power")}</th><th scope="col">{t("Launch price")}</th><th scope="col">{t("Released")}</th>
                </tr></thead>
                <tbody>
                  {list.items.map((item) => (
                    <tr key={item.slug}>
                      <th scope="row">
                        <Link href={`${path}/${encodeURIComponent(item.slug)}`} dir="auto">{item.name}</Link>
                        <small dir="auto">{text(item.data.companyName)}</small>
                      </th>
                      <td data-label={t("Memory")}><bdi dir="ltr">{unit(item.data.memoryGb, "GB")}</bdi></td>
                      <td data-label={t("Bandwidth")}><bdi dir="ltr">{unit(item.data.bandwidthGbps, "GB/s")}</bdi></td>
                      <td data-label={t("Power")}><bdi dir="ltr">{unit(item.data.watts, "W")}</bdi></td>
                      <td data-label={t("Launch price")}><bdi dir="ltr">{numeric(item.data.priceUsd) === null ? "—" : format.dollars(item.data.priceUsd as number)}</bdi></td>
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
      <SourceNote ids={["bestofai"]} />
    </DirectoryPage>
  );
}
