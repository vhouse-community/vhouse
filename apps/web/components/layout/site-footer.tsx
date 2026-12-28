import { telegramGroupUrl } from "../../lib/community-links";
import { getTranslator } from "../../lib/locale-server";
import Link from "../ui/locale-link";
import { Brand } from "./brand";
import { SocialLinks } from "./social-links";
import { HandHeartIcon, RocketLaunchIcon, SparkleIcon, TelegramLogoIcon } from "@phosphor-icons/react/dist/ssr";
import styles from "./footer-cta.module.css";

export async function SiteFooter() {
  const t = await getTranslator();
  return (
    <footer className="site-footer">
      <section className={`shell ${styles.cta}`} aria-labelledby="footer-cta-title">
        <svg className={styles.rings} viewBox="0 0 400 400" aria-hidden="true"><circle cx="200" cy="200" r="190" /><circle cx="200" cy="200" r="140" /><circle cx="200" cy="200" r="90" /></svg>
        <span className={styles.eyebrow}><SparkleIcon size={14} weight="fill" aria-hidden />{t("Made by makers")}</span>
        <h2 id="footer-cta-title">{t("Got an idea? Let's ship it together.")}</h2>
        <p>{t("Show what you're building, find testers and teammates, and get help from makers who have been there.")}</p>
        <div className={styles.actions}>
          <Link className="button primary" href="/submit"><RocketLaunchIcon size={19} weight="fill" aria-hidden />{t("Launch your project")}</Link>
          <Link className="button" href="/community?tab=help"><HandHeartIcon size={19} weight="bold" aria-hidden />{t("Ask for help")}</Link>
          <a className="button" href={telegramGroupUrl} target="_blank" rel="noopener noreferrer"><TelegramLogoIcon size={19} weight="fill" aria-hidden />Telegram</a>
        </div>
      </section>
      <div className="shell footer-inner">
        <div><Brand /><p>{t("A community for makers.")}</p></div>
        <nav aria-label={t("Footer links")}>
          <Link href="/projects">{t("Products")}</Link>
          <Link href="/launches/weekly">{t("This week in projects")}</Link>
          <Link href="/community">{t("Community")}</Link>
          <Link href="/community?tab=help">{t("Help requests")}</Link>
          <Link href="/blog">{t("Blog")}</Link>
          <Link href="/deployments">{t("Deployments")}</Link>
          <Link href="/mcp">MCP</Link>
          <Link href="/docs">{t("Documentation")}</Link>
        </nav>
        <SocialLinks variant="compact" label={t("Social links")} />
      </div>
    </footer>
  );
}
