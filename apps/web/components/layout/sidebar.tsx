"use client";

import { ChevronDown, LayoutList, PanelLeftClose, PanelLeftOpen, Plus, Search, UserRound } from "lucide-react";
import { useLinkStatus } from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Maker } from "../../lib/types";
import { season } from "../../lib/season";
import { setSidebarCollapsed, sidebarGroupsStorageKey } from "../../lib/sidebar";
import { FestiveToggle, HeaderLights } from "../season/christmas";
import Link from "../ui/locale-link";
import { useTranslator } from "../ui/locale-provider";
import { Brand } from "./brand";
import { LanguageSwitcher } from "./language-switcher";
import { NavigationMore } from "./navigation-more";
import { activeHref, blogsItem, currentState, mainItems, sidebarGroups, type NavigationItem } from "./navigation-sections";
import { useVisibleGroups } from "./cup-visibility";
import styles from "./sidebar.module.css";
import { ThemeSwitcher } from "./theme-switcher";
import { NotificationBell } from "./notification-badge";

// Pages with their own place in the sidebar: the button at the top and the account row at the bottom.
const placedElsewhere = new Set(["/submit", "/profile", "/login"]);

/** Marks the row as chosen the moment it is clicked, before the next page is ready. */
function LinkLabel({ label }: { label: string }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending || undefined}>{label}</span>;
}

/** Loads its page ahead of a click only once pointed at or focused; this many visible links would otherwise all prefetch on every page. */
function SidebarLink({ item: { href, label, icon: Icon }, current, main }: { item: NavigationItem; current: ReturnType<typeof currentState>; main?: boolean }) {
  const t = useTranslator();
  const [intent, setIntent] = useState(false);
  return (
    <Link className={styles.link} data-main={main} href={href} prefetch={intent ? null : false} aria-current={current}
      onPointerEnter={() => setIntent(true)} onFocus={() => setIntent(true)}>
      <Icon size={main ? 20 : 17} aria-hidden /><LinkLabel label={t(label)} />
    </Link>
  );
}

type NavigationProps = {
  path: string; /** Undefined until the session is known. */ maker: Maker | null | undefined; avatar: ReactNode; writing: boolean; notificationCount: number; onSearch: () => void;
};

/** The menu itself, shared by the open desktop sidebar and the phone drawer. `action` sits beside the logo. */
export function NavigationPanel({ path, maker, avatar, writing, notificationCount, onSearch, action }: NavigationProps & { action: ReactNode }) {
  const t = useTranslator();
  const search = useSearchParams().toString();
  const prefix = useId();
  const [closed, setClosed] = useState<string[]>([]);
  const [shortcut, setShortcut] = useState("Ctrl K");
  const nav = useRef<HTMLElement>(null);
  const groups = useVisibleGroups(sidebarGroups)
    .filter(group => group.id !== "workspace" || maker)
    .map(group => group.id === "workspace" && writing ? { ...group, items: [...group.items, blogsItem] } : group);
  const active = activeHref([...mainItems, ...groups.flatMap(group => group.items)].map(item => item.href), path, search);
  const accountHref = maker ? "/profile" : "/login";

  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform)) setShortcut("⌘ K");
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(sidebarGroupsStorageKey) || "[]");
      if (Array.isArray(saved)) setClosed(saved.filter(id => typeof id === "string"));
    } catch { /* Every group stays open. */ }
  }, []);

  // Bring the current section into view inside the list without moving the page.
  useEffect(() => {
    const list = nav.current;
    const item = list?.querySelector<HTMLElement>("[aria-current]");
    if (!list || !item) return;
    const box = item.getBoundingClientRect();
    const frame = list.getBoundingClientRect();
    if (box.top < frame.top || box.bottom > frame.bottom - 32) list.scrollTop += box.top - frame.top - frame.height / 2;
  }, [active]);

  function toggleGroup(id: string) {
    const next = closed.includes(id) ? closed.filter(value => value !== id) : [...closed, id];
    setClosed(next);
    try { localStorage.setItem(sidebarGroupsStorageKey, JSON.stringify(next)); } catch { /* Optional preference. */ }
  }

  const link = (item: NavigationItem, main?: boolean) => <SidebarLink item={item} main={main} current={currentState(item.href, active, path)} />;

  return (
    <div className={styles.panel}>
      <div className={styles.top}><Brand />{action}</div>
      <button type="button" className={styles.search} aria-label={t("Search")} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}>
        <Search size={17} aria-hidden /><span>{t("Search")}</span><kbd dir="ltr">{shortcut}</kbd>
      </button>
      <Link className={`button primary ${styles.submit}`} href="/submit" aria-current={path === "/submit" ? "page" : undefined}>
        <Plus size={18} aria-hidden /><span>{t("New project")}</span>
      </Link>
      <nav ref={nav} className={styles.nav} aria-label={t("Main navigation")}>
        <ul aria-label={t("Main sections")}>{mainItems.map(item => <li key={item.href}>{link(item, true)}</li>)}</ul>
        {groups.map(({ id, title, items }) => {
          const open = !closed.includes(id);
          return <div key={id} className={styles.group}>
            <button type="button" className={styles.groupTitle} aria-expanded={open} aria-controls={`${prefix}-${id}`}
              data-current={!open && items.some(item => item.href === active) || undefined} onClick={() => toggleGroup(id)}>
              <span>{t(title)}</span><ChevronDown size={14} aria-hidden />
            </button>
            <ul id={`${prefix}-${id}`} aria-label={t(title)} hidden={!open}>
              {items.map(item => <li key={item.href}>{link(item)}</li>)}
            </ul>
          </div>;
        })}
      </nav>
      <NavigationMore path={path} className={`${styles.link} ${styles.all}`} selected={!active && !placedElsewhere.has(path)} label={t("All sections")} onSearch={onSearch}>
        <LayoutList size={17} aria-hidden /><span>{t("All sections")}</span>
      </NavigationMore>
      <div className={styles.bottom}>
        <div className={styles.accountRow} data-loading={maker === undefined || undefined}>
          <Link className={styles.account} href={accountHref} aria-label={t(maker ? "Profile" : "Sign in")} aria-current={path === accountHref ? "page" : undefined} data-guest={!maker || undefined}>
            {maker ? <>{avatar}<span><strong dir="auto">{maker.name}</strong><small dir="ltr">@{maker.handle}</small></span></>
              : <><UserRound size={18} aria-hidden /><span>{t("Sign in")}</span></>}
          </Link>
          {maker && <NotificationBell count={notificationCount}/>}
        </div>
        <div className={styles.tools}>
          <ThemeSwitcher />
          <LanguageSwitcher />
          {season && <FestiveToggle />}
        </div>
      </div>
    </div>
  );
}

