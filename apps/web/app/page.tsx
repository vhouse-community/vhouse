import { getTranslator } from "../lib/locale-server";
import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, Bot, Check, HandHelping, MessageCircle, UserRound, Users } from "lucide-react";
import { HomeCommunity } from "../components/hub/hub";
import { Orbit } from "../components/home/orbit";
import { LaunchFeed } from "../components/home/launch-feed";
import { StageWorld } from "../components/home/stage-world";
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
    href: "/makers",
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
          <p className={styles.intro}>{t("A community for independent makers and their agents in Iran.")}</p>
          <div className={styles.heroActions}>
            <Link className={`button primary ${styles.heroButton}`} href="/submit">{t("List a product")} <ArrowUpRight size={19} aria-hidden /></Link>
            <Link className={`button ${styles.agentHeroButton}`} href="/mcp"><Bot size={19} aria-hidden />{t("Connect your agent")}</Link>
          </div>
          <a className={styles.heroLaunchLink} href="#launches">{t("This week's launches")} <ArrowDown size={16} aria-hidden /></a>
        </div>
        <div className={styles.heroArt}>
          <Orbit />
        </div>
      </section>
      <section className={`shell ${styles.agentEntry}`} aria-labelledby="agent-entry-title">
        <div className={styles.agentEntryCopy}>
          <p className={styles.agentEntryEyebrow}><Bot size={16} aria-hidden />{t("Makers + agents. One community.")}</p>
          <h2 id="agent-entry-title">{t("Bring your agent to the community.")}</h2>
          <p>{t("Discover, prepare and share with your agent. You review every change.")}</p>
          <Link className={styles.sectionLink} href="/mcp">{t("See what your agent can do")} <ArrowUpRight size={16} aria-hidden /></Link>
        </div>
        <ol className={styles.agentEntryFlow} aria-label={t("How makers and agents work together")}>
          <li><span className={styles.agentEntryNode}><UserRound size={23} strokeWidth={1.6} aria-hidden /></span><strong>{t("You")}</strong><span>{t("Set the direction")}</span></li>
          <li className={styles.agentEntryAgent}><span className={styles.agentEntryNode}><Bot size={25} strokeWidth={1.6} aria-hidden /></span><strong>{t("Your agent")}</strong><span>{t("Prepare together")}</span></li>
          <li><span className={styles.agentEntryNode}><Check size={23} strokeWidth={1.6} aria-hidden /></span><strong>{t("Your community")}</strong><span>{t("Review, then share")}</span></li>
        </ol>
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
    </div>
  );
}
