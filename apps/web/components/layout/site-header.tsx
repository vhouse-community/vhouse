"use client";

import { useTranslator } from "../ui/locale-provider";
import { LogIn, Plus, Search } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { ThemeSwitcher } from "./theme-switcher";
import { LanguageSwitcher } from "./language-switcher";
import { Brand } from "./brand";
import { CommandSearch } from "./command-search";
import { MobileNavigation, tabRoutes } from "./mobile-navigation";
import { AppBar } from "./app-bar";

const links = [
  ["/", "Home"],
  ["/projects", "Products"],
  ["/community", "Community"],
  ["/builders", "Builders"],
  ["/blog", "Blog"],
];

export function SiteHeader() {
  const t = useTranslator();
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>(null);
  const [revision, setRevision] = useState(0);
  const [brokenAvatar, setBrokenAvatar] = useState("");
  const [search, setSearch] = useState(false);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const [firstPath] = useState(path);
  const [navigated, setNavigated] = useState(false);
  const tabRoute = tabRoutes.has(path);
  if (!navigated && path !== firstPath) setNavigated(true);
  const accountHref = maker ? "/profile" : "/login";
  const accountLabel = maker ? t("Profile") : t("Sign in");
  const avatar = maker?.avatarMimeType
    ? `/api/makers/${encodeURIComponent(maker.handle)}/avatar?v=${revision}`
    : "";
  const navigation = links.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href ? "page" : href !== "/" && path.startsWith(`${href}/`) ? "location" : undefined}>{t(label)}</Link>
  ));

  useEffect(() => {
    let request = 0;
    async function refresh() {
      const current = ++request;
      const profile = await api<Maker | null>("/auth/me").catch(() => null);
      if (current !== request) return;
      setMaker(profile);
      setRevision(current);
    }
    refresh();
    window.addEventListener("vhouse:session", refresh);
    return () => {
      request++;
      window.removeEventListener("vhouse:session", refresh);
    };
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
      <header className="site-header" data-subroute={tabRoute ? undefined : ""}>
        {!tabRoute && <AppBar path={path} canGoBack={navigated} onSearch={() => setSearch(true)} />}
        <div className="shell header-inner">
          <Brand />
          <nav aria-label={t("Main navigation")} className="site-nav">
            {navigation}
            <Link className="header-agent-link" href="/mcp" aria-current={path === "/mcp" ? "page" : path.startsWith("/mcp/") ? "location" : undefined}>
              MCP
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
            <Link className="account-link" href={accountHref} aria-label={accountLabel}
              aria-current={path === accountHref ? "page" : undefined}>
              {maker ? (
                <span className="header-avatar" aria-hidden>
                  {avatar && avatar !== brokenAvatar
                    ? <Image key={avatar} src={avatar} alt="" width={34} height={34} unoptimized onError={() => setBrokenAvatar(avatar)} />
                    : Array.from(maker.name.trim() || maker.handle)[0]?.toUpperCase()}
                </span>
              ) : (
                <><LogIn size={19} aria-hidden /><span>{accountLabel}</span></>
              )}
            </Link>
            <Link className="button primary header-submit" href="/submit" aria-label={t("New project")}>
              <Plus size={19} aria-hidden /><span>{t("New project")}</span>
            </Link>
          </div>
        </div>
        {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
      </header>
      {tabRoute && <MobileNavigation path={path} />}
    </>
  );
}
