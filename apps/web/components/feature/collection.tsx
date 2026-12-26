import { localePath } from "../../lib/locale-path";
import type { Locale } from "../../lib/locale";
import { pageMetadata, preview } from "../../lib/seo";
import { cache } from "react";
import { collections, entries, paths, type Collection } from "../../lib/collections";
import { isCurrentLaunchWeek } from "../../lib/launch-week";
import { getLocale, getTranslator } from "../../lib/locale-server";
import { publicList, publicTools, siteUrl } from "../../lib/site";
import type { Maker, Project } from "../../lib/types";
import Link from "../ui/locale-link";
import { ProjectCard } from "./shared";
import styles from "./feature.module.css";

const russian: Record<Collection, [string, string]> = {
  "/tools/ai": ["ИИ-инструменты для разработчиков", "Найдите помощников для написания кода, ИИ-агентов и инструменты для работы с моделями."],
  "/projects/ai": ["Проекты с ИИ", "Узнайте, какие модели и инструменты используют создатели продуктов с ИИ."],
  "/projects/open-source": ["Проекты с открытым кодом", "Изучайте код, тестируйте проекты и читайте правила участия в репозиториях."],
  "/projects/saas": ["Облачные сервисы и SaaS", "Сравните облачные продукты и сервисы по подписке по задачам и стадии развития."],
  "/projects/mobile": ["Мобильные приложения", "Посмотрите скриншоты приложений и поделитесь впечатлениями с командами."],
  "/builders/frontend": ["Фронтенд-разработчики", "Изучите работы фронтенд-разработчиков и узнайте, кто открыт к сотрудничеству."],
  "/launches/weekly": ["Запуски недели", "Рейтинг по голосам с субботы по пятницу по времени Тегерана. Если запусков нет, показана прошлая неделя."],
};

function labels(path: Collection, locale: Locale) {
  const values = collections[path];
  if (locale === "ru") return russian[path];
  return locale === "fa" ? [values[1], values[3]] : [values[0], values[2]];
}

const load = cache(async (path: Collection) => {
  const locale = await getLocale();
  const [title, description] = labels(path, locale);
  const items = entries(path,
    path.startsWith("/projects/") || path === "/launches/weekly" ? await publicList<Project>(`/projects?locale=${locale}`) : [],
    path === "/tools/ai" ? await publicTools(5) : [],
    path === "/builders/frontend" ? await publicList<Maker>("/makers") : []);
  return { locale, title, description, items };
});

export async function collectionMetadata(path: Collection) {
  const { title, description, items, locale } = await load(path);
  return { ...pageMetadata(locale, path, title, description, path === "/tools/ai" ? preview(locale, "/tools") : undefined), robots: { index: !!items.length, follow: true } };
}

export async function CollectionPage({ path }: { path: Collection }) {
  const { title, description, items, locale } = await load(path);
  const t = await getTranslator();
  const first = items[0];
  const json = { "@context": "https://schema.org", "@type": "ItemList", name: title,
    itemListElement: items.map((item, index) => ({ "@type": "ListItem", position: index + 1, name: item.name, url: siteUrl(localePath(item.href, locale)) })) };
  return <section className={`shell ${styles.page}`}>
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(json).replace(/</g, "\\u003c") }} />
    <header className={styles.heading}><div><h1>{title}</h1><p>{description}</p></div>
      <Link href="/submit" className="button primary">{t("Share a project")}</Link>
    </header>
    {path === "/launches/weekly" && first?.project && !isCurrentLaunchWeek(first.project.createdAt) && <h2>{t("Last week")}</h2>}
    {!items.length && <p>{t("No matching entries yet.")}</p>}
    <div className={styles.cards}>{items.map(item => item.project
      ? <ProjectCard key={item.href} project={item.project} />
      : <Link className={styles.panel} key={item.href} href={item.href}><h2 dir="auto">{item.name}</h2><p dir="auto">{item.text}</p></Link>)}</div>
    <h2>{t("Explore collections")}</h2>
    <nav className={styles.toolbar}>{paths.filter(p => p !== path).map(p => <Link className="button" key={p} href={p}>{labels(p, locale)[0]}</Link>)}</nav>
  </section>;
}
