import assert from "node:assert/strict";
import test from "node:test";
import { projectMetadata, projectPreviewUrl } from "../src/project-link-preview";

test("extracts bounded, editable text and resolves a suggested image", () => {
  const page = projectPreviewUrl("https://example.com/products/app#features");
  assert.equal(page.href, "https://example.com/products/app");
  const metadata = projectMetadata(`<!doctype html><html><head>
    <title>Fallback</title>
    <meta property="og:title" content="Notes &amp; Teams">
    <meta name="description" content="A shared notebook for independent teams.">
    <meta property="og:image" content="/assets/cover.png">
    </head><body></body></html>`, page);
  assert.deepEqual(metadata, {
    name: "Notes & Teams", tagline: "A shared notebook for independent teams.",
    description: "A shared notebook for independent teams.", imageUrl: "https://example.com/assets/cover.png",
  });
  assert.equal(projectMetadata(`<head><title>${"a".repeat(90)}</title></head>`, page).name.length, 80);
});

test("rejects unsupported destinations and ignores an unsafe image", () => {
  for (const url of ["https://localhost/", "https://127.0.0.1/", "http://[::1]/",
    "http://router.local/", "https://example.com:8443/", "https://user@example.com/", "file:///page"]) {
    assert.throws(() => projectPreviewUrl(url));
  }
  assert.equal(projectMetadata('<head><meta property="og:image" content="data:image/svg+xml,test"></head>',
    new URL("https://example.com")).imageUrl, undefined);
});
