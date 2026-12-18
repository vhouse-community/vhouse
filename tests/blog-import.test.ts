import assert from "node:assert/strict";
import test from "node:test";
import { externalMarkdownImages, importableMarkdown, looksLikeMarkdown, readUtf8Markdown, rewriteMarkdownImages } from "../apps/web/lib/blog-import";

test("Markdown import recognizes Crepe syntax but leaves plain text literal", () => {
  assert.equal(looksLikeMarkdown("A plain sentence with a hyphen - and a hash # in prose."), false);
  for (const input of ["# Heading", "- [x] Done", "*italic*", "~~removed~~", "| A | B |\n| - | - |", "```ts\nconst value = 1\n```", "[Link](https://example.org)", "[Guide][doc]\n\n[doc]: https://example.org"]) {
    assert.equal(looksLikeMarkdown(input), true, input);
    assert.equal(importableMarkdown(input), true, input);
  }
});

test("Markdown import rejects raw HTML, remote images and oversized documents", () => {
  assert.equal(importableMarkdown("<script>alert(1)</script>"), false);
  assert.equal(importableMarkdown("![remote](https://example.org/image.png)"), false);
  assert.equal(importableMarkdown("![local](/api/blog-images/abcdefgh12345678)"), true);
  assert.equal(importableMarkdown("# " + "a".repeat(12001)), false);
});

test("UTF-8 Markdown files decode strictly and remain bounded", () => {
  assert.equal(readUtf8Markdown(new Uint8Array([0x23, 0x20, 0x58])), "# X");
  assert.equal(readUtf8Markdown(new Uint8Array([0xc3, 0x28])), null);
  assert.equal(readUtf8Markdown(new Uint8Array(48 * 1024 + 1)), null);
});

test("external Markdown images are listed once and replaced with vhouse uploads", () => {
  const source = [
    "A paragraph.",
    "",
    "![A](https://images.example/a.png)",
    "",
    "![B][shared] and [the source][shared]",
    "",
    "[shared]: https://images.example/b.png",
  ].join("\n");
  const images = externalMarkdownImages(source);
  assert.deepEqual(images, ["https://images.example/a.png", "https://images.example/b.png"]);
  const rewritten = rewriteMarkdownImages(source, new Map([
    [images[0], "/api/blog-images/abcdefgh12345678"],
    [images[1], "/api/blog-images/ijklmnop12345678"],
  ]));
  assert.ok(rewritten);
  assert.equal(rewritten.includes("![A](/api/blog-images/abcdefgh12345678)"), true);
  assert.equal(rewritten.includes("![B](/api/blog-images/ijklmnop12345678)"), true);
  assert.equal(rewritten.includes("[the source][shared]"), true);
  assert.equal(importableMarkdown(rewritten), true);
});

test("external Markdown images stay pending when a local copy is missing", () => {
  const source = "![A](https://images.example/a.png)";
  assert.equal(rewriteMarkdownImages(source, new Map()), null);
  assert.deepEqual(externalMarkdownImages("![local](/api/blog-images/abcdefgh12345678)"), []);
});

test("a nested image definition uses the first destination and preserves its caption", () => {
  const source = '![Screenshot][shot]\n\n> [shot]: ./screen.png "Homepage"\n\n[shot]: https://example.org/other';
  assert.deepEqual(externalMarkdownImages(source), ["./screen.png"]);
  const rewritten = rewriteMarkdownImages(source, new Map([["./screen.png", "/api/blog-images/screenshot"]]));
  assert.ok(rewritten && importableMarkdown(rewritten));
  assert.match(rewritten, /!\[Screenshot\]\(\/api\/blog-images\/screenshot "Homepage"\)/);
});
