import type { MetadataRoute } from "next";
import { cookies } from "next/headers";
import { activeLocaleCookie, direction, localeCookie, localeForTimeZone, timeZoneCookie, translator, type Locale } from "../lib/locale";

const icon = (size: number, purpose: "any" | "maskable" | "monochrome" = "any", name = `icon-${purpose}-${size}`) =>
  ({ src: `/pwa/${name}.png`, sizes: `${size}x${size}`, type: "image/png", purpose });

function preference(value?: string): Locale | undefined {
  return value === "fa" || value === "en" || value === "ru" ? value : undefined;
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const store = await cookies();
  const timeZone = store.get(timeZoneCookie)?.value;
  const locale = preference(store.get(localeCookie)?.value) ?? preference(store.get(activeLocaleCookie)?.value) ?? (timeZone ? localeForTimeZone(timeZone) : "fa");
  const t = translator(locale);
  return {
    id: "/",
    name: "V House",
    short_name: "V House",
    description: t("Discover projects and build with the Iranian maker community."),
    lang: locale,
    dir: direction(locale),
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#090a0c",
    theme_color: "#090a0c",
    categories: ["social", "productivity", "developer tools", "business"],
    prefer_related_applications: false,
    launch_handler: { client_mode: ["navigate-existing", "auto"] },
    icons: [
      ...[48, 72, 96, 128, 144, 152, 192, 256, 384, 512].map((size) => icon(size)),
      icon(192, "maskable"),
      icon(512, "maskable"),
      icon(512, "monochrome"),
    ],
    screenshots: [
      ...(["home", "projects", "project", "community"] as const).map((page) => ({
        src: `/pwa/screenshots/narrow-${page}.webp`, sizes: "1080x1920", type: "image/webp", form_factor: "narrow" as const,
        label: t({ home: "Build it. Ship it.", projects: "Projects", project: "Project", community: "Community" }[page]),
      })),
      ...(["home", "project"] as const).map((page) => ({
        src: `/pwa/screenshots/wide-${page}.webp`, sizes: "1920x1080", type: "image/webp", form_factor: "wide" as const,
        label: t({ home: "Build it. Ship it.", project: "Project" }[page]),
      })),
    ],
    shortcuts: [
      { name: t("Projects"), short_name: t("Projects"), url: "/projects?source=shortcut", icons: [{ src: "/pwa/shortcut-projects.png", sizes: "96x96", type: "image/png" }] },
      { name: t("List a project"), short_name: t("New project"), url: "/submit?source=shortcut", icons: [{ src: "/pwa/shortcut-submit.png", sizes: "96x96", type: "image/png" }] },
      { name: t("Community"), short_name: t("Community"), url: "/community?source=shortcut", icons: [{ src: "/pwa/shortcut-community.png", sizes: "96x96", type: "image/png" }] },
      { name: t("Profile"), short_name: t("Profile"), url: "/profile?source=shortcut", icons: [{ src: "/pwa/shortcut-profile.png", sizes: "96x96", type: "image/png" }] },
    ],
    share_target: { action: "/submit", method: "GET", params: { title: "title", text: "text", url: "url" } },
  };
}
