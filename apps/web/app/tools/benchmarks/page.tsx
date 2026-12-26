import { sectionMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { DirectoryPage } from "../../../components/ai-directory/parts";
import { Logo } from "../../../components/ai-directory/logo";
import directory from "../../../components/ai-directory/directory.module.css";
import Link from "../../../components/ui/locale-link";
import { directoryFormats, one, type SearchParams } from "../../../lib/ai-directory";
import { getLocale, getTranslator } from "../../../lib/locale-server";
import { TerminalCharts } from "./terminal-charts";
import { getBenchmark } from "../../../lib/ai-directory-server";
import { features as fallbackFeatures } from "./results";
import fallbackTerminal from "./terminal.json";
import styles from "./benchmarks.module.css";

const path = "/tools/benchmarks";
const description = "Compare coding agents on terminal tasks and feature work in small codebases.";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/tools/benchmarks");
}

export default async function BenchmarksPage({ searchParams }: { searchParams: SearchParams }) {
  const [params, t, locale] = await Promise.all([searchParams, getTranslator(), getLocale()]);
  const coding = one(params.view) === "features";
  const board = coding
    ? { view: "features" as const, ...await getBenchmark("ccbench", fallbackFeatures) }
    : { view: "terminal" as const, ...await getBenchmark("terminal-bench", fallbackTerminal) };
  const date = board.checkedAt ?? (coding ? "2026-02-12" : "2026-12-26");
  return (
    <DirectoryPage active="benchmarks" title={t("Coding benchmarks")} description={t(description)}>
      <div className={styles.controls}>
        <ul className={directory.segments} aria-label={t("Benchmarks")}>
          <li><Link href={path} scroll={false} aria-current={!coding || undefined}>{t("Terminal tasks")}</Link></li>
          <li><Link href={path + "?view=features"} scroll={false} aria-current={coding || undefined}>{t("Feature work")}</Link></li>
        </ul>
        <div className={styles.source}>
          <a href={coding ? "https://ccbench.org/" : "https://www.tbench.ai/?version=4.1&efforts=all"} target="_blank" rel="noopener noreferrer">
            <bdi>{coding ? "CCBench" : "Terminal-Bench 4.1"}</bdi><ArrowUpRight size={15} aria-hidden />
          </a>
          <time dateTime={date}>{t(board.checkedAt ? "Daily sync · Checked {date}" : "Saved snapshot · {date}", { date: directoryFormats(locale).date(date) })}</time>
        </div>
      </div>
      {board.view === "terminal" ? <TerminalCharts data={board.items} /> : (
        <section className={styles.features}>
          <h2>{t("Feature completion")}</h2>
          <p>{t("CodeCrafters tested each setup on about 180 tasks in private codebases under 10,000 lines. A feature passes when it clears the automated tests.")}</p>
          <ol>
            {board.items.map(row => (
              <li key={row.agent + row.model}>
                <Logo name={row.agent} kind="none" slug="" size="small" />
                <div><strong dir="ltr">{row.agent}</strong><bdi>{row.model}</bdi></div>
                <span className={styles.track} aria-hidden><span style={{ width: row.score + "%" }} /></span>
                <strong dir="ltr">{row.score.toFixed(1)}%</strong>
              </li>
            ))}
          </ol>
          {board.items.length > 1 && <p>{t("{first} scored {points} percentage points above {second}.", {
            first: board.items[0].agent + " · " + board.items[0].model,
            second: board.items[1].agent + " · " + board.items[1].model,
            points: (board.items[0].score - board.items[1].score).toFixed(1),
          })}</p>}
          <p>{t("CCBench reports success only. Its tasks and models differ from Terminal-Bench, so scores cannot be compared across the two tests.")}</p>
        </section>
      )}
    </DirectoryPage>
  );
}
