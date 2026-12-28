import { sectionMetadata } from "../lib/seo";
import { getLocale, getTranslator } from "../lib/locale-server";
import Link from "../components/ui/locale-link";
import { ArrowRight, ArrowUpRight, HandHelping, MessageCircle, Users } from "lucide-react";
import { HomeCommunity } from "../components/hub/hub";
import { LaunchFeed } from "../components/home/launch-feed";
import { CupBanner } from "../components/home/cup-banner";
import { StageWorld } from "../components/home/stage-world";
import { CommunitySocial } from "../components/home/community-social";
import { stageLabels, type Stage } from "../lib/types";
import styles from "../components/home/home.module.css";

export async function generateMetadata() {
  const metadata = sectionMetadata(await getLocale(), "/");
  // The root page does not inherit the title template from its own segment.
  return { ...metadata, title: `${metadata.title} | vhouse` };
}

const worlds: Stage[] = ["idea", "building", "beta", "live", "growing", "open-source"];

const gatheringPlaces = [
  {
    Icon: MessageCircle,
    title: "What are builders building?",
    label: "Discussions",
    href: "/community",
    accent: "violet",
  },
  {
    Icon: HandHelping,
    title: "Ask the community",
    label: "Help requests",
    href: "/community?tab=help",
    accent: "orange",
  },
  {
    Icon: Users,
    title: "Meet the builders",
    label: "Browse profiles",
    href: "/builders",
    accent: "blue",
  },
] as const;

export default async function Home() {
  const t = await getTranslator();
  return (
    <div className={styles.home}>
      <CupBanner />
      <LaunchFeed />
      <HomeCommunity />
      <section className={`shell ${styles.worlds}`} aria-labelledby="worlds-title">
        <div className={styles.sectionHeading}>
          <h2 id="worlds-title">{t("From idea to launch")}</h2>
          <Link className={styles.sectionLink} href="/community?tab=updates">{t("Post update")} <ArrowUpRight size={16} aria-hidden /></Link>
        </div>
        <div className={styles.worldGrid}>
          {worlds.map((stage) => (
            <Link href={`/projects?stage=${stage}`} key={stage} data-stage={stage} className={styles.world}>
              <StageWorld stage={stage} />
              <div className={styles.worldCaption}>
                <strong>{t(stageLabels[stage])}</strong>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section className={`shell ${styles.gathering}`} aria-label={t("Community")}>
        {gatheringPlaces.map(({ Icon, title, label, href, accent }) => (
          <article className={styles.gatheringItem} key={href} data-accent={accent}>
            <Icon aria-hidden className={styles.gatheringIcon} size={25} strokeWidth={1.6} />
            <h2>{t(title)}</h2>
            <Link className={styles.sectionLink} href={href}>{t(label)} <ArrowRight size={15} aria-hidden /></Link>
          </article>
        ))}
      </section>
      <CommunitySocial />
    </div>
  );
}