/** Desktop navigation: open with the main routes first, or a short labelled rail when collapsed or narrow. */
export function Sidebar(props: NavigationProps) {
  const { path, maker, avatar, onSearch, notificationCount } = props;
  const t = useTranslator();
  const collapse = useRef<HTMLButtonElement>(null);
  const expand = useRef<HTMLButtonElement>(null);
  const railActive = activeHref(mainItems.map(item => item.href), path, "");
  const accountHref = maker ? "/profile" : "/login";

  function setCollapsed(collapsed: boolean) {
    setSidebarCollapsed(collapsed);
    (collapsed ? expand : collapse).current?.focus();
  }

  return <>
    <header className={styles.sidebar}>
      <div className={styles.full}>
        <NavigationPanel {...props} action={
          <button ref={collapse} type="button" className={styles.toggle} aria-label={t("Collapse sidebar")} title={t("Collapse sidebar")} onClick={() => setCollapsed(true)}>
            <PanelLeftClose size={18} aria-hidden />
          </button>
        } />
      </div>

      <div className={styles.rail}>
        <Brand />
        <button type="button" className={styles.railIcon} aria-label={t("Search")} title={t("Search")} aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" onClick={onSearch}><Search size={19} aria-hidden /></button>
        <Link className={`button primary ${styles.railIcon}`} href="/submit" aria-label={t("New project")} title={t("New project")}><Plus size={20} aria-hidden /></Link>
        <nav className={styles.railNav} aria-label={t("Main navigation")}>
          {mainItems.map(({ href, label, icon: Icon }) => (
            <Link key={href} className={styles.railLink} href={href} aria-current={currentState(href, railActive, path)}><Icon size={20} aria-hidden /><LinkLabel label={t(label)} /></Link>
          ))}
          <NavigationMore path={path} className={styles.railLink} selected={!railActive} onSearch={onSearch} />
        </nav>
        <button ref={expand} type="button" className={`${styles.railIcon} ${styles.expand}`} aria-label={t("Expand sidebar")} title={t("Expand sidebar")} onClick={() => setCollapsed(false)}><PanelLeftOpen size={19} aria-hidden /></button>
        {maker && <NotificationBell count={notificationCount} className={styles.railIcon}/>}
        <Link className={styles.railIcon} href={accountHref} aria-label={t(maker ? "Profile" : "Sign in")} title={t(maker ? "Profile" : "Sign in")} aria-current={path === accountHref ? "page" : undefined}>
          {maker ? avatar : <UserRound size={20} aria-hidden />}
        </Link>
      </div>
    </header>
    {season && <div className={styles.lights}><HeaderLights /></div>}
  </>;
}
