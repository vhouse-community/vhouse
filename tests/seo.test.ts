import assert from "node:assert/strict";
import test from "node:test";
import robots from "../apps/web/app/robots";
import { directoryMetadata, languages, sectionCopy, sectionMetadata } from "../apps/web/lib/seo";
import { siteUrl, staticRoutes } from "../apps/web/lib/site";

test("public section metadata stays localized and reciprocal", () => {
  for (const { path } of staticRoutes) {
    assert.ok(!["/launches", "/help"].includes(path));
    if (path.endsWith("/docs")) continue;
    const links = languages(path);
    for (const locale of ["fa", "en", "ru"] as const) {
      const [title, description] = sectionCopy(locale, path)!;
      const meta = sectionMetadata(locale, path);
      assert.equal(meta.alternates?.canonical, links[locale]);
      assert.deepEqual(meta.alternates?.languages, links);
      assert.equal(meta.openGraph?.title, title);
      assert.equal(meta.twitter?.description, description);
      assert.ok(meta.openGraph?.images);
    }
  }
});

test("tool pagination keeps unique URLs and excludes free text searches", () => {
  const page = directoryMetadata("ru", "/tools", { page: "2" });
  assert.equal(page.alternates?.canonical, siteUrl("/ru/tools?page=2"));
  assert.deepEqual(directoryMetadata("en", "/tools", { q: "demo" }).robots, { index: false, follow: true });
});

test("private route prefixes do not exclude news and published blog slugs", () => {
  const rules = robots().rules;
  assert.ok(Array.isArray(rules));
  const blocked = rules[0].disallow;
  assert.ok(Array.isArray(blocked));
  for (const prefix of ["", "/en", "/ru", "/fa"]) {
    for (const route of ["/tools/new", "/blog/new", "/blog/drafts"]) {
      assert.ok(blocked.includes(prefix + route + "$"));
      assert.ok(!blocked.includes(prefix + route));
    }
  }
});
