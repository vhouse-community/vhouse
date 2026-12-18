import { NextResponse, type NextRequest } from "next/server";
import { localeCookie, localeForTimeZone, resolveLocale as resolveConfiguredLocale, timeZoneCookie, type Locale } from "./lib/locale";
import { localePath, stripLocale } from "./lib/locale-path";

function preference(value?: string | null): Locale | undefined {
  return value === "fa" || value === "en" || value === "ru" ? value : undefined;
}

export function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const prefix = pathname.match(/^\/(en|ru|fa)(?=\/|$)/)?.[1] as Locale | undefined;
  const headers = new Headers(request.headers);
  // Always overwrite the header: the URL or the detected locale selects the language, never an upstream header.
  if (prefix) {
    headers.set("x-vhouse-locale", prefix);
    const url = new URL(request.url);
    url.pathname = stripLocale(url.pathname);
    return NextResponse.rewrite(url, { request: { headers } });
  }

  const timeZone = request.cookies.get(timeZoneCookie)?.value ?? request.headers.get("x-vhouse-timezone") ?? undefined;
  const explicit = timeZone ? preference(request.cookies.get(localeCookie)?.value) : undefined;
  const locale: Locale = timeZone ? (explicit ?? localeForTimeZone(timeZone)) : resolveConfiguredLocale(undefined);
  headers.set("x-vhouse-locale", locale);
  if (locale === "fa") return NextResponse.next({ request: { headers } });

  // Use the original origin; NextURL normalizes loopback hosts to localhost.
  const url = new URL(request.url);
  url.pathname = localePath(url.pathname, locale);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/|_next/|admin/|\\.well-known/|.*\\.[^/]+$).*)"],
};
