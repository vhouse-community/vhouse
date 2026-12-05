"use client";

import { useTranslator } from "../ui/locale-provider";
import { ArrowUpRight, Bot, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { ThemeSwitcher } from "./theme-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { Brand } from "./brand";
import { CommandSearch } from "./command-search";
import { MobileNavigation } from "./mobile-navigation";

const links = [
  ["/projects", "Products"],
  ["/community", "Community"],
  ["/makers", "Builders"],
  ["/blog", "Blog"],
];

export function SiteHeader() {
  const t = useTranslator();
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>(null);
  const [search, setSearch] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const accountHref = maker ? "/profile" : "/login";
  const accountLabel = maker ? t("Profile") : t("Sign in");
  const navigation = links.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href ? "page" : path.startsWith(`${href}/`) ? "location" : undefined}>{t(label)}</Link>
  ));

  useEffect(() => {
    function refresh() {
      api<Maker | null>("/auth/me").then(setMaker).catch(() => setMaker(null));
    }
    refresh();
    window.addEventListener("vhouse:session", refresh);
    return () => window.removeEventListener("vhouse:session", refresh);
  }, []);

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearch(true);
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <Brand />
          <nav aria-label={t("Main navigation")} className="site-nav">
            {navigation}
            <Link className="header-agent-link" href="/mcp" aria-current={path === "/mcp" ? "page" : path.startsWith("/mcp/") ? "location" : undefined}>
              <Bot size={17} aria-hidden /><span>{t("Connect your agent")}</span>
            </Link>
          </nav>
          <div className="header-actions">
            <div className="header-tools">
              <button ref={searchTrigger} className="icon-button search-trigger" type="button" aria-label={t("Search")} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
                <Search size={17} aria-hidden />
              </button>
              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
            <Link className="account-link" href={accountHref} aria-current={path === accountHref ? "page" : undefined}>{accountLabel}</Link>
            <Link className="button primary header-submit" href="/submit" aria-label={t("List a product")}><span className="header-submit-full">{t("List a product")}</span><span className="header-submit-compact" aria-hidden>{t("List")}</span><ArrowUpRight size={15} aria-hidden /></Link>
          </div>
        </div>
        <div className="header-agent-strip">
          <div className="shell header-agent-strip-inner">
            <span>{t("Makers + agents")}</span>
            <Link href="/mcp" aria-current={path === "/mcp" ? "page" : path.startsWith("/mcp/") ? "location" : undefined}>
              <Bot size={17} aria-hidden /><span>{t("Connect your agent")}</span><ArrowUpRight size={14} aria-hidden />
            </Link>
          </div>
        </div>
        {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
      </header>
      <MobileNavigation path={path} />
    </>
  );
}
