import type { Metadata } from "next";
import { ArrowUpLeft } from "lucide-react";
import { Page } from "../../components/feature/shared";
import styles from "../../components/feature/feature.module.css";

export const metadata: Metadata = { title: "منابع" };

const directories = [
  { title: "جامعه‌ها و دایرکتوری‌های ایرانی", entries: [
    { name: "لانچ کیوب", url: "https://launchcube.ir/", description: "کشف و معرفی محصولات ایرانی" },
    { name: "لانچینو", url: "https://www.launchinohub.com/", description: "محصولات تازه و سازنده‌های ایرانی" },
    { name: "رواج", url: "https://ravaaj.ir/", description: "معرفی محصول و پیدا کردن همراه" },
    { name: "شبکه استارتاپی", url: "https://startupnetworks.ir/", description: "شبکه‌سازی در جامعه استارتاپی ایران" },
  ] },
  { title: "منتشر کن و بازخورد بگیر", entries: [
    { name: "Indie Hackers", url: "https://www.indiehackers.com/", description: "گفتگو و تجربه‌های سازنده‌های مستقل" },
    { name: "Show HN", url: "https://news.ycombinator.com/show", description: "معرفی پروژه و گرفتن بازخورد فنی" },
    { name: "DevHunt", url: "https://devhunt.org/", description: "معرفی و کشف ابزارهای توسعه‌دهنده‌ها" },
    { name: "GitHub Explore", url: "https://github.com/explore", description: "کشف پروژه‌های متن‌باز" },
  ] },
];

export default function ResourcesPage() {
  return (
    <Page artwork="/sections/resources.webp" title="منابع" description="جاهایی برای کشف پروژه‌ها، گرفتن بازخورد و پیدا کردن آدم‌های هم‌مسیر.">
      {directories.map((directory) => (
        <section key={directory.title} className={styles.resources}>
          <h2 className={styles.subheading}>{directory.title}</h2>
          <div className={styles.cards}>
            {directory.entries.map((entry) => (
              <article key={entry.name} className={styles.row}>
                <a href={entry.url} target="_blank" rel="noopener noreferrer" className={styles.flex}>
                  <h2>{entry.name}</h2>
                  <ArrowUpLeft aria-hidden size={19} />
                </a>
                <p className={styles.meta}>{entry.description}</p>
              </article>
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}
