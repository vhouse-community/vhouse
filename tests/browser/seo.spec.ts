import { seedDirectoryTools } from "./tool-fixture";
import { expect, test } from "@playwright/test";

test.use({ javaScriptEnabled: false });

let cleanup: (() => void) | undefined;
test.beforeAll(() => {
  cleanup = seedDirectoryTools(Array.from({ length: 25 }, (_, i) => ({
    slug: "seo-fixture-" + i, name: "Test editor " + i,
  })));
});
test.afterAll(() => cleanup?.());

for (const [locale, prefix] of [["fa", ""], ["en", "/en"], ["ru", "/ru"]] as const) {
  test(`anonymous crawl without JavaScript in ${locale}`, async ({ page, request }) => {
    test.setTimeout(120_000);
    const sitemap = await (await request.get("/sitemap.xml")).text();
    const visit = async (path: string) => {
      const response = await page.goto(prefix + path, { waitUntil: "domcontentloaded" });
      expect(response?.status(), path).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.locator("html")).toHaveAttribute("dir", locale === "fa" ? "rtl" : "ltr");
      await expect(page.locator("main h1").first()).toBeVisible();
      const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
      const url = new URL(canonical!);
      expect(url.pathname + url.search).toBe(prefix + path);
      if (!url.search) expect(sitemap).toContain(`<loc>${canonical}</loc>`);
      for (const [lang, segment] of [["fa",""], ["en","/en"], ["ru","/ru"], ["x-default",""]]) {
        await expect(page.locator(`link[hreflang="${lang}"]`)).toHaveAttribute("href", url.origin + segment + path);
      }
      await expect(page.locator('meta[name=robots][content*=noindex]')).toHaveCount(0);
      const image = new URL((await page.locator('meta[property="og:image"]').first().getAttribute("content"))!);
      if (["/", "/blog", "/tools"].includes(path)) {
        expect(image.pathname).toBe(`/share/${locale}${path === "/" ? "/home" : path}`);
        expect(image.searchParams.get("v")).toBe("2");
      }
      const png = await request.get(image.pathname + image.search);
      expect(png.status(), image.pathname).toBe(200);
      expect(png.headers()["content-type"]).toContain("image/png");
      const data = await png.body();
      expect([data.readUInt32BE(16), data.readUInt32BE(20)]).toEqual([1200, 630]);
    };
    await visit("/");
    await visit("/blog");
    const post = "/blog/vhouse-launch-notes";
    await expect(page.locator(`main a[href="${prefix + post}"]`)).toBeVisible();
    await visit(post);
    await expect(page.locator("main article[lang=fa]")).toContainText("انتشار محصول مستقل");
    await visit("/tools");
    const item = page.locator('main article h2 a').first();
    await expect(item).toBeVisible();
    const href = await item.getAttribute("href");
    expect(href).toMatch(new RegExp("^" + prefix + "/tools/seo-fixture-"));
    await expect(page.locator(`main a[href="${prefix}/tools?page=2"]`)).toBeVisible();
    await visit("/tools?page=2");
    await expect(item).toBeVisible();
    await expect(item).not.toHaveAttribute("href", href!);
    await visit(href!.slice(prefix.length));
    await expect(page.locator("main")).toContainText("Plain text tool details");
    await visit("/tools/news");
    await visit("/tools/ai");
    await expect(page.locator("main h1")).toHaveText(({ fa: "ابزارهای هوش مصنوعی برای سازنده‌ها", en: "AI tools for builders", ru: "ИИ-инструменты для разработчиков" })[locale]);
  });
}
