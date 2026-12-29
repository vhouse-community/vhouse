import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { verificationCode } from "./mailbox";

const maker = { email: "maker@vhouse.local", password: "VHouse-demo-2026" };
const screenshot = resolve("apps/web/public/sections/projects-v2.webp");
const signInToPublish = (page: Page) => page.getByRole("button", { name: "Sign in to publish", exact: true });
const publish = (page: Page) => page.getByRole("button", { name: "Publish project", exact: true });

async function fill(page: Page, name: string) {
  await page.getByLabel("Project name", { exact: true }).fill(name);
  await page.getByLabel("Short description", { exact: true }).fill("A small tool for guests");
  await page.getByRole("textbox", { name: "About the project", exact: true }).fill("Written before the maker had an account.");
}

async function addImage(page: Page) {
  await page.getByLabel("Add images").setInputFiles(screenshot);
  await expect(page.getByRole("button", { name: "Remove image 1" })).toBeVisible();
}

async function signInWithEmail(page: Page) {
  await page.getByRole("button", { name: "Continue with email", exact: true }).click();
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill(maker.email);
  await page.getByLabel("Password", { exact: true }).fill(maker.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

/** Every attempt to create a project, so a test can prove that signing in alone publishes nothing. */
function publications(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && new URL(request.url()).pathname === "/api/projects") sent.push(request.url());
  });
  return sent;
}

test("a guest fills the form, signs up with an email code and publishes the same project", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 320, height: 800 });
  const sent = publications(page);
  const handle = "guest-" + Date.now();
  await page.goto("/en/submit");
  await expect(page.getByText("Fill in the form without an account.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Start from a website" })).toHaveCount(0);
  await expect(page.getByLabel("Search by username")).toHaveCount(0);
  await fill(page, "یادداشت مهمان");
  await page.getByRole("combobox", { name: "Development stage" }).click();
  await page.getByRole("option", { name: "Beta", exact: true }).click();
  await page.getByLabel("Project link").fill("https://example.com/");
  await page.locator("summary", { hasText: "More details" }).click();
  await page.getByRole("button", { name: "Add a link" }).click();
  await page.getByLabel("Link 1", { exact: true }).fill("https://t.me/example");
  const technologies = page.getByRole("combobox", { name: "Search technologies" });
  await technologies.fill("Guest Toolkit");
  await technologies.press("Enter");
  await technologies.press("Escape");
  await page.getByRole("button", { name: "Add month" }).click();
  await page.getByLabel("Estimated users").fill("320");
  await expect(signInToPublish(page)).toBeDisabled();
  await addImage(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await signInToPublish(page).click();

  await expect(page).toHaveURL(/\/en\/login\?next=%2Fsubmit$/);
  await page.getByRole("button", { name: "Continue with email", exact: true }).click();
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByLabel("Name", { exact: true }).fill("Guest Maker");
  await page.getByLabel("Username").fill(handle);
  await page.getByLabel("Email").fill(`${handle}@example.test`);
  await page.getByLabel("Password", { exact: true }).fill("Example-password-2026");
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  const code = page.locator('input[autocomplete="one-time-code"]');
  await expect(code).toBeVisible();
  await code.fill(verificationCode(`${handle}@example.test`));
  // Six digits submit themselves.

  await expect(page).toHaveURL(/\/en\/submit$/);
  await expect(page.getByText("Your project is still here.")).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("یادداشت مهمان");
  await expect(page.getByRole("textbox", { name: "About the project", exact: true })).toHaveValue("Written before the maker had an account.");
  await expect(page.getByRole("combobox", { name: "Development stage" })).toContainText("Beta");
  await expect(page.getByLabel("Link 1", { exact: true })).toHaveValue("https://t.me/example");
  await expect(page.getByLabel("Estimated users")).toHaveValue("320");
  await expect(page.getByRole("button", { name: "Remove image 1" })).toBeVisible();
  await expect(publish(page)).toBeEnabled();
  expect(sent).toEqual([]);

  const created = page.waitForResponse((response) => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/projects");
  await publish(page).click();
  const response = await created;
  expect(response.status()).toBe(201);
  const { slug } = await response.json();
  const saved = await (await page.request.get(`/api/projects/${encodeURIComponent(slug)}`)).json();
  expect(saved).toMatchObject({ name: "یادداشت مهمان", stage: "beta", website: "https://example.com/", tags: ["Guest Toolkit"], maker: { handle } });
  expect(saved.images).toHaveLength(1);
  expect(sent).toHaveLength(1);

  await expect(page).toHaveURL(/\/projects\//);
  await page.goto("/en/submit");
  await expect(publish(page)).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("");
});

test("the cup and shared values survive a Google sign-in on another page", async ({ page }) => {
  await page.route("**/api/auth/providers", (route) => route.fulfill({ json: { google: true, github: true } }));
  let next = "";
  await page.route("**/api/auth/oauth/google?*", async (route) => {
    next = new URL(route.request().url()).searchParams.get("next") ?? "";
    expect((await page.request.post("/api/auth/login", { data: maker })).ok()).toBe(true);
    await route.fulfill({ contentType: "text/html", body: `<script>location.replace(${JSON.stringify(next)})</script>` });
  });
  const sent = publications(page);
  await page.goto("/en/submit?cup=vibe&title=Orbit&text=" + encodeURIComponent("Share a map") + "&url=" + encodeURIComponent("https://example.com/orbit"));
  await expect(page.getByRole("main").getByRole("link", { name: "MCP", exact: true })).toHaveAttribute("href", "/en/mcp?task=project");
  await expect(page.getByRole("link", { name: "Published with MCP? Enter it on the cup page." })).toHaveAttribute("href", "/en/vibe?enter=1");
  await expect(page.getByText("Publishing also enters your project in the Vibe Coding Cup.")).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Orbit");
  await expect(page.getByLabel("Short description", { exact: true })).toHaveValue("Share a map");
  await page.getByLabel("Project name", { exact: true }).fill("Orbit two");
  await page.getByRole("textbox", { name: "About the project", exact: true }).fill("A map that friends can share.");
  await addImage(page);
  await page.getByRole("checkbox", { name: /vibe-coded/ }).check();
  await signInToPublish(page).click();
  await page.getByRole("button", { name: "Continue with Google" }).click();

  await expect(page).toHaveURL(/\/en\/submit\?/);
  expect(Object.fromEntries(new URL(next, page.url()).searchParams)).toEqual({
    cup: "vibe", title: "Orbit", text: "Share a map", url: "https://example.com/orbit",
  });
  await expect(page.getByText("Publishing also enters your project in the Vibe Coding Cup.")).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Orbit two");
  await expect(page.getByLabel("Project link")).toHaveValue("https://example.com/orbit");
  await expect(page.getByRole("button", { name: "Remove image 1" })).toBeVisible();
  expect(sent).toEqual([]);

  await expect(page.getByRole("checkbox", { name: /vibe-coded/ })).toBeChecked();
  await page.route("**/api/projects", (route) => route.fulfill({ status: 201, json: { slug: "orbit-two" } }));
  const entered = page.waitForRequest("**/api/vibe/entries");
  await page.getByRole("button", { name: "Publish now", exact: true }).click();
  expect((await entered).postDataJSON()).toEqual({ slug: "orbit-two" });
  // This project does not exist, so the entry fails and the cup page asks for confirmation instead.
  await expect(page).toHaveURL(/\/en\/vibe\?project=orbit-two$/);
  expect(sent).toHaveLength(1);
});

test("a guest hears which images are lost before leaving, and again after signing in", async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (key === "images") throw new DOMException("Full", "QuotaExceededError");
      return put.call(this, value, key);
    };
  });
  await page.goto("/en/submit");
  await fill(page, "Text only");
  await addImage(page);
  await signInToPublish(page).click();
  const alert = page.getByRole("alert").filter({ hasText: "could not keep your images" });
  await expect(alert).toContainText("Your text is saved");
  await expect(page).toHaveURL(/\/en\/submit$/);
  await alert.getByRole("button", { name: "Sign in anyway" }).click();
  await signInWithEmail(page);
  await expect(page).toHaveURL(/\/en\/submit$/);
  await expect(page.getByText("Your browser could not keep the images. Add them again.")).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Text only");
  await expect(publish(page)).toBeDisabled();
});

