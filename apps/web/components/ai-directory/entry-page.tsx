import { pageMetadata } from "../../lib/seo";
import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import Link from "../ui/locale-link";
import { Back } from "../feature/shared";
import { getLocale, getTranslator } from "../../lib/locale-server";
import { directoryFormats, numeric, strings, technicalLabel, text, tokenPrice, weightLabel, type DirectoryEntry } from "../../lib/ai-directory";
import { getEntry } from "../../lib/ai-directory-server";
import { Logo } from "./logo";
import { DirectoryNav } from "./nav";
import { Facts, Paragraphs, SourceNote, ToolRows, Unavailable } from "./parts";
import styles from "./directory.module.css";

type Kind = "model" | "company" | "hardware";
const sections = {
  model: { path: "/tools/models", back: "All models", nav: "models" },
  company: { path: "/tools/companies", back: "All companies", nav: "companies" },
  hardware: { path: "/tools/hardware", back: "All hardware", nav: "hardware" },
} as const;

export async function entryMetadata(kind: Kind, slug: string): Promise<Metadata> {
  const entry = await getEntry(kind, slug);
  return entry ? pageMetadata(await getLocale(), `${sections[kind].path}/${encodeURIComponent(entry.slug)}`, entry.name, entry.tagline) : {};
}

async function EntryLinks({ id, title, path, items }: { id: string; title: string; path: string; items: DirectoryEntry[] }) {
  const t = await getTranslator();
  if (!items.length) return null;
  return (
    <section className={styles.section} aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      <ul className={styles.links}>
        {items.map((item) => (
          <li key={item.slug}><Link href={`${path}/${encodeURIComponent(item.slug)}`}><strong dir="auto">{item.name}</strong><small>{t(item.category)}</small></Link></li>
        ))}
      </ul>
    </section>
  );
}

export async function EntryPage({ kind, slug }: { kind: Kind; slug: string }) {
  const [t, locale, entry] = await Promise.all([getTranslator(), getLocale(), getEntry(kind, slug)]);
  const section = sections[kind];
  const format = directoryFormats(locale);
  if (!entry) return <div className={`shell ${styles.shell}`}><Unavailable retry={`${section.path}/${encodeURIComponent(slug)}`} /></div>;
  const { data, related } = entry;
  const companyName = text(data.companyName);
  const maker = companyName && (related.company
    ? <Link href={`/tools/companies/${encodeURIComponent(related.company.slug)}`}>{companyName}</Link>
    : <bdi>{companyName}</bdi>);
  const ltr = (value: string) => value ? <bdi dir="ltr">{value}</bdi> : "";
  const join = (values: string[]) => values.join(locale === "fa" ? "، " : ", ");
  const unit = (value: unknown, suffix: string) => numeric(value) === null ? "" : ltr(`${new Intl.NumberFormat("en-US").format(value as number)} ${suffix}`);
  const date = text(data.releaseDate) ? format.date(entry.publishedAt) : "";
  const context = numeric(data.context);

  return (
    <div className={`shell ${styles.shell}`}>
      <DirectoryNav active={section.nav} />
      <article className={styles.entry}>
        <Back href={section.path}>{t(section.back)}</Back>
        <header className={styles.entryHead}>
          <Logo kind={kind === "company" || related.company ? "company" : "none"} slug={kind === "company" ? entry.slug : related.company?.slug ?? ""}
            name={kind === "company" ? entry.name : companyName || entry.name} size="large" />
          <div>
            <h1 dir="auto">{entry.name}</h1>
            <p dir="auto" lang="en">{entry.tagline}</p>
          </div>
          {entry.url && <a className="button primary" href={entry.url} target="_blank" rel="noopener noreferrer">{kind === "company" ? t("Visit website") : t("Official page")}<ArrowUpRight size={16} aria-hidden /></a>}
        </header>
        {kind === "model" && <Facts rows={[
          [t("Maker"), maker], [t("Type"), t(entry.category)], [t("Released"), date],
          [t("Context"), context ? ltr(`${format.compact(context)} tokens`) : ""], [t("Parameters"), ltr(text(data.params))],
          [t("Input / output, per 1M tokens"), ltr(tokenPrice(data, t, format.dollars))],
          [t("Weights"), t(weightLabel(data))], [t("License"), ltr(text(data.license))],
          [t("Works with"), join(strings(data.modality).map((item) => t(technicalLabel(item))))], [t("Runs on a home computer"), data.runsAtHome === true ? t("Yes") : t("No")],
          [t("Available through"), ltr(strings(data.platforms).join(", "))],
        ]} />}
        {kind === "company" && <Facts rows={[
          [t("Founded"), ltr(text(data.founded))], [t("Headquarters"), <bdi key="hq">{text(data.headquarters) || "—"}</bdi>],
          [t("Founders"), strings(data.founders).length ? <bdi key="founders">{strings(data.founders).join(", ")}</bdi> : ""],
          [t("Focus"), data.aiNative === true ? t("AI from the start") : t("Added AI to existing products")],
        ]} />}
        {kind === "hardware" && <Facts rows={[
          [t("Maker"), maker], [t("Type"), t(entry.category)], [t("Architecture"), ltr(text(data.architecture))], [t("Process"), ltr(text(data.process))],
          [t("Memory"), numeric(data.memoryGb) === null ? "" : ltr(`${data.memoryGb} GB ${text(data.memoryType)}`.trim())],
          [t("Bandwidth"), unit(data.bandwidthGbps, "GB/s")], [t("Power"), unit(data.watts, "W")], [t("Compute, FP32"), unit(data.teraflops, "TFLOPS")],
          [t("Interface"), ltr(text(data.interface))], [t("Launch price"), numeric(data.priceUsd) === null ? "" : ltr(format.dollars(data.priceUsd as number))], [t("Released"), date],
        ]} />}
        <section className={styles.section} aria-labelledby="entry-about">
          <h2 id="entry-about">{t("About")}</h2>
          <div className={styles.prose} lang="en"><Paragraphs>{entry.description}</Paragraphs></div>
        </section>
        {related.tools.length > 0 && (
          <section className={styles.section} aria-labelledby="entry-tools">
            <h2 id="entry-tools">{t("Tools by {name}", { name: companyName || entry.name })}</h2>
            <ToolRows tools={related.tools} />
          </section>
        )}
        <EntryLinks id="entry-models" title={t("Models by {name}", { name: companyName || entry.name })} path="/tools/models" items={related.models} />
        <EntryLinks id="entry-hardware" title={t("Hardware by {name}", { name: companyName || entry.name })} path="/tools/hardware" items={related.hardware} />
        <SourceNote ids={["bestofai"]} />
      </article>
    </div>
  );
}
