"use client";

import { clearLocalNoticeVisuals } from "../../lib/device-notifications";
import { useTranslator } from "../ui/locale-provider";
import { Menu, Plus, Search, UserRound } from "lucide-react";
import Image from "next/image";
import Link from "../ui/locale-link";
import { usePathname } from "../../lib/locale-navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { api } from "../../lib/api";
import type { Maker } from "../../lib/types";
import { LanguageSwitcher } from "./language-switcher";
import { Brand } from "./brand";
import { CommandSearch } from "./command-search";
import { track } from "../../lib/product-events";
import { MobileNavigation, tabRoutes } from "./mobile-navigation";
import { AppBar } from "./app-bar";
import { openMenuEvent } from "../../lib/sidebar";
import { MenuDrawer } from "./menu-drawer";
import { Sidebar } from "./sidebar";
import { season } from "../../lib/season";
import { HeaderLights } from "../season/christmas";
import { NotificationBadge, badgeAnchor, useNotificationCount } from "./notification-badge";

/** The phone and tablet header with its bottom dock, and the desktop sidebar. CSS shows one at a time. */
export function SiteHeader({ writing }: { writing: boolean }) {
  const t = useTranslator();
  const path = usePathname();
  const [maker, setMaker] = useState<Maker | null>();
  const [revision, setRevision] = useState(0);
  const [brokenAvatar, setBrokenAvatar] = useState("");
  const [search, setSearch] = useState(false);
  // Reopening during the previous drawer's exit must mount a fresh dialog.
  const [menu, setMenu] = useState(0);
  const openMenu = useCallback(() => setMenu(previous => previous + 1), []);
  const closeMenu = useCallback(() => setMenu(0), []);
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
  const portrait = maker && (
    <span className="header-avatar" aria-hidden>
      {avatar && avatar !== brokenAvatar
        ? <Image key={avatar} src={avatar} alt="" width={34} height={34} unoptimized onError={() => setBrokenAvatar(avatar)} />
        : Array.from(maker.name.trim() || maker.handle)[0]?.toUpperCase()}
    </span>
  );

  useEffect(() => {
    const authEvent = document.cookie.match(/(?:^|; )vh_auth_event=(sign_up|login)\.(google|github)(?:;|$)/);
    if (authEvent) {
      document.cookie = "vh_auth_event=; Path=/; Max-Age=0; SameSite=Lax";
      track(authEvent[1] === "sign_up" ? "sign_up" : "login", { method: authEvent[2] });
      void clearLocalNoticeVisuals();
    }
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
    window.addEventListener("focus", refresh);
    return () => {
      request++;
      window.removeEventListener("vhouse:session", refresh);
      window.removeEventListener("focus", refresh);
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
    window.addEventListener(openMenuEvent, openMenu);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener(openMenuEvent, openMenu);
    };
  }, [openMenu]);

  const notificationCount=useNotificationCount(maker?.handle),menuDescription=useId();
  const navigation = { path, maker, avatar: portrait, writing, notificationCount, onSearch: () => setSearch(true) };
  return (
    <>
      <header className="site-header" data-home={path === "/" || undefined} data-subroute={tabRoute ? undefined : ""}>
        {!tabRoute && <AppBar path={path} canGoBack={navigated} notificationCount={notificationCount} onSearch={() => setSearch(true)} onMenu={openMenu} />}
        <div className="shell header-inner">
          <button type="button" className={"icon-button menu-trigger "+badgeAnchor} aria-label={t("Open menu")} aria-describedby={notificationCount>0?menuDescription:undefined} aria-haspopup="dialog" onClick={openMenu}><Menu size={22} aria-hidden /><NotificationBadge count={notificationCount} descriptionId={menuDescription}/></button>
          <Brand />
          <div className="header-actions">
            <div className="header-tools">
              <button ref={searchTrigger} className="icon-button search-trigger" type="button" aria-label={t("Search")} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
                <Search size={17} aria-hidden />
              </button>
              <LanguageSwitcher />
            </div>
            <Link className="account-link" href={accountHref} aria-label={accountLabel}
              aria-current={path === accountHref ? "page" : undefined}>
              {portrait ?? <><UserRound size={18} aria-hidden /><span>{accountLabel}</span></>}
            </Link>
            <Link className="button primary header-submit" href="/submit" aria-label={t("New project")}>
              <Plus size={19} aria-hidden /><span>{t("New project")}</span>
            </Link>
          </div>
          <button className="search-bar" type="button" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={() => setSearch(true)}>
            <Search size={18} aria-hidden /><span>{t("Search projects, builders and posts…")}</span>
          </button>
        </div>
        {season && <HeaderLights />}
      </header>
      <Sidebar {...navigation} />
      {menu > 0 && <MenuDrawer key={menu} {...navigation} onClose={closeMenu} />}
      {search && <CommandSearch trigger={searchTrigger} onClose={() => setSearch(false)} />}
      {tabRoute && <MobileNavigation path={path} />}
    </>
  );
}
