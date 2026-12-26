"use client";

import { CaretLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useRouter } from "../../lib/locale-navigation";
import { useEffect, useId, useState } from "react";
import { Menu } from "lucide-react";
import { useTranslator } from "../ui/locale-provider";
import { NotificationBadge, badgeAnchor } from "./notification-badge";

const sections: [prefix: string, parent: string][] = [
  ["/projects/", "/projects"],
  ["/builders/", "/builders"],
  ["/community/", "/community"],
  ["/setups/", "/setups"],
  ["/tools/", "/tools"],
];

/** Where the back button goes when this route was opened directly, with no in-app history. */
export function parentPath(path: string) {
  return sections.find(([prefix]) => path.startsWith(prefix))?.[1] ?? "/";
}

/** The sticky top bar of a mobile route that is not a bottom-navigation tab. */
export function AppBar({ path, canGoBack, notificationCount=0, onSearch, onMenu }: { path: string; canGoBack: boolean; notificationCount?:number; onSearch: () => void; onMenu: () => void }) {
  const t = useTranslator(),description=useId();
  const router = useRouter();
  const [title, setTitle] = useState("");

  useEffect(() => {
    let frame = 0;
    function update() {
      frame = 0;
      const heading = document.querySelector<HTMLElement>("main h1");
      const passed = heading ? heading.getBoundingClientRect().bottom < 64 : false;
      setTitle(passed ? heading?.textContent?.trim() ?? "" : "");
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    return () => {
      window.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, [path]);

  return (
    <div className="app-bar">
      <button type="button" className={"app-bar-button "+badgeAnchor} aria-label={t("Open menu")} aria-describedby={notificationCount>0?description:undefined} aria-haspopup="dialog" onClick={onMenu}><Menu size={22} aria-hidden /><NotificationBadge count={notificationCount} descriptionId={description}/></button>
      <button type="button" className="app-bar-button" aria-label={t("Back")}
        onClick={() => (canGoBack ? router.back() : router.push(parentPath(path)))}>
        <CaretLeftIcon size={22} weight="bold" aria-hidden className="app-bar-back" />
      </button>
      <strong className="app-bar-title" dir="auto" aria-hidden={!title || undefined} data-visible={Boolean(title) || undefined}>{title}</strong>
      <button type="button" className="app-bar-button" aria-label={t("Search")} aria-haspopup="dialog" onClick={onSearch}>
        <MagnifyingGlassIcon size={21} weight="bold" aria-hidden />
      </button>
    </div>
  );
}
