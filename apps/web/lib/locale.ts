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
    const label = message.startsWith('Agent value: ') ? message.slice(13).replaceAll('_',' ').replaceAll('-',' ') : message.startsWith('Agent action: ') ? message.slice(14).replaceAll('_', ' ') : message.startsWith('Agent field: ') ? message.slice(13).replace(/([a-z])([A-Z])/g, '$1 $2') : message.startsWith('Agent status: ') ? ({pending:'Pending review',publishing:'Applying',published:'Applied',rejected:'Rejected'}[message.slice(14)] ?? message.slice(14)) : message;
    const translated = locale === "fa" && Object.hasOwn(persian, message) ? persian[message] : message.startsWith('Agent ') ? label.replace(/^./, c => c.toUpperCase()) : label;
    const text = locale === "en" ? translated.replace(/\bproducts?\b/gi, word => ({ product: "project", products: "projects", Product: "Project", Products: "Projects" }[word] ?? word)) : translated;
    return values ? text.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token)) : text;
  };
}
