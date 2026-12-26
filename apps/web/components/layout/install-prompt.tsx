"use client";

import { track } from "../../lib/product-events";
import { useEffect, useState } from "react";
import { usePathname } from "../../lib/locale-navigation";
import { DownloadSimpleIcon, ExportIcon, PlusSquareIcon, XIcon } from "@phosphor-icons/react";
import { useTranslator } from "../ui/locale-provider";
import styles from "./install-prompt.module.css";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const storageKey = "vhouse:install-shown";
// Do not interrupt sign-in, publishing or the offline screen.
const quietRoutes = ["/explore", "/login", "/register", "/submit", "/offline", "/notifications", "/mcp/"];

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function alreadySeen() {
  try {
    // A dismissal in the old 14-day scheme also counts as a previous impression.
    return localStorage.getItem(storageKey) !== null || localStorage.getItem("vhouse:install-dismissed") !== null;
  } catch {
    return true; // Avoid repeated prompts when storage is blocked.
  }
}

// iPhone and iPad (iPadOS reports a Mac with touch). iOS has no install event, so we explain the Share menu.
function appleMobile() {
  const agent = navigator.userAgent;
  return /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1);
}

export function InstallPrompt() {
  const t = useTranslator();
  const path = usePathname();
  const [event, setEvent] = useState<InstallEvent | null>(null);
  const [mode, setMode] = useState<"android" | "ios" | null>(null);
  const [shownOn, setShownOn] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const onPrompt = (incoming: Event) => {
      incoming.preventDefault();
      if (standalone() || alreadySeen()) return;
      setEvent(incoming as InstallEvent);
      setMode("android");
    };
    const onInstalled = () => {
      track("pwa_install");
      setMode(null);
      setEvent(null);
      try { localStorage.setItem(storageKey, "1"); } catch { /* storage unavailable */ }
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (appleMobile() && !standalone() && !alreadySeen()) setMode("ios");
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  useEffect(() => {
    if (!mode || quietRoutes.some((route) => path.startsWith(route)) || alreadySeen()) return;
    let cancelled = false;
    let timer: number | undefined;
    const show = () => {
      if (cancelled || document.hidden || standalone() || alreadySeen()) return;
      try { localStorage.setItem(storageKey, "1"); } catch { return; }
      setShownOn(path);
    };
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      timer = window.setTimeout(() => {
        // Serialize simultaneous first visits across tabs when Web Locks are available.
        if (navigator.locks) void navigator.locks.request(storageKey, show).catch(show);
        else show();
      }, 2500);
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
      setShownOn(null);
    };
  }, [mode, path]);

  if (!mode || shownOn !== path) return null;

  const close = () => {
    setLeaving(true);
    window.setTimeout(() => { setMode(null); setLeaving(false); }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
  };

  const install = async () => {
    if (!event) return;
    try {
      await event.prompt();
      await event.userChoice;
    } catch {
      // The browser may invalidate a deferred prompt before it is used.
    } finally {
      setEvent(null);
      close();
    }
  };

  return (
    <aside className={styles.prompt} data-leaving={leaving || undefined} aria-labelledby="install-title" role="region">
      <img className={styles.icon} src="/pwa/icon-any-96.png" alt="" width={48} height={48} />
      <div className={styles.copy}>
        <strong id="install-title">{t("Install V House")}</strong>
        {mode === "android" ? <p>{t("Open vhouse from your home screen, full screen and faster.")}</p> : (
          <ol className={styles.steps}>
            <li>{t("Tap Share")} <ExportIcon size={18} weight="bold" aria-label={t("Share")} /></li>
            <li>{t("Choose Add to Home Screen")} <PlusSquareIcon size={18} weight="bold" aria-hidden /></li>
          </ol>
        )}
      </div>
      {mode === "android" && event && <button type="button" className={`button primary ${styles.install}`} onClick={install}>
        <DownloadSimpleIcon size={18} weight="bold" aria-hidden />{t("Install")}
      </button>}
      <button type="button" className={styles.close} onClick={close} aria-label={t("Not now")}>
        <XIcon size={18} weight="bold" aria-hidden />
      </button>
    </aside>
  );
}
