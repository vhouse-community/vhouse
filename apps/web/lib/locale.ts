import { persian } from "./messages-fa";

export type Locale = "fa" | "en";
export type Translate = (message: string, values?: Record<string, string | number>) => string;
export const localeCookie = "vhouse-locale";

export function resolveLocale(value?: string): Locale {
  return value === "en" ? "en" : "fa";
}

export function direction(locale: Locale) {
  return locale === "fa" ? "rtl" : "ltr";
}

export function translator(locale: Locale): Translate {
  return (message, values) => {
    const translated = locale === "fa" && Object.hasOwn(persian, message) ? persian[message] : message;
    const text = locale === "en" ? translated.replace(/\bproducts?\b/gi, word => ({ product: "project", products: "projects", Product: "Project", Products: "Projects" }[word] ?? word)) : translated;
    return values ? text.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token)) : text;
  };
}
