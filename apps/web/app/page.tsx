import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUpRight, HandHelping, MessageCircle, Users } from "lucide-react";
import { Orbit } from "../components/home/orbit";
import { LaunchFeed } from "../components/home/launch-feed";
import { StageWorld } from "../components/home/stage-world";
import { stageLabels, type Stage } from "../lib/types";
import styles from "../components/home/home.module.css";

const worlds: Stage[] = ["idea", "building", "beta", "live", "growing", "open-source"];

const gatheringPlaces = [
  {
    Icon: MessageCircle,
    title: "What are makers building?",
    label: "Discussions",
    href: "/community",
    accent: "violet",
  },
  {
    Icon: HandHelping,
    title: "Ask the community",
    label: "Help requests",
    href: "/help",
    accent: "orange",
  },
  {
    Icon: Users,
    title: "Meet the makers",
    label: "Meet the makers",
    href: "/makers",
    accent: "blue",
  },
] as const;

export default function Home() {
  return (
    <div className={styles.home}>
      <section className={`shell ${styles.hero}`} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}><span aria-hidden /> Iran's independent maker community</p>
          <h1 id="hero-title">Build it. Ship it.<br /><span>Build together.</span></h1>
          <p className={styles.intro}>A community for makers turning ideas into products.</p>
          <div className={styles.heroActions}>
            <Link className={`button primary ${styles.heroButton}`} href="/submit">List a product <ArrowUpRight size={19} aria-hidden /></Link>
            <a className={styles.secondaryLink} href="#launches">This week's launches <ArrowDown size={17} aria-hidden /></a>
          </div>
        </div>
        <div className={styles.heroArt}>
          <Orbit />
        </div>
      </section>
      <LaunchFeed />
      <section className={`shell ${styles.worlds}`} aria-labelledby="worlds-title">
        <div className={styles.sectionHeading}>
          <h2 id="worlds-title">From idea to launch</h2>
          <Link className={styles.sectionLink} href="/community?tab=updates">Post update <ArrowUpRight size={16} aria-hidden /></Link>
        </div>
        <div className={styles.worldGrid}>
          {worlds.map((stage) => (
            <Link href={`/projects?stage=${stage}`} key={stage} data-stage={stage} className={styles.world}>
              <StageWorld stage={stage} />
              <div className={styles.worldCaption}>
                <strong>{stageLabels[stage]}</strong>
                <span lang="en" dir="ltr">{stage}</span>
              </div>
            </Link>
          ))}
        </div>
      </section>
      <section className={`shell ${styles.gathering}`} aria-label="Community">
        {gatheringPlaces.map(({ Icon, title, label, href, accent }) => (
          <article className={styles.gatheringItem} key={href} data-accent={accent}>
            <Icon aria-hidden className={styles.gatheringIcon} size={25} strokeWidth={1.6} />
            <h2>{title}</h2>
            <Link className={styles.sectionLink} href={href}>{label} <ArrowRight size={15} aria-hidden /></Link>
          </article>
        ))}
      </section>
    </div>
  );
}
