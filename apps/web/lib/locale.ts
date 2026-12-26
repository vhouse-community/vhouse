import { persian } from "./messages-fa";
import { russian } from "./messages-ru";

export type Locale = "fa" | "en" | "ru";
export const languageNames: Record<Locale, string> = { fa: "فارسی", en: "English", ru: "Русский" };
export type Translate = (message: string, values?: Record<string, string | number>) => string;
export const localeCookie = "vhouse-locale";
export const activeLocaleCookie = "vhouse-active-locale";
export const timeZoneCookie = "vhouse-timezone";

export const persianTimeZones = ["Asia/Tehran", "Iran"] as const;

// Every IANA time zone used by Russia, including the legacy and regional zones the runtime may return.
export const russianTimeZones = [
  "Europe/Kaliningrad", "Europe/Moscow", "Europe/Kirov", "Europe/Volgograd", "Europe/Astrakhan",
  "Europe/Saratov", "Europe/Ulyanovsk", "Europe/Samara", "Europe/Simferopol",
  "Asia/Yekaterinburg", "Asia/Omsk", "Asia/Novosibirsk", "Asia/Barnaul", "Asia/Tomsk",
  "Asia/Novokuznetsk", "Asia/Krasnoyarsk", "Asia/Irkutsk", "Asia/Chita", "Asia/Yakutsk",
  "Asia/Khandyga", "Asia/Vladivostok", "Asia/Ust-Nera", "Asia/Magadan", "Asia/Sakhalin",
  "Asia/Srednekolymsk", "Asia/Kamchatka", "Asia/Anadyr",
] as const;

const persianZones = new Set<string>(persianTimeZones);
const russianZones = new Set<string>(russianTimeZones);

/** Choose the default interface locale from the visitor's IANA time zone, not their IP address. */
export function localeForTimeZone(timeZone?: string | null): Locale {
  const zone = timeZone?.trim();
  if (zone && persianZones.has(zone)) return "fa";
  if (zone && russianZones.has(zone)) return "ru";
  return "en";
}

export function resolveLocale(value?: string): Locale {
  return value === "en" || value === "ru" || value === "fa" ? value : "fa";
}

export function direction(locale: Locale) {
  return locale === "fa" ? "rtl" : "ltr";
}

export function openGraphLocale(locale: Locale) {
  return locale === "fa" ? "fa_IR" : locale === "ru" ? "ru_RU" : "en_US";
}

export function translator(locale: Locale): Translate {
  const dictionary = locale === "fa" ? persian : locale === "ru" ? russian : undefined;
  return (message, values) => {
    const label = message.startsWith('Agent value: ') ? message.slice(13).replaceAll('_',' ').replaceAll('-',' ') : message.startsWith('Agent action: ') ? message.slice(14).replaceAll('_', ' ') : message.startsWith('Agent field: ') ? message.slice(13).replace(/([a-z])([A-Z])/g, '$1 $2') : message.startsWith('Agent status: ') ? ({pending:'Pending review',publishing:'Applying',published:'Applied',rejected:'Rejected'}[message.slice(14)] ?? message.slice(14)) : message;
    const translated = dictionary && Object.hasOwn(dictionary, message) ? dictionary[message] : message.startsWith('Agent ') ? label.replace(/^./, c => c.toUpperCase()) : label;
    const text = locale === "en" ? translated.replace(/\bproducts?\b/gi, word => ({ product: "project", products: "projects", Product: "Project", Products: "Projects" }[word] ?? word)) : translated;
    return values ? text.replace(/\{(\w+)\}/g, (token, key: string) => String(values[key] ?? token)) : text;
  };
}

const bootPersianZones = JSON.stringify(persianTimeZones);
const bootRussianZones = JSON.stringify(russianTimeZones);

// Runs before paint. The browser knows its own IANA time zone; store it for the server and redirect to the matching locale URL.
export const localeBootScript = `(function(){try{var p=location.pathname;var z="";try{z=Intl.DateTimeFormat().resolvedOptions().timeZone||""}catch(_){}if(z)document.cookie="${timeZoneCookie}="+encodeURIComponent(z)+"; path=/; max-age=31536000; SameSite=Lax";var m=p.match(/^\\/(en|ru|fa)(?:\\/|$)/);if(m){document.cookie="${activeLocaleCookie}="+m[1]+"; path=/; SameSite=Lax";return;}var c=document.cookie||"";var e=c.match(/(?:^|;\\s*)${localeCookie}=(fa|en|ru)(?:;|$)/);var x=e?e[1]:"";var l=x||(${bootPersianZones}.indexOf(z)>=0?"fa":${bootRussianZones}.indexOf(z)>=0?"ru":"en");document.cookie="${activeLocaleCookie}="+l+"; path=/; SameSite=Lax";if(l==="fa")return;location.replace("/"+l+(p==="/"?"":p)+location.search+location.hash)}catch(_){}})();`;
