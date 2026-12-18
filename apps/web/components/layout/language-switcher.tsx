"use client";

import { Languages } from "lucide-react";
import { localePath } from "../../lib/locale-path";
import { useLocale } from "../ui/locale-provider";

export function LanguageSwitcher() {
  const locale = useLocale();
  const next = locale === "fa" ? "en" : "fa";
  const label = next === "en" ? "English" : "فارسی";

  function switchLanguage() {
    const change = new CustomEvent("vhouse:before-language-change", { cancelable: true, detail: next });
    if (!window.dispatchEvent(change)) return;
    window.location.assign(localePath(window.location.pathname + window.location.search + window.location.hash, next));
  }

  return (
    <button type="button" className="icon-button language-switcher" onClick={switchLanguage} title={label}
      aria-label={next === "en" ? "تغییر زبان به انگلیسی" : "Switch language to Persian"}>
      <Languages size={14} aria-hidden />
      <span dir="ltr" aria-hidden>{next === "en" ? "EN" : "FA"}</span>
    </button>
  );
}
