"use client";

import { Check, Languages } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { ApiError, api } from "../../lib/api";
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
  const [saving, setSaving] = useState(false);
  const [unsaved, setUnsaved] = useState<Locale | null>(null);
  const menuId = useId();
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
        event.preventDefault();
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

  async function switchLanguage(next: Locale) {
    const change = new CustomEvent("vhouse:before-language-change", { cancelable: true, detail: next });
    if (saving || !window.dispatchEvent(change)) return;
    setSaving(true);
    setUnsaved(null);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      // Only an explicit menu choice (not a URL, time zone or cookie inferred
      // by the boot script) can also change the signed-in account preference.
      await api('/hub/notification-settings', { method: 'PATCH', body: JSON.stringify({ locale: next }), signal: controller.signal });
    } catch (error) {
      if (!(error instanceof ApiError && error.status === 401)) {
        setUnsaved(next);
        setSaving(false);
        return;
      }
    } finally { clearTimeout(timer); }
    navigateLanguage(next);
  }
  function navigateLanguage(next: Locale) {
    try {
      document.cookie = `${localeCookie}=${next}; path=/; max-age=31536000; SameSite=Lax`;
    } catch { /* Keep navigation working without cookies. */ }
    setOpen(false);
    const destination = localePath(window.location.pathname + window.location.search + window.location.hash, next);
    // Explicit /fa survives blocked or disabled cookies and timezone autodetection.
    window.location.assign(next === "fa" && !document.cookie.split(";").some(c => c.trim() === localeCookie + "=fa") ? "/fa" + (destination === "/" ? "" : destination) : destination);
  }

  return (
    <div className="language-menu-wrap" ref={root}>
      <button ref={trigger} type="button" className="icon-button language-switcher" onClick={() => setOpen((value) => !value)}
        onKeyDown={(event) => { if (event.key === "ArrowDown" && !open) { event.preventDefault(); setOpen(true); } }}
        title={t("Language")} aria-label={t("Language")} aria-haspopup="menu" aria-expanded={open} aria-controls={menuId}>
        <Languages size={14} aria-hidden />
        <span dir="ltr" aria-hidden>{current.code}</span>
      </button>
      {open && (
        <div id={menuId} className="language-menu dropdown-panel" role="menu" aria-label={t("Language")} onKeyDown={navigateMenu}>
          {languages.map((language) => (
            <button key={language.locale} type="button" role="menuitemradio" aria-checked={language.locale === locale}
              lang={language.locale} dir={language.dir} disabled={saving} onClick={() => void switchLanguage(language.locale)}>
              <span>{language.label}</span>
              {language.locale === locale && <Check size={15} aria-hidden />}
            </button>
          ))}
          {unsaved && <div role="alert"><p>{t("Could not save your account’s notification language.")}</p>
            <button type="button" onClick={() => navigateLanguage(unsaved)}>{t("Change display language only")}</button>
          </div>}
        </div>
      )}
    </div>
  );
}
