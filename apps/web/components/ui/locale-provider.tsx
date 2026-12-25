"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { translator, type Locale } from "../../lib/locale";

const LocaleContext = createContext<Locale>("fa");

export function LocaleProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <LocaleContext.Provider value={locale}>{children}</LocaleContext.Provider>;
}

export function useLocale() {
  return useContext(LocaleContext);
}

export function useTranslator() {
  const locale = useLocale();
  return useMemo(() => translator(locale), [locale]);
}

export function useFormats() {
  const language = useLocale();
  const locale = language === "fa" ? "fa-IR" : language === "ru" ? "ru-RU" : "en-US";
  return useMemo(() => {
    const numbers = new Intl.NumberFormat(locale);
    const percent = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
    const dateOptions = { month: "long", day: "numeric", year: "numeric" } as const;
    const dates = new Intl.DateTimeFormat(locale, { ...dateOptions, timeZone: "Asia/Tehran" });
    const times = new Intl.DateTimeFormat(locale, { ...dateOptions, hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" });
    const days = new Intl.DateTimeFormat(locale, { ...dateOptions, timeZone: "UTC" });
    const shortDays = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", timeZone: "UTC" });
    return {
      formatNumber: numbers.format,
      formatPercent: percent.format,
      formatDateTime: (value: string) => times.format(new Date(value)),
      formatDate: (value: string) => dates.format(new Date(value)),
      formatDay: (day: string, short = false) => (short ? shortDays : days).format(new Date(`${day}T00:00:00Z`)),
    };
  }, [locale]);
}
