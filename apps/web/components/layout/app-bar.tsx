"use client";

import { CaretLeftIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useTranslator } from "../ui/locale-provider";

const sections: [prefix: string, parent: string][] = [
  ["/projects/", "/projects"],
  ["/builders/", "/builders"],
  ["/community/", "/community"],
  ["/setups/", "/setups"],
];

/** Where the back button goes when this route was opened directly, with no in-app history. */
export function parentPath(path: string) {
  return sections.find(([prefix]) => path.startsWith(prefix))?.[1] ?? "/";
}

/** The sticky top bar of a mobile route that is not a bottom-navigation tab. */
export function AppBar({ path, canGoBack, onSearch }: { path: string; canGoBack: boolean; onSearch: () => void }) {
  const t = useTranslator();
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
