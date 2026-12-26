import { sectionMetadata } from "../../../lib/seo";
import type { Metadata } from "next";
import { Board } from "../../../components/ai-directory/board";
import { Chips, DirectoryPage, EmptyResults, SourceNote, Unavailable } from "../../../components/ai-directory/parts";
import styles from "../../../components/ai-directory/directory.module.css";
import { directoryFormats, one, type SearchParams } from "../../../lib/ai-directory";
import { getLeaderboard } from "../../../lib/ai-directory-server";
import { getLocale, getTranslator } from "../../../lib/locale-server";

const path = "/tools/leaderboard";

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/tools/leaderboard");
}

export default async function LeaderboardPage({ searchParams }: { searchParams: SearchParams }) {
  const [t, locale, params] = await Promise.all([getTranslator(), getLocale(), searchParams]);
  const board = await getLeaderboard(one(params.month));
  const format = directoryFormats(locale);
  const latest = board?.months[0];
  return (
    <DirectoryPage active="leaderboard" title={t("AI tool ranking")} description={t("The leading AI tools each month, with every move since the month before.")}>
      {!board ? <Unavailable retry={path} /> : !board.month ? <EmptyResults reset={path} filtered={false} /> : (
        <>
          <Chips path={path} params={{}} name="month" label={t("Month")} value={board.month === latest ? "" : board.month}
            options={board.months.map((month) => ({ value: month === latest ? "" : month, label: format.month(month) }))} />
          <Board items={board.items} />
          <p className={styles.note}>{t("This is an editorial ranking published by Best of AI. It does not count votes on this site.")}</p>
        </>
      )}
      <SourceNote ids={["bestofai"]} />
    </DirectoryPage>
  );
}
