import { expect, test } from "@playwright/test";
import { register } from "./mailbox";

test("a test invitation takes a guest from the homepage to an owner response", async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 320, height: 800 });
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  const project = "hamnevesht";
  const title = "Try publishing a short note";
  const feedback = "I found the editor and created a note, but the publish label was unclear.";
  const replyText = "Thanks. I will clarify the publish label.";
  const ownerLogin = await page.request.post("/api/auth/login", {
    data: { email: "maker@vhouse.local", password: "VHouse-demo-2026" },
  });
  expect(ownerLogin.ok()).toBeTruthy();
  await page.goto(`/en/projects/${project}`);
  const request = page.getByRole("region", { name: "Test this project" });
  const create = request.getByRole("button", { name: "Create test request" });
  const testTitle = request.getByLabel("Test title");
  await expect(create).toBeVisible();
  await expect(testTitle).toBeHidden();
  await expect(page.getByLabel("Share message")).toBeHidden();
  await expect(page.getByLabel("Embed format")).toBeHidden();
  await create.press("Enter");
  await expect(testTitle).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await request.getByRole("button", { name: "Cancel" }).click();
  await expect(testTitle).toBeHidden();
  await expect(create).toBeFocused();
  await create.click();
  await testTitle.fill(title);
  await request.getByLabel("Task and question").fill("Create a note and tell us where you expect to publish it.");
  await request.getByLabel("Who should test?").fill("Independent writers");
  await request.getByLabel("Demo link").fill("https://example.com");
  await request.getByRole("button", { name: "Publish test request" }).click();
  const threadLink = request.getByRole("link", { name: title });
  await expect(threadLink).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  const postId = (await threadLink.getAttribute("href"))!.split("/").at(-1)!;
  const postApi = `/api/posts/${postId}`;
  const duplicate = await page.request.post("/api/posts/test-requests", { data: {
    title, projectSlug: project, body: "Try the existing project.", audience: "Writers",
    demoUrl: "https://example.com", minutes: 5, target: 10,
  } });
  expect(duplicate.status()).toBe(409);
  expect((await page.request.post(`${postApi}/test-results`, { data: { body: feedback } })).status()).toBe(403);
  await page.getByRole("button", { name: "Launch kit" }).click();
  await page.getByLabel("Channel").selectOption("telegram");
  await page.getByRole("button", { name: "Copy message and link" }).click();
  const invitation = new URL((await page.evaluate(() => navigator.clipboard.readText())).split("\n").at(-1)!);
  expect(invitation.pathname).toBe(`/en/community/posts/${postId}`);
  expect(invitation.searchParams.get("utm_campaign")).toBe("test_request");
  expect(invitation.searchParams.get("utm_source")).toBe("telegram");
  const image = await page.getByRole("link", { name: "Download project image" }).getAttribute("href");
  expect((await page.request.get(image!)).headers()["content-type"]).toContain("image/png");

  const testerContext = await browser.newContext({ baseURL, viewport: { width: 390, height: 840 } });
  try {
    const tester = await testerContext.newPage();
    await tester.goto("/en");
    await tester.getByRole("link", { name: "Test new projects" }).click();
    await expect(tester.getByRole("region", { name: "Open test requests" }).getByRole("link", { name: title })).toBeVisible();
    await tester.goto(invitation.href);
    const input = tester.getByLabel("What happened in your test?");
    await input.fill(feedback);
    const login = tester.getByRole("link", { name: "Sign in to submit feedback" });
    const destination = new URL(await login.getAttribute("href") ?? "", baseURL).searchParams.get("next");
    expect(destination).toContain("utm_source=telegram");
    await login.click();
    const handle = "test-feedback-" + Date.now();
    const account = { name: "Preview Tester", handle, email: `${handle}@example.test`, password: "Preview-tester-2026" };
    await register(tester.request, account);
    expect((await tester.request.post("/api/auth/logout")).ok()).toBe(true);
    await tester.getByRole("button", { name: "Continue with email", exact: true }).click();
    await tester.getByRole("button", { name: "Sign in", exact: true }).click();
    await tester.getByLabel("Email", { exact: true }).fill(account.email);
    await tester.getByLabel("Password", { exact: true }).fill(account.password);
    await tester.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(tester).toHaveURL(new URL(destination!, baseURL).href);
    await expect(input).toHaveValue(feedback);
    await tester.getByRole("button", { name: "Submit test feedback" }).click();
    await expect(tester.getByRole("link", { name: "View your feedback" })).toBeVisible();
    await expect(tester.getByText("1 of 10 responses")).toBeVisible();
    expect(await (await tester.request.post(`${postApi}/test-results`, { data: { body: feedback } })).json())
      .toMatchObject({ created: false });
    expect((await (await tester.request.get("/api/posts/test-inbox")).json()).items).toEqual([]);

    await page.goto("/en/profile#feedback-inbox");
    const inbox = page.getByRole("region", { name: "Feedback inbox" });
    await expect(inbox.getByText(feedback)).toBeVisible();
    await inbox.getByRole("button", { name: "Helpful feedback" }).click();
    await expect(inbox.getByRole("button", { name: "Helpful feedback" })).toHaveAttribute("aria-pressed", "true");
    const open = inbox.getByRole("link", { name: "Open feedback thread" });
    const replyId = (await open.getAttribute("href"))!.split("#reply-")[1];
    await open.click();
    await page.locator(`[id="reply-${replyId}"]`).getByRole("button", { name: "Reply", exact: true }).click();
    await page.getByLabel("Your reply").fill(replyText);
    await page.getByRole("button", { name: "Post reply" }).click();
    await expect(page.getByText(replyText)).toBeVisible();
    const notifications = await (await tester.request.get("/api/hub/notifications")).json();
    expect(notifications.some((notice: { href: string }) => notice.href === `/community/posts/${postId}#replies`)).toBe(true);
    await tester.goto(invitation.href);
    await expect(tester.getByText(replyText)).toBeVisible();

    await page.goto(`/en/projects/${project}`);
    await request.getByRole("button", { name: "Close test request" }).click();
    await expect(request.getByRole("link", { name: title })).toHaveCount(0);
    await expect(create).toBeVisible();
    await expect(testTitle).toBeHidden();
    await tester.reload();
    await expect(tester.getByText("This test request is closed.")).toBeVisible();
    expect((await tester.request.post(`${postApi}/test-results`, { data: { body: feedback } })).status()).toBe(409);
    await tester.goto("/en");
    await expect(tester.getByRole("link", { name: "Test new projects" })).toHaveCount(0);
  } finally { await testerContext.close(); }
});
