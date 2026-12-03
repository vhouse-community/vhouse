import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/atkinson-hyperlegible-next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { themeBootScript } from "../lib/theme";
import { SiteFooter } from "../components/layout/site-footer";
import { SiteHeader } from "../components/layout/site-header";

export const metadata: Metadata = {
  title: { default: "vhouse | Build it. Ship it.", template: "%s | vhouse" },
  description: "A community for makers turning ideas into products.",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#090a0c" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" dir="ltr" className={GeistMono.variable} suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeBootScript }} /></head>
      <body>
        <a href="#main" className="skip-link">Skip to main content</a>
        <SiteHeader />
        <main id="main" tabIndex={-1}>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
