import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { localeForTimeZone, openGraphLocale, persianTimeZones, russianTimeZones, translator } from "../apps/web/lib/locale";
import { localePath, stripLocale } from "../apps/web/lib/locale-path";
import { textLanguage } from "../apps/web/lib/text-direction";
import { apiMessage } from "../apps/web/lib/api-messages";
import { persian } from "../apps/web/lib/messages-fa";
import { russian } from "../apps/web/lib/messages-ru";
import { proxy } from "../apps/web/proxy";

test("page navigation keeps English across nested routes, queries and fragments", () => {
  for (const path of ["/", "/projects/hello", "/community?tab=help#post-1", "/login?next=%2Fprojects"]) {
    const english = localePath(path, "en");
    assert.ok(english === "/en" || english.startsWith("/en/"));
    assert.equal(localePath(english, "en"), english);
    assert.equal(localePath(english, "fa"), path);
  }
  assert.equal(stripLocale("/enough"), "/enough");
});

test("assets, API and external URLs keep their original destinations", () => {
  for (const path of ["/api/auth/login", "/admin/", "/pwa/icon.png", "https://example.com", "//example.com", "#comments", "/.well-known/oauth-authorization-server"]) {
    assert.equal(localePath(path, "en"), path);
  }
});

test("URL overrides stale cookies and untrusted locale headers", () => {
  for (const [path, language] of [["/fa/projects", "fa"], ["/en/projects", "en"], ["/en", "en"]]) {
    const response = proxy(new NextRequest(`https://vhouse.org${path}?q=hello`, {
      headers: { cookie: "vhouse-locale=en", "x-vhouse-locale": "en" },
    }));
    assert.equal(response.headers.get("x-middleware-request-x-vhouse-locale"), language);
    if (language === "en") {
      assert.equal(response.headers.get("x-middleware-rewrite"), `https://vhouse.org${stripLocale(path)}?q=hello`);
    } else assert.equal(response.headers.get("x-middleware-rewrite"), `https://vhouse.org/projects?q=hello`);
  }
});

test("detects Persian, Russian and other locales from IANA time zones", () => {
  assert.equal(localeForTimeZone("Asia/Tehran"), "fa");
  assert.equal(localeForTimeZone("Iran"), "fa");
  assert.equal(localeForTimeZone("Europe/Moscow"), "ru");
  assert.equal(localeForTimeZone("Asia/Vladivostok"), "ru");
  assert.equal(localeForTimeZone("America/New_York"), "en");
  assert.equal(localeForTimeZone(undefined), "en");
  assert.equal(new Set(russianTimeZones).size, russianTimeZones.length);
  assert.equal(new Set(persianTimeZones).size, persianTimeZones.length);
  for (const zone of [...persianTimeZones, ...russianTimeZones]) {
    assert.doesNotThrow(() => new Intl.DateTimeFormat("en", { timeZone: zone }));
  }
});

test("redirects unprefixed pages by time zone and preserves explicit language choices", () => {
  for (const [timeZone, locale] of [["Europe/Moscow", "ru"], ["Asia/Tehran", "fa"], ["America/New_York", "en"]]) {
    const response = proxy(new NextRequest("https://vhouse.org/projects?q=1", {
      headers: { cookie: `vhouse-timezone=${encodeURIComponent(timeZone)}` },
    }));
    if (locale === "fa") {
      assert.equal(response.headers.get("x-middleware-request-x-vhouse-locale"), "fa");
      assert.equal(response.headers.get("x-middleware-rewrite"), null);
    } else {
      assert.equal(response.headers.get("location"), `https://vhouse.org/${locale}/projects?q=1`);
    }
  }
  const explicit = proxy(new NextRequest("https://vhouse.org/projects", {
    headers: { cookie: "vhouse-timezone=Europe%2FMoscow; vhouse-locale=en" },
  }));
  assert.equal(explicit.headers.get("location"), "https://vhouse.org/en/projects");
  assert.equal(explicit.headers.get("cache-control"), "private, no-store");
  const withoutZone = proxy(new NextRequest("https://vhouse.org/projects", { headers: { cookie: "vhouse-locale=ru" } }));
  assert.equal(withoutZone.headers.get("location"), "https://vhouse.org/ru/projects");
});

test("a Persian link keeps Persian for visitors outside Iran", () => {
  const visit = (cookie: string) => proxy(new NextRequest("https://vhouse.test/fa/vibe", { headers: { cookie } }));
  assert.equal(visit("vhouse-timezone=Europe%2FLondon").cookies.get("vhouse-locale")?.value, "fa");
  // A language chosen in the switcher always wins.
  assert.equal(visit("vhouse-locale=en").cookies.get("vhouse-locale"), undefined);
});

test("strips every locale prefix and rewrites Russian pages", () => {
  assert.equal(stripLocale("/ru/projects"), "/projects");
  assert.equal(stripLocale("/fa?tab=discussion"), "/?tab=discussion");
  assert.equal(localePath("/ru/projects?q=1", "en"), "/en/projects?q=1");
  assert.equal(localePath("/en/projects?q=1", "ru"), "/ru/projects?q=1");
  assert.equal(localePath("/ru?q=1", "fa"), "/?q=1");
  const response = proxy(new NextRequest("https://vhouse.org/ru/projects?q=1", {
    headers: { cookie: "vhouse-locale=en" },
  }));
  assert.equal(response.headers.get("x-middleware-request-x-vhouse-locale"), "ru");
  assert.equal(response.headers.get("x-middleware-rewrite"), "https://vhouse.org/projects?q=1");
});

test("Russian dictionaries and API messages cover the interface", () => {
  const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort();
  for (const key of Object.keys(persian)) assert.ok(Object.hasOwn(russian, key), key);
  for (const [key, value] of Object.entries(russian)) assert.deepEqual(placeholders(value), placeholders(key), key);
  assert.equal(translator("ru")("Language"), "Язык");
  assert.equal(translator("ru")("Search products"), "Поиск проектов");
  assert.equal(translator("ru")("Ideas"), "Идеи");
  assert.equal(translator("ru")("Plus"), "Плюс");
  assert.equal(apiMessage("این پروژه پیدا نشد.", "fallback", "ru"), "Проект не найден.");
  assert.equal(apiMessage("The email or password is incorrect.", "fallback", "ru"), "Неверная почта или пароль.");
});

test("localized metadata and user-written Russian content identify their language", () => {
  assert.equal(openGraphLocale("fa"), "fa_IR");
  assert.equal(openGraphLocale("en"), "en_US");
  assert.equal(openGraphLocale("ru"), "ru_RU");
  assert.equal(textLanguage("Русский текст о запуске проекта"), "ru");
  assert.equal(textLanguage("متن فارسی دربارهٔ پروژه"), "fa");
  assert.equal(textLanguage("An English update about the project"), "en");
});
