"use client";

import { ArrowUpRight, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { ThemeSwitcher } from "./theme-switcher";
import { Brand } from "./brand";
import { CommandSearch } from "./command-search";
import { MobileNavigation } from "./mobile-navigation";

const links = [
  ["/#launches", "Launches"],
  ["/projects", "Explore products"],
  ["/community", "Community"],
  ["/makers", "Makers"],
  ["/help", "Help requests"],
];

export function SiteHeader() {
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>(null);
  const [search, setSearch] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const accountHref = maker ? "/dashboard" : "/login";
  const accountLabel = maker ? "Maker dashboard" : "Sign in";
  const navigation = links.map(([href, label]) => path === "/" && href === "/#launches" ? (
    <a key={href} href="#launches">{label}</a>
  ) : (
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined}>{label}</Link>
  ));

  useEffect(() => {
    function refresh() {
      api<Maker | null>("/auth/me").then(setMaker).catch(() => setMaker(null));
    }
    refresh();
    window.addEventListener("shipir:session", refresh);
    return () => window.removeEventListener("shipir:session", refresh);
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
          <nav aria-label="Main navigation" className="site-nav">{navigation}</nav>
          <div className="header-actions">
            <ThemeSwitcher />
            <button ref={searchTrigger} className="icon-button search-trigger glass-surface" type="button" aria-label="Search" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
              <Search size={17} aria-hidden /><kbd dir="ltr" aria-hidden>Ctrl K</kbd>
            </button>
            <Link className="account-link" href={accountHref} aria-current={path === accountHref ? "page" : undefined}>{accountLabel}</Link>
            <Link className="button primary header-submit" href="/submit">List a product <ArrowUpRight size={15} aria-hidden /></Link>
          </div>
        </div>
        {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
      </header>
      <MobileNavigation path={path} />
    </>
  );
}
