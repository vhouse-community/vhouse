import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import { SiteFooter } from "../components/layout/site-footer";
import { SiteHeader } from "../components/layout/site-header";

export const metadata: Metadata = {
  title: { default: "ShipIR | بساز. منتشر کن.", template: "%s | ShipIR" },
  description: "جامعه‌ای برای سازنده‌ها، توسعه‌دهنده‌ها و آدم‌هایی که ایده‌هاشون رو به محصول تبدیل می‌کنن.",
};

export const viewport: Viewport = { viewportFit: "cover", themeColor: "#090a0c" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <a href="#main" className="skip-link">رفتن به محتوای اصلی</a>
        <SiteHeader />
        <main id="main" tabIndex={-1}>{children}</main>
        <SiteFooter />
      </body>
    </html>
  );
}
