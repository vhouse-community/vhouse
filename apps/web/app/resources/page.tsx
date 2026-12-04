import { getTranslator } from "../../lib/locale-server";
import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { Page } from "../../components/feature/shared";
import styles from "../../components/feature/feature.module.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t("Resources") };
}

const directories = [
  { title: "Iranian communities and directories", entries: [
    { name: "LaunchCube", url: "https://launchcube.ir/", description: "Discover and launch Iranian products" },
    { name: "Launchino", url: "https://www.launchinohub.com/", description: "New projects and builders in Iran" },
    { name: "Ravaaj", url: "https://ravaaj.ir/", description: "Launch your product and find collaborators" },
    { name: "Startup Network", url: "https://startupnetworks.ir/", description: "Meet people in Iran's startup community" },
  ] },
  { title: "Launch and get feedback", entries: [
    { name: "Indie Hackers", url: "https://www.indiehackers.com/", description: "Conversations with independent builders" },
    { name: "Show HN", url: "https://news.ycombinator.com/show", description: "Share a project and get technical feedback" },
    { name: "DevHunt", url: "https://devhunt.org/", description: "Discover and share developer tools" },
    { name: "GitHub Explore", url: "https://github.com/explore", description: "Discover open-source projects" },
  ] },
];

export default async function ResourcesPage() {
  const t = await getTranslator();
  return (
    <Page artwork="/sections/resources-v2.webp" title={t("Resources")} description={t("Discover projects, get feedback, and meet other builders.")}>
      {directories.map((directory) => (
        <section key={directory.title} className={styles.resources}>
          <h2 className={styles.subheading}>{t(directory.title)}</h2>
          <div className={styles.cards}>
            {directory.entries.map((entry) => (
              <article key={entry.name} className={styles.row}>
                <a href={entry.url} target="_blank" rel="noopener noreferrer" className={styles.flex}>
                  <h2>{entry.name}</h2>
                  <ArrowUpRight aria-hidden size={19} />
                </a>
                <p className={styles.meta}>{t(entry.description)}</p>
              </article>
            ))}
          </div>
        </section>
      ))}
    </Page>
  );
}
