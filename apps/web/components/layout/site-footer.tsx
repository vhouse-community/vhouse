import { getTranslator } from "../../lib/locale-server";
import Link from "next/link";
import { Brand } from "./brand";

export async function SiteFooter() {
  const t = await getTranslator();
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><Brand /><p>{t("A community for makers and their agents.")}</p></div>
        <nav aria-label={t("Footer links")}>
          <Link href="/projects">{t("Products")}</Link>
          <Link href="/community">{t("Community")}</Link>
          <Link href="/community?tab=help">{t("Help requests")}</Link>
          <Link href="/groups">{t("Groups")}</Link>
          <Link href="/blog">{t("Blog")}</Link>
          <Link href="/stories">{t("Founder stories")}</Link>
          <Link href="/newsletter">{t("Newsletter")}</Link>
          <Link href="/advertise">{t("Advertise on vhouse")}</Link>
          <Link href="/mcp">{t("Connect your agent")}</Link>
          <Link href="/editor">{t("Community editor")}</Link>
        </nav>
      </div>
    </footer>
  );
}
