import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("builders can join Telegram from their project and dashboard", async ({ page }) => {
  test.setTimeout(120_000);
  const invite = page.locator('main a[href="https://t.me/vhousegroup"]');
  await page.goto("/en/projects/daftar");
  await expect(page.getByRole("link", { name: "Follow project", exact: true })).toBeVisible();
  await expect(invite).toHaveCount(0);

  const login = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(login.ok()).toBe(true);
  await page.reload();
  await expect(invite).toHaveAccessibleName("Join the Telegram group");
  await expect(invite).toHaveAttribute("target", "_blank");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/en/profile#dashboard");
  await expect(invite).toBeVisible();
  await page.goto("/en/deployments?project=daftar");
  await expect(invite).toBeVisible();
});

test("MCP review offers Telegram only after publishing a new project", async ({ page }) => {
  const invite = page.locator('main a[href="https://t.me/vhousegroup"]');
  const cover = readFileSync("apps/web/public/previews/daftar.webp").toString("base64");
  const draft = {
    id: "demo", kind: "project", revision: 1, status: "pending",
    expiresAt: new Date(Date.now() + 3600000).toISOString(), payload: { name: "Daftar", images: [{ kind: "cover", data: cover }] },
  };
  await page.route("**/api/agent/drafts/demo", route => route.fulfill({ json: {
    ...draft, result: draft.status === "published" ? { url: "/projects/daftar" } : null,
  } }));
  await page.route("**/api/agent/drafts/demo/confirm", route => {
    draft.status = "published";
    return route.fulfill({ json: { url: "/projects/daftar" } });
  });
  await page.goto("/en/mcp/drafts/demo");
  await expect(page.getByRole("button", { name: "Reject draft" })).toBeVisible();
  await expect(invite).toHaveCount(0);
  await page.getByRole("button", { name: "Confirm and apply" }).click();
  await expect(page.getByRole("link", { name: "View result" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Project published" })).toBeVisible();
  await expect(invite).toBeVisible();
  await expect(page.getByText(/Let’s talk about .*Daftar/)).toBeVisible();
});
