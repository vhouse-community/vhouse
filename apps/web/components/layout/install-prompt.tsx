"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { DownloadSimpleIcon, ExportIcon, PlusSquareIcon, XIcon } from "@phosphor-icons/react";
import { useTranslator } from "../ui/locale-provider";
import styles from "./install-prompt.module.css";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

const storageKey = "vhouse:install-dismissed";
const snoozeDays = 14;
// Do not interrupt sign-in, publishing or the offline screen.
const quietRoutes = ["/login", "/register", "/submit", "/offline", "/mcp/"];

function standalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function snoozed() {
  try {
    const until = Number(localStorage.getItem(storageKey));
    return Number.isFinite(until) && until > Date.now();
  } catch {
    return false;
  }
}

function snooze(days = snoozeDays) {
  try { localStorage.setItem(storageKey, String(Date.now() + days * 86_400_000)); } catch { /* storage unavailable */ }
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
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (standalone() || snoozed()) return;
    let timer: number | undefined;
    const show = (next: "android" | "ios") => { timer = window.setTimeout(() => setMode(next), 2500); };
    const onPrompt = (incoming: Event) => {
      incoming.preventDefault();
      setEvent(incoming as InstallEvent);
      show("android");
    };
    const onInstalled = () => { snooze(3650); setMode(null); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    if (appleMobile()) show("ios");
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!mode || quietRoutes.some((route) => path.startsWith(route))) return null;

  const close = (days?: number) => {
    snooze(days);
    setLeaving(true);
    window.setTimeout(() => { setMode(null); setLeaving(false); }, window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 200);
  };

  const install = async () => {
    if (!event) return;
    await event.prompt();
    const { outcome } = await event.userChoice;
    setEvent(null);
    close(outcome === "accepted" ? 3650 : snoozeDays);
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
      <button type="button" className={styles.close} onClick={() => close()} aria-label={t("Not now")}>
        <XIcon size={18} weight="bold" aria-hidden />
      </button>
    </aside>
  );
}
