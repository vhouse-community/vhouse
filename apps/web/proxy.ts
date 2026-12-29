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
    const response = NextResponse.rewrite(url, { request: { headers } });
    // Persian links inside the site carry no prefix. Without this, someone abroad who opens
    // a /fa link would switch to English on the next page.
    if (prefix === "fa" && !preference(request.cookies.get(localeCookie)?.value)) {
      response.cookies.set(localeCookie, "fa", { path: "/", maxAge: 31_536_000, sameSite: "lax" });
    }
    return response;
  }

  const timeZone = request.cookies.get(timeZoneCookie)?.value ?? undefined;
  const explicit = preference(request.cookies.get(localeCookie)?.value);
  const locale: Locale = explicit ?? (timeZone ? localeForTimeZone(timeZone) : resolveConfiguredLocale(undefined));
  headers.set("x-vhouse-locale", locale);
  if (locale === "fa") {
    const response = NextResponse.next({ request: { headers } });
    response.headers.append("Vary", "Cookie");
    return response;
  }

  // Use the original origin; NextURL normalizes loopback hosts to localhost.
  const url = new URL(request.url);
  url.pathname = localePath(url.pathname, locale);
  const response = NextResponse.redirect(url);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.append("Vary", "Cookie");
  return response;
}

export const config = {
  matcher: ["/((?!share/|api/|_next/|admin/|\\.well-known/|.*\\.[^/]+$).*)"],
};
