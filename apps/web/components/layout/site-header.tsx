"use client";

import { ArrowUpLeft, Menu, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { Brand } from "./brand";
import { CommandSearch } from "./command-search";

const links = [
  ["/#launches", "تازه‌ها"],
  ["/projects", "کشف محصولات"],
  ["/community", "جامعه"],
  ["/makers", "سازنده‌ها"],
  ["/help", "درخواست کمک"],
];

export function SiteHeader() {
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>(null);
  const [menuPath, setMenuPath] = useState<string | null>(null);
  const [search, setSearch] = useState(false);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const menu = menuPath === path;
  const accountHref = maker ? "/dashboard" : "/login";
  const accountLabel = maker ? "پنل سازنده" : "ورود";
  const navigation = links.map(([href, label]) => path === "/" && href === "/#launches" ? (
    <a key={href} href="#launches" onClick={() => setMenuPath(null)}>{label}</a>
  ) : (
    <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
      onNavigate={() => setMenuPath(null)}>{label}</Link>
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
    <header className="site-header" onKeyDown={(event) => {
      if (event.key !== "Escape" || !menu || search) return;
      setMenuPath(null);
      menuTrigger.current?.focus();
    }}>
      <div className="shell header-inner">
        <Brand />
        <nav aria-label="منوی اصلی" className="site-nav">{navigation}</nav>
        <div className="header-actions">
          <button ref={searchTrigger} className="icon-button search-trigger" type="button" aria-label="جست‌وجو" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
            <Search size={17} aria-hidden /><kbd dir="ltr" aria-hidden>Ctrl K</kbd>
          </button>
          <Link className="account-link" href={accountHref} aria-current={path === accountHref ? "page" : undefined}>{accountLabel}</Link>
          <Link className="button primary header-submit" href="/submit" onNavigate={() => setMenuPath(null)}>معرفی محصول <ArrowUpLeft size={15} aria-hidden /></Link>
          <button ref={menuTrigger} className="icon-button menu-trigger" type="button" aria-label={menu ? "بستن منو" : "باز کردن منو"} aria-expanded={menu} aria-controls="site-navigation" onClick={() => setMenuPath(menu ? null : path)}>
            {menu ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
      </div>
      <nav aria-label="منوی اصلی" id="site-navigation" className="shell mobile-nav" hidden={!menu}>
        {navigation}
        <Link href={accountHref} aria-current={path === accountHref ? "page" : undefined} onNavigate={() => setMenuPath(null)}>{accountLabel}</Link>
      </nav>
      {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
    </header>
  );
}
