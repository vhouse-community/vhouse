import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import Link from "../ui/locale-link";
import { getLocale, getTranslator } from "../../lib/locale-server";
import { directoryFormats, type LeaderboardItem } from "../../lib/ai-directory";
import { Logo } from "./logo";
import styles from "./directory.module.css";

async function Movement({ item }: { item: LeaderboardItem }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const format = directoryFormats(locale);
  if (item.isNew) return <span className={styles.move} data-move="new">{t("New entry")}</span>;
  if (item.change === null) return <span className={styles.move} />;
  if (item.change === 0) return <span className={styles.move} data-move="same"><Minus size={13} aria-hidden /><span className={styles.srOnly}>{t("No change")}</span></span>;
  const up = item.change > 0;
  const count = format.number(Math.abs(item.change));
  return (
    <span className={styles.move} data-move={up ? "up" : "down"}>
      {up ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />}
      <span aria-hidden>{count}</span>
      <span className={styles.srOnly}>{up ? t("Up {count} places", { count }) : t("Down {count} places", { count })}</span>
    </span>
  );
}

export async function Board({ items, compact = false }: { items: LeaderboardItem[]; compact?: boolean }) {
  const [t, locale] = await Promise.all([getTranslator(), getLocale()]);
  const format = directoryFormats(locale);
  return (
    <ol className={compact ? styles.boardCompact : styles.board}>
      {items.map((item) => {
        const row = <>
          <b className={styles.place} data-top={item.rank <= 3 || undefined}>{format.number(item.rank)}</b>
          <Logo company={item.tool?.companySlug ?? item.tool?.company} kind={item.tool ? "tool" : "none"} slug={item.tool?.slug ?? ""} name={item.name} size={compact ? "small" : "medium"} />
          <span className={styles.boardName}>
            <strong dir="auto">{item.name}</strong>
            <small dir="auto">{compact ? (item.tool ? t(item.tool.categoryLabel) : item.badge) : item.tool?.tagline}</small>
          </span>
          {!compact && item.badge && <span className={styles.badge} dir="auto" lang="en">{item.badge}</span>}
          <Movement item={item} />
        </>;
        return (
          <li key={item.rank} value={item.rank}>
            {item.tool ? <Link href={`/tools/${encodeURIComponent(item.tool.slug)}`}>{row}</Link> : <div>{row}</div>}
          </li>
        );
      })}
    </ol>
  );
}
