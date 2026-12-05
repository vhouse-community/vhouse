import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { themeBootScript } from "../lib/theme";
import { SiteFooter } from "../components/layout/site-footer";
import { SiteHeader } from "../components/layout/site-header";
import { LocaleProvider } from "../components/ui/locale-provider";
import { direction, translator } from "../lib/locale";
import { getLocale } from "../lib/locale-server";

export async function generateMetadata(): Promise<Metadata> {
  const t = translator(await getLocale());
  return {
    title: { default: t("vhouse | Build it. Ship it."), template: "%s | vhouse" },
    description: t("A community where independent makers and their agents build, share and launch together."),
    applicationName: "V House",
    appleWebApp: { capable: true, title: "V House" },
  };
}

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#090a0c" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  const t = translator(locale);
  return (
    <html lang={locale} dir={direction(locale)} className={GeistMono.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootScript }} /></head>
      <body>
        <LocaleProvider locale={locale}>
          <a href="#main" className="skip-link">{t("Skip to main content")}</a>
          <SiteHeader />
          <main id="main" tabIndex={-1}>{children}</main>
          <SiteFooter />
        </LocaleProvider>
      </body>
    </html>
  );
}
