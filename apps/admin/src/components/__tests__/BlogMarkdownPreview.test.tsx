import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BlogMarkdownPreview } from "../BlogMarkdownPreview";

describe("BlogMarkdownPreview", () => {
  it("renders allowed CommonMark formatting with per-block RTL/LTR direction and safe links", () => {
    const body = [
      "## گزارش",
      "vhouse برای برنامه‌نویسان فارسی‌زبان مفید است، نسخهٔ ۲.۰!\nخط دوم",
      "An English paragraph with فارسی.",
      "- گزینهٔ یک\n- English item",
      "> [منبع](https://example.org/notes)",
      "متن با `const x = 1` درون‌خطی.",
      "```ts\nconst msg = \"<b>می‌نویسم</b>\";\n```",
    ].join("\n\n");

    const html = renderToStaticMarkup(<BlogMarkdownPreview body={body} />);
    const container = document.createElement("div");
    container.innerHTML = html;

    const h2 = container.querySelector("h2");
    expect(h2?.textContent).toBe("گزارش");
    expect(h2?.getAttribute("dir")).toBe("rtl");

    const paragraphs = container.querySelectorAll("p");
    expect(paragraphs[0]?.getAttribute("dir")).toBe("rtl");
    expect(paragraphs[0]?.querySelectorAll("br").length).toBe(1);
    expect(paragraphs[1]?.getAttribute("dir")).toBe("ltr");
    expect(paragraphs[3]?.getAttribute("dir")).toBe("rtl");

    const items = container.querySelectorAll("li");
    expect(items[0]?.getAttribute("dir")).toBe("rtl");
    expect(items[1]?.getAttribute("dir")).toBe("ltr");

    const quote = container.querySelector("blockquote");
    expect(quote?.getAttribute("dir")).toBe("rtl");

    const link = container.querySelector("a");
    expect(link?.getAttribute("href")).toBe("https://example.org/notes");
    expect(link?.getAttribute("rel")).toBe("noopener noreferrer");

    const pre = container.querySelector("pre");
    expect(pre?.getAttribute("dir")).toBe("ltr");
    expect(pre?.textContent).toContain("<b>می‌نویسم</b>");
    expect(pre?.querySelector("b")).toBeNull();

    const inlineCode = paragraphs[3]?.querySelector("code");
    expect(inlineCode?.getAttribute("dir")).toBe("ltr");
  });

  it("renders Crepe default Markdown formats with a vhouse image reference", () => {
    const source = [
      "# Main heading",
      "###### Small heading",
      "~~Removed~~ and **kept**.",
      "| Persian | English |\n| --- | --- |\n| سلام | Hello |",
      "- [x] تمام شد\n- [ ] Next",
      "![Local image](/api/blog-images/cblogimg1234567890123456)",
    ].join("\n\n");

    const html = renderToStaticMarkup(<BlogMarkdownPreview body={source} />);
    const container = document.createElement("div");
    container.innerHTML = html;

    expect(container.querySelector("h1")?.textContent).toBe("Main heading");
    expect(container.querySelector("h6")?.textContent).toBe("Small heading");
    expect(container.querySelector("del")?.textContent).toBe("Removed");
    expect(container.querySelector("table td")?.textContent).toBe("سلام");
    expect(container.querySelector("input[type=checkbox]")?.hasAttribute("disabled")).toBe(true);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("/api/blog-images/cblogimg1234567890123456");
  });

  it("falls back to escaped literal text for raw HTML, remote images and unsafe link schemes", () => {
    const unsafeFixtures = [
      "<script>alert(1)</script>",
      "## Title\n\n[Click](javascript:alert(1))",
      "![alt](https://example.org/img.png)",
      "[creds](https://user:pass@example.org/)",
    ];

    for (const source of unsafeFixtures) {
      const html = renderToStaticMarkup(<BlogMarkdownPreview body={source} />);
      const container = document.createElement("div");
      container.innerHTML = html;

      expect(container.querySelector("script")).toBeNull();
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("a")).toBeNull();
      expect(container.querySelector("h1")).toBeNull();
      expect(container.querySelector("article")?.getAttribute("dir")).toBe("ltr");
      expect(container.textContent).toContain(source);
    }
  });
});
