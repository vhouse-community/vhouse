import { expect, test, type Page } from "@playwright/test";

async function gallery(page: Page) {
  const projects = (await (await page.request.get("/api/projects")).json()).filter((project: { images?: unknown[] }) => !project.images?.length).sort((a: { votes: number }, b: { votes: number }) => b.votes - a.votes);
  const first = { ...projects[0], images: [
    { id: "icon", kind: "icon", url: "/pwa/vhouse-transparent-192.png" },
    { id: "one", kind: "mobile", url: "/previews/ritm.webp" },
    { id: "two", kind: "web", url: "/previews/atlas.webp" },
  ] };
  await page.route(/\/api\/projects(\?|$)/, (route) => route.fulfill({ json: [first, ...projects.slice(1, 4)] }));
  return { first, projects };
}

test("Explore opens from the dock and separates image controls from project navigation", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(login.ok()).toBeTruthy();
  const { first, projects } = await gallery(page);
  await page.goto("/en/projects");
  const tabs = page.getByRole("navigation", { name: "Bottom navigation" });
  const explore = tabs.getByRole("link", { name: "Explore", exact: true });
  await explore.click();
  await expect(explore).toHaveAttribute("aria-current", "page");
  const reel = page.getByRole("article", { name: first.name });
  await expect(reel).toBeInViewport();
  await expect(reel.getByRole("button", { name: "Play images" })).toBeVisible();
  await expect(reel.getByRole("link", { name: "Details" })).toHaveAttribute("href", "/en/projects/" + first.slug);
  await expect(reel.getByRole("link", { name: "Visit website" })).toHaveAttribute("href", first.website);
  await reel.getByRole("button", { name: "Next image" }).click();
  await expect(reel.getByRole("button", { name: "Image 2", exact: true })).toHaveAttribute("aria-current", "true");
  await reel.getByRole("button", { name: /View Image 2/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("heading", { name: first.name })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const vote = reel.getByRole("button", { name: /Vote for/ });
  await vote.click();
  await expect(vote).toHaveAttribute("aria-pressed", String(!first.voted));
  await page.getByRole("region", { name: "Explore projects" }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("heading", { name: projects[1].name })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Next image" })).toHaveCount(0);
  await page.keyboard.press("ArrowUp");
  await expect(reel).toBeInViewport();
});

test.describe("RTL touch navigation", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, contextOptions: { reducedMotion: "reduce" } });

  test("swiping right changes the image and swiping up changes the project", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "vhouse-locale", value: "fa", url: baseURL! }]);
    const { projects } = await gallery(page);
    await page.goto("/explore");
    await expect(page.getByRole("link", { name: "کشف", exact: true })).toHaveAttribute("aria-current", "page");
    const galleryArea = page.getByRole("group", { name: "تصاویر پروژه" });
    await expect(galleryArea).toBeVisible();
    const box = (await galleryArea.boundingBox())!;
    const client = await context.newCDPSession(page);
    async function swipe(x: number, y: number, dx: number, dy: number) {
      for (let i = 0; i <= 10; i++) {
        await client.send("Input.dispatchTouchEvent", {
          type: i ? "touchMove" : "touchStart",
          touchPoints: [{ x: x + dx * i / 10, y: y + dy * i / 10 }],
        });
      }
      await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
    await swipe(120, box.y + box.height / 2, 150, 0);
    await expect(page.getByRole("button", { name: "تصویر ۲", exact: true })).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await swipe(190, box.y + box.height - 5, 0, -box.height + 10);
    await expect(page.getByRole("heading", { name: projects[1].name })).toBeInViewport();
  });
});

test("desktop Explore filters projects and resets the reel position", async ({ page, context, baseURL }) => {
  await context.addCookies([{ name: "vhouse-locale", value: "en", url: baseURL! }]);
  await page.setViewportSize({ width: 1280, height: 800 });
  const { first, projects } = await gallery(page);
  await page.goto("/en/explore");
  await expect(page.getByRole("progressbar", { name: "Project level progress" })).toBeVisible();
  await page.getByRole("button", { name: "Next project" }).click();
  await expect(page.getByRole("heading", { name: projects[1].name })).toBeInViewport();
  await page.getByRole("button", { name: "Search projects" }).click();
  const search = page.getByRole("searchbox");
  await search.fill("nonexistent-query-123456789");
  await expect(page.getByText("No projects match these filters.")).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("heading", { name: first.name })).toBeInViewport();
  await expect(page.getByRole("button", { name: "All categories" })).toBeFocused();
  await page.getByRole("button", { name: "Search projects" }).click();
  await search.fill(first.name);
  await expect(page.getByRole("heading", { name: first.name })).toBeInViewport();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(page.getByRole("heading", { name: first.name })).toBeInViewport();
});
