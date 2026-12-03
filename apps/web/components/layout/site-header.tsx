"use client";

import { useTranslator } from "../ui/locale-provider";
import { ArrowUpRight, Search } from "lucide-react";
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
  ["/#launches", "Launches"],
  ["/projects", "Products"],
  ["/community", "Community"],
  ["/makers", "Builders"],
  ["/help", "Help requests"],
];

export function SiteHeader() {
  const t = useTranslator();
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>(null);
  const [search, setSearch] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const accountHref = maker ? "/dashboard" : "/login";
  const accountLabel = maker ? t("Builder dashboard") : t("Sign in");
  const navigation = links.map(([href, label]) => path === "/" && href === "/#launches" ? (
    <a key={href} href="#launches">{t(label)}</a>
  ) : (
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
          <nav aria-label={t("Main navigation")} className="site-nav">{navigation}</nav>
          <div className="header-actions">
            <div className="header-tools">
              <button ref={searchTrigger} className="icon-button search-trigger" type="button" aria-label={t("Search")} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
                <Search size={17} aria-hidden />
              </button>
              <ThemeSwitcher />
              <LanguageSwitcher />
            </div>
            <Link className="account-link" href={accountHref} aria-current={path === accountHref ? "page" : undefined}>{accountLabel}</Link>
            <Link className="button primary header-submit" href="/submit">{t("List a product")} <ArrowUpRight size={15} aria-hidden /></Link>
          </div>
        </div>
        {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
      </header>
      <MobileNavigation path={path} />
    </>
  );
}
