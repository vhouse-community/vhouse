import { getTranslator } from "../../lib/locale-server";
import Link from "next/link";
import { Brand } from "./brand";
import { SocialLinks } from "./social-links";

export async function SiteFooter() {
  const t = await getTranslator();
  return (
    <footer className="site-footer">
      <div className="shell footer-inner">
        <div><Brand /><p>{t("A community for makers.")}</p></div>
        <nav aria-label={t("Footer links")}>
          <Link href="/projects">{t("Products")}</Link>
          <Link href="/community">{t("Community")}</Link>
          <Link href="/community?tab=help">{t("Help requests")}</Link>
          <Link href="/blog">{t("Blog")}</Link>
          <Link href="/mcp">MCP</Link>
        </nav>
        <SocialLinks variant="compact" label={t("Social links")} />
      </div>
    </footer>
  );
}
