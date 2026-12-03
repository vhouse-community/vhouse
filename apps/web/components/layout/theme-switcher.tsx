"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useEffect, useRef, useState } from "react";
import { applyTheme, readThemePreference, themeStorageKey, type ThemePreference } from "../../lib/theme";
import styles from "./theme-switcher.module.css";

const choices = [["system", "System", Monitor], ["light", "Light", Sun], ["dark", "Dark", Moon]] as const;

export function ThemeSwitcher() {
  const [preference, setPreference] = useState<ThemePreference>("system");
  const current = useRef<ThemePreference>("system");
  useEffect(() => {
    current.current = readThemePreference();
    setPreference(current.current);
    applyTheme(current.current);
    let media: MediaQueryList | undefined;
    function syncSystem() { if (current.current === "system") applyTheme(current.current); }
    function syncStorage(event: StorageEvent) {
      if (event.key !== themeStorageKey && event.key !== null) return;
      current.current = readThemePreference();
      setPreference(current.current);
      applyTheme(current.current);
    }
    try {
      media = window.matchMedia("(prefers-color-scheme: light)");
      media.addEventListener("change", syncSystem);
    } catch { /* System detection is optional. */ }
    window.addEventListener("storage", syncStorage);
    return () => {
      media?.removeEventListener?.("change", syncSystem);
      window.removeEventListener("storage", syncStorage);
    };
  }, []);
  function choose(value: string) {
    if (value !== "system" && value !== "light" && value !== "dark") return;
    current.current = value;
    setPreference(value);
    applyTheme(value);
    try { if (value === "system") localStorage.removeItem(themeStorageKey); else localStorage.setItem(themeStorageKey, value); } catch { /* Keep this tab usable without storage. */ }
  }
  const Icon = choices.find(([key]) => key === preference)![2];
  return <DropdownMenu.Root>
    <DropdownMenu.Trigger asChild><button type="button" className="icon-button theme-trigger" aria-label="Color theme" title={`Color theme: ${preference}`}><Icon size={18} aria-hidden /></button></DropdownMenu.Trigger>
    <DropdownMenu.Portal><DropdownMenu.Content className={styles.menu} align="end" sideOffset={8} collisionPadding={12}>
      <DropdownMenu.Label className={styles.label}>Appearance</DropdownMenu.Label>
      <DropdownMenu.RadioGroup value={preference} onValueChange={choose}>
        {choices.map(([key, label, ChoiceIcon]) => <DropdownMenu.RadioItem key={key} value={key} className={styles.item}>
          <ChoiceIcon size={17} aria-hidden /><span>{label}</span><DropdownMenu.ItemIndicator className={styles.check}><Check size={16} aria-hidden /></DropdownMenu.ItemIndicator>
        </DropdownMenu.RadioItem>)}
      </DropdownMenu.RadioGroup>
    </DropdownMenu.Content></DropdownMenu.Portal>
  </DropdownMenu.Root>;
}
