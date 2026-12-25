"use client";

import { useTranslator } from "../ui/locale-provider";
import { Moon, Sun } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { applyTheme, readThemePreference, themeStorageKey, type ThemeMode } from "../../lib/theme";

export function ThemeSwitcher() {
  const t = useTranslator();
  const [theme, setTheme] = useState<ThemeMode>("dark");
  const current = useRef<ThemeMode>("dark");

  useEffect(() => {
    function syncTheme() {
      current.current = readThemePreference();
      setTheme(current.current);
      applyTheme(current.current);
    }
    function syncStorage(event: StorageEvent) {
      if (event.key !== themeStorageKey && event.key !== null) return;
      syncTheme();
    }

    syncTheme();
    // The phone header and the desktop sidebar each hold a switch; keep them in step.
    function syncSwitch(event: Event) {
      current.current = (event as CustomEvent<ThemeMode>).detail;
      setTheme(current.current);
    }
    window.addEventListener("storage", syncStorage);
    window.addEventListener("vhouse:theme", syncSwitch);
    return () => {
      window.removeEventListener("vhouse:theme", syncSwitch);
      window.removeEventListener("storage", syncStorage);
    };
  }, []);

  function toggle() {
    const next: ThemeMode = current.current === "light" ? "dark" : "light";
    applyTheme(next);
    window.dispatchEvent(new CustomEvent("vhouse:theme", { detail: next }));
    try { localStorage.setItem(themeStorageKey, next); } catch { /* Keep this tab usable without storage. */ }
  }

  const Icon = theme === "light" ? Sun : Moon;
  return <button type="button" className="icon-button theme-trigger" aria-label={t("Appearance")}
    aria-pressed={theme === "light"} title={t(theme === "light" ? "Switch to dark mode" : "Switch to light mode")} onClick={toggle}>
    <Icon size={18} aria-hidden />
  </button>;
}
