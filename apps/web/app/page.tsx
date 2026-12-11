import { getTranslator } from "../lib/locale-server";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, HandHelping, MessageCircle, Users } from "lucide-react";
import { HomeCommunity } from "../components/hub/hub";
import { Orbit } from "../components/home/orbit";
import { LaunchFeed } from "../components/home/launch-feed";
import { StageWorld } from "../components/home/stage-world";
import { CommunitySocial } from "../components/home/community-social";
import { SocialLinks } from "../components/layout/social-links";
import { stageLabels, type Stage } from "../lib/types";
import styles from "../components/home/home.module.css";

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
      <section className={`shell ${styles.hero}`} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <h1 id="hero-title">
            {t("Build it. Ship it.")}
            <span className={styles.heroTyping}><span>{t("Build together.")}</span></span>
          </h1>
          <p className={styles.intro}>{t("A community for independent makers in Iran.")}</p>
          <div className={styles.heroActions}>
            <Link className={`button primary ${styles.heroButton}`} href="/submit">{t("List a product")} <ArrowUpRight size={19} aria-hidden /></Link>
            <Link className={`button ${styles.agentHeroButton}`} href="/mcp">MCP</Link>
          </div>
          <SocialLinks variant="hero" label={t("Social links")} telegramAction={t("Join the Telegram group now")} />
          <a className={styles.heroLaunchLink} href="#launches">{t("This week's launches")} <ArrowDown size={16} aria-hidden /></a>
        </div>
        <div className={styles.heroArt}>
          <Orbit />
        </div>
      </section>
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
