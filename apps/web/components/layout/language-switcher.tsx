"use client";

import { Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import { localeCookie } from "../../lib/locale";
import { useLocale } from "../ui/locale-provider";

export function LanguageSwitcher() {
  const locale = useLocale();
  const router = useRouter();
  const next = locale === "fa" ? "en" : "fa";
  const label = next === "en" ? "English" : "فارسی";

  function switchLanguage() {
    document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    router.refresh();
  }

  return (
    <button type="button" className="icon-button language-switcher" onClick={switchLanguage} title={label}
      aria-label={next === "en" ? "تغییر زبان به انگلیسی" : "Switch language to Persian"}>
      <Languages size={14} aria-hidden />
      <span dir="ltr" aria-hidden>{next === "en" ? "EN" : "FA"}</span>
    </button>
  );
}
