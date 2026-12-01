import Link from "next/link";
import { ArrowDown, ArrowLeft, ArrowUpLeft, HandHelping, MessageCircle, Users } from "lucide-react";
import { Orbit } from "../components/home/orbit";
import { LaunchFeed } from "../components/home/launch-feed";
import { StageWorld } from "../components/home/stage-world";
import { stageLabels, type Stage } from "../lib/types";
import styles from "../components/home/home.module.css";

const worlds: Stage[] = ["idea", "building", "beta", "live", "growing", "open-source"];

const gatheringPlaces = [
  {
    Icon: MessageCircle,
    title: "بقیه چی می‌سازن؟",
    label: "گفتگوها",
    href: "/community",
    accent: "violet",
  },
  {
    Icon: HandHelping,
    title: "یه دست کمک",
    label: "درخواست‌های کمک",
    href: "/help",
    accent: "orange",
  },
  {
    Icon: Users,
    title: "آدم‌های پشت محصول",
    label: "دیدن سازنده‌ها",
    href: "/makers",
    accent: "blue",
  },
] as const;

export default function Home() {
  return (
    <div className={styles.home}>
      <section className={`shell ${styles.hero}`} aria-labelledby="hero-title">
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}><span aria-hidden /> جامعهٔ مستقل سازنده‌های ایران</p>
          <h1 id="hero-title">بساز. منتشر کن.<br /><span>تنهایی نه.</span></h1>
          <p className={styles.intro}>جایی برای آدم‌هایی که ایده‌هاشون رو به محصول تبدیل می‌کنن.</p>
          <div className={styles.heroActions}>
            <Link className={`button primary ${styles.heroButton}`} href="/submit">معرفی محصول <ArrowUpLeft size={19} aria-hidden /></Link>
            <a className={styles.secondaryLink} href="#launches">تازه‌های این هفته <ArrowDown size={17} aria-hidden /></a>
          </div>
        </div>
        <div className={styles.heroArt}>
          <Orbit />
        </div>
      </section>
      <LaunchFeed />
      <section className={`shell ${styles.worlds}`} aria-labelledby="worlds-title">
        <div className={styles.sectionHeading}>
          <h2 id="worlds-title">از ایده تا محصول</h2>
          <Link className={styles.sectionLink} href="/community?tab=updates">ثبت پیشرفت <ArrowUpLeft size={16} aria-hidden /></Link>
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
      <section className={`shell ${styles.gathering}`} aria-label="جامعه">
        {gatheringPlaces.map(({ Icon, title, label, href, accent }) => (
          <article className={styles.gatheringItem} key={href} data-accent={accent}>
            <Icon aria-hidden className={styles.gatheringIcon} size={25} strokeWidth={1.6} />
            <h2>{title}</h2>
            <Link className={styles.sectionLink} href={href}>{label} <ArrowLeft size={15} aria-hidden /></Link>
          </article>
        ))}
      </section>
    </div>
  );
}
