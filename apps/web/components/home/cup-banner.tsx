"use client";

import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { api } from "../../lib/api";
import { countdownParts } from "../../lib/cup-countdown";
import { track } from "../../lib/product-events";
import { CupArt } from "../feature/cup-art";
import Link from "../ui/locale-link";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import styles from "./cup-banner.module.css";

type Schedule = { enabled?: boolean; now: string; startsAt: string; endsAt: string };
const units = { fa: ["روز","ساعت","دقیقه","ثانیه"], en: ["d","h","m","s"], ru: ["д","ч","м","с"] };

export function CupBanner() {
  const t = useTranslator();
  const locale = useLocale();
  const { formatNumber } = useFormats();
  const [clock, setClock] = useState<{ now: number; start: number; end: number }>();

  useEffect(() => {
    let request: AbortController | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    async function sync() {
      request?.abort();
      clearInterval(timer);
      if (document.hidden) return;
      request = new AbortController();
      const { signal } = request;
      try {
        const data = await api<Schedule>("/vibe/schedule", { signal });
        if (signal.aborted) return;
        if (data.enabled === false) return setClock(undefined);
        const start = Date.parse(data.startsAt);
        const end = Date.parse(data.endsAt);
        const offset = Date.parse(data.now) - Date.now();
        function tick() {
          const now = Date.now() + offset;
          if (start < end && now < end) setClock({ start, end, now });
          else {
            clearInterval(timer);
            setClock(undefined);
          }
        }
        timer = setInterval(tick, 1000);
        tick();
      } catch {
        if (!signal.aborted) setClock(undefined);
      }
    }
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      request?.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  if (!clock) return null;
  const upcoming = clock.now < clock.start;
  const parts = countdownParts(upcoming ? clock.start : clock.end, clock.now);
  return <div className={`shell ${styles.wrap}`}>
    <Link href="/vibe" data-vibe-banner="" className={styles.banner} onClick={() => track("vibe_banner_click", { surface: "home" })}>
      <span className={styles.art}><CupArt/></span>
      <span className={styles.info}>
        <strong>{t("Vibe Coding Cup")}</strong>
        <span>{t("Find testers. Compete for $20.")}</span>
      </span>
      <span className={styles.clock}>
        {t(upcoming ? "Starts in" : "Ends in")}
        <span role="timer">{parts.map((n,i) => <span key={i}>
          <b>{formatNumber(n).padStart(2, locale === "fa" ? "۰" : "0")}</b>
          {units[locale][i]}
        </span>)}</span>
      </span>
      <span className={styles.cta}>{t("View cup")}<ArrowRight size={17} aria-hidden/></span>
    </Link>
  </div>;
}
