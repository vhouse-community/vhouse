"use client";

import { Check, Languages } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { localeCookie, type Locale } from "../../lib/locale";
import { localePath } from "../../lib/locale-path";
import { useLocale, useTranslator } from "../ui/locale-provider";

const languages: { locale: Locale; label: string; code: string; dir: "ltr" | "rtl" }[] = [
  { locale: "fa", label: "فارسی", code: "FA", dir: "rtl" },
  { locale: "en", label: "English", code: "EN", dir: "ltr" },
  { locale: "ru", label: "Русский", code: "RU", dir: "ltr" },
];

export function LanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslator();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const current = languages.find((language) => language.locale === locale) ?? languages[0];

  useEffect(() => {
    if (!open) return;
    const items = root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    (root.current?.querySelector<HTMLButtonElement>('[role="menuitemradio"][aria-checked="true"]') ?? items?.[0])?.focus();
    function onPointer(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function navigateMenu(event: ReactKeyboardEvent<HTMLDivElement>) {
    const items = [...(root.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') ?? [])];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "ArrowDown") { event.preventDefault(); items[(index + 1) % items.length]?.focus(); }
    else if (event.key === "ArrowUp") { event.preventDefault(); items[(index - 1 + items.length) % items.length]?.focus(); }
    else if (event.key === "Home") { event.preventDefault(); items[0]?.focus(); }
    else if (event.key === "End") { event.preventDefault(); items.at(-1)?.focus(); }
    else if (event.key === "Tab") setOpen(false);
  }

  function switchLanguage(next: Locale) {
    try {
      document.cookie = `${localeCookie}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    } catch { /* Keep navigation working without cookies. */ }
    setOpen(false);
    window.location.assign(localePath(window.location.pathname + window.location.search + window.location.hash, next));
  }

  return (
    <div className="language-menu-wrap" ref={root}>
      <button ref={trigger} type="button" className="icon-button language-switcher" onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); } }}
        title={t("Language")} aria-label={t("Language")} aria-haspopup="menu" aria-expanded={open} aria-controls="language-menu">
        <Languages size={14} aria-hidden />
        <span dir="ltr" aria-hidden>{current.code}</span>
      </button>
      {open && (
        <div id="language-menu" className="language-menu dropdown-panel" role="menu" aria-label={t("Language")} onKeyDown={navigateMenu}>
          {languages.map((language) => (
            <button key={language.locale} type="button" role="menuitemradio" aria-checked={language.locale === locale}
              lang={language.locale} dir={language.dir} onClick={() => switchLanguage(language.locale)}>
              <span>{language.label}</span>
              {language.locale === locale && <Check size={15} aria-hidden />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