test("a guest without browser storage is warned before losing the text", async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException("Blocked", "SecurityError"); };
  });
  await page.goto("/en/submit");
  await fill(page, "Nothing kept");
  await addImage(page);
  await signInToPublish(page).click();
  await expect(page.getByRole("alert").filter({ hasText: "Copy your text before signing in" })).toBeVisible();
  await expect(page).toHaveURL(/\/en\/submit$/);
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Nothing kept");
});

test("an unfinished form survives a reload, can be cleared and gives way to a new share", async ({ page }) => {
  await page.goto("/en/submit");
  await page.getByLabel("Project name", { exact: true }).fill("Half done");
  await expect.poll(() => page.evaluate(() => new Promise((done) => {
    const open = indexedDB.open("vhouse-project-draft");
    open.onsuccess = () => {
      const read = open.result.transaction("parts").objectStore("parts").get("fields");
      read.onsuccess = () => { open.result.close(); done(read.result?.fields.name); };
    };
  }))).toBe("Half done");
  await page.reload();
  await expect(page.getByText("We kept your project on this device.")).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Half done");
  await page.goto("/en/submit?title=Another");
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("Another");
  await page.goto("/en/submit");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Clear the form" }).click();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("");
  await page.reload();
  await expect(signInToPublish(page)).toBeVisible();
  await expect(page.getByLabel("Project name", { exact: true })).toHaveValue("");
});

test("editing still needs sign-in and ownership, and the API refuses guests", async ({ page }) => {
  await page.goto("/en/submit?edit=daftar");
  await expect(page).toHaveURL(/\/en\/login\?next=%2Fsubmit%3Fedit%3Ddaftar$/);
  await expect(page.locator('input[name="tagline"]')).toHaveCount(0);
  expect((await page.request.post("/api/projects", { data: { name: "Guest" } })).status()).toBe(401);
  expect((await page.request.patch("/api/projects/daftar", { data: { name: "Guest" } })).status()).toBe(401);
});
