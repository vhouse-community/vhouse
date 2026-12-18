import assert from "node:assert/strict";
import sharp from "sharp";
import { test } from "node:test";
import { startTestApp } from "./test-app";
import { pruneUnreferenced } from "../src/blog-images";
import { Database } from "../src/database";
import { registerAccount, verificationMailbox } from "./auth-helpers";

test("Private blog image uploads", { timeout: 120000 }, async t => {
  process.env.NODE_ENV = "test";
  process.env.COMMUNITY_ADMIN_HANDLES = "";
  process.env.BLOG_SUBMISSIONS_ENABLED = "true";
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const mailbox = verificationMailbox(t);
  const path = "/me/blog-images";

  function request(cookie: string, target = path, method = "GET", data?: object) {
    return fetch(base + target, {
      method,
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  }
  async function register(handle: string) {
    const cookie = await registerAccount(mailbox, (target, data) => request("", target, "POST", data), {
      handle, name: handle, email: handle + "@example.test", password: "test-password-123",
    });
    const user = await db.user.findUniqueOrThrow({ where: { handle } });
    return { id: user.id, cookie };
  }

  const owner = await register("image-owner");
  const other = await register("image-other");
  const png = await sharp({ create: { width: 32, height: 16, channels: 3, background: "#805610" } }).png().toBuffer();

  await t.test("uploads require a session and valid bounded raster bytes", async () => {
    assert.equal((await request("", path, "POST", { data: png.toString("base64") })).status, 401);
    for (const data of ["!not-base64!", Buffer.from("not an image").toString("base64"), Buffer.from("<svg></svg>").toString("base64")]) {
      assert.equal((await request(owner.cookie, path, "POST", { data })).status, 400);
    }
    assert.equal((await request(owner.cookie, path, "POST", { data: "A".repeat(4_200_000) })).status, 413);
    const large = Buffer.concat([png, Buffer.alloc(2_400_000)]);
    assert.equal((await request(owner.cookie, path, "POST", { data: large.toString("base64") })).status, 201);
    const wide = await sharp({ create: { width: 6001, height: 1, channels: 3, background: "#fff" } }).png().toBuffer();
    assert.equal((await request(owner.cookie, path, "POST", { data: wide.toString("base64") })).status, 400);
  });

  await t.test("uploads are decoded, normalized and private until referenced", async () => {
    const uploaded = await request(owner.cookie, path, "POST", { data: png.toString("base64") });
    assert.equal(uploaded.status, 201);
    const { id, url, width, height } = await uploaded.json();
    assert.match(url, new RegExp(`^/api/blog-images/${id}$`));
    assert.equal(width, 32);
    assert.equal(height, 16);

    const own = await request(owner.cookie, `/blog-images/${id}`);
    assert.equal(own.status, 200);
    assert.equal(own.headers.get("content-type"), "image/webp");
    assert.match(own.headers.get("cache-control") ?? "", /no-store/);
    const bytes = Buffer.from(await own.arrayBuffer());
    assert.equal(bytes.toString("ascii", 0, 4), "RIFF");
    assert.equal(bytes.toString("ascii", 8, 12), "WEBP");
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 404);
    assert.equal((await request("", `/blog-images/${id}`)).status, 404);
  });

  await t.test("concurrent uploads cannot take the last daily slot twice", async () => {
    await db.blogImage.createMany({ data: Array.from({ length: 99 }, () => ({
      authorId: other.id, data: Buffer.from("fixture"), width: 1, height: 1,
    })) });
    const results = await Promise.all([1, 2].map(() => request(other.cookie, path, "POST", { data: png.toString("base64") })));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 429]);
  });

  await t.test("image visibility follows submission moderation and the published content version", async () => {
    const uploaded = await request(owner.cookie, path, "POST", { data: png.toString("base64") });
    const { id, url } = await uploaded.json();
    const body = `A blog with a local image.\n\n![Local copy](${url})`;
    assert.equal((await request(other.cookie, "/me/blogs", "POST", { body })).status, 400);
    assert.equal((await request(other.cookie, "/me/blogs", "POST", {
      body: `![copy][ref]\n\n[ref]: ${url}\n[ref]: /api/blog-images/absentimage`,
    })).status, 400);
    const created = await request(owner.cookie, "/me/blogs", "POST", {
      title: "Image review", summary: "Checking image review access", body,
      proposedSlug: "image-review", projectSlug: "",
    });
    assert.equal(created.status, 201);
    const draft = await created.json();
    assert.deepEqual(await db.blogImageReference.findMany({
      where: { submissionId: draft.id }, select: { imageId: true, revision: true },
    }), [{ imageId: id, revision: 1 }]);
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 404);

    const reviewer = await register("image-reviewer");
    const reader = await register("image-reader");
    const moderatorRole = await db.role.create({ data: {
      key: "image_moderator", name: "Image moderator", permissions: ["admin.access", "articles.moderate"],
    } });
    const readerRole = await db.role.create({ data: {
      key: "image_reader", name: "Image reader", permissions: ["admin.access", "articles.read"],
    } });
    await db.userRole.createMany({ data: [
      { userId: reviewer.id, roleId: moderatorRole.id },
      { userId: reader.id, roleId: readerRole.id },
    ] });

    assert.equal((await request(reader.cookie, `/blog-images/${id}`)).status, 404);
    assert.equal((await request(reviewer.cookie, `/blog-images/${id}`)).status, 404);
    assert.equal((await request(owner.cookie, `/me/blogs/${draft.id}/submit`, "POST", { revision: 1 })).status, 200);
    assert.equal((await request(reviewer.cookie, `/blog-images/${id}`)).status, 200);
    await db.blogImageReference.updateMany({ where: { submissionId: draft.id }, data: { revision: 2 } });
    assert.equal((await request(reviewer.cookie, `/blog-images/${id}`)).status, 404);
    assert.equal((await request(reviewer.cookie, `/admin/blog-submissions/${draft.id}/review`, "POST", {
      decision: "approve", revision: 1,
    })).status, 409);
    assert.equal((await request("", `/blog-images/${id}`)).status, 404);
    await db.blogImageReference.updateMany({ where: { submissionId: draft.id }, data: { revision: 1 } });
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 404);

    const approved = await request(reviewer.cookie, `/admin/blog-submissions/${draft.id}/review`, "POST", {
      decision: "approve", revision: 1,
    });
    assert.equal(approved.status, 200);
    const article = await db.article.findUniqueOrThrow({ where: { slug: "image-review" } });
    assert.equal(await db.blogImageReference.count({
      where: { imageId: id, articleId: article.id, contentVersion: article.contentVersion },
    }), 1);
    assert.equal((await request("", `/blog-images/${id}`)).status, 200);
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 200);
    await db.article.update({ where: { id: article.id }, data: { premium: true } });
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 404);
    await db.subscription.create({ data: {
      userId: other.id, status: "trial", expiresAt: new Date(Date.now() + 60_000),
    } });
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 200);
    await db.subscription.update({ where: { userId: other.id }, data: { expiresAt: new Date(0) } });
    assert.equal((await request(other.cookie, `/blog-images/${id}`)).status, 404);
    assert.equal((await request(reader.cookie, `/blog-images/${id}`)).status, 200);
    await db.article.update({ where: { id: article.id }, data: { premium: false, published: false } });
    assert.equal((await request("", `/blog-images/${id}`)).status, 404);
    await db.article.update({ where: { id: article.id }, data: { published: true } });

    const next = await request(owner.cookie, "/me/blogs", "POST", { articleId: article.id, projectSlug: "" });
    assert.equal(next.status, 201);
    const nextDraft = await next.json();
    const replacement = await (await request(owner.cookie, path, "POST", { data: png.toString("base64") })).json();
    const replacementPath = `/blog-images/${replacement.id}`;
    const saved = await request(owner.cookie, `/me/blogs/${nextDraft.id}`, "PATCH", {
      revision: 1, body: `The revised article.\n\n![Replacement](${replacement.url})`,
    });
    assert.equal(saved.status, 200);
    assert.equal((await request(owner.cookie, `/me/blogs/${nextDraft.id}/submit`, "POST", { revision: 2 })).status, 200);
    assert.equal((await request("", `/blog-images/${id}`)).status, 200);
    assert.equal((await request("", replacementPath)).status, 404);
    assert.equal((await request(reviewer.cookie, replacementPath)).status, 200);
    assert.equal((await request(owner.cookie, `/me/blogs/${nextDraft.id}/withdraw`, "POST", { revision: 2 })).status, 200);
    assert.equal((await request(reviewer.cookie, replacementPath)).status, 404);
    assert.equal((await request(owner.cookie, `/me/blogs/${nextDraft.id}/submit`, "POST", { revision: 3 })).status, 200);
    assert.equal((await request(reviewer.cookie, `/admin/blog-submissions/${nextDraft.id}/review`, "POST", {
      decision: "approve", revision: 3,
    })).status, 200);
    const revised = await db.article.findUniqueOrThrow({ where: { id: article.id } });
    assert.equal(revised.contentVersion, 2);
    assert.equal((await request("", replacementPath)).status, 200);
    assert.equal(await db.blogImageReference.count({ where: { imageId: id, articleId: article.id } }), 0);
    assert.equal((await request("", `/blog-images/${id}`)).status, 404);
    assert.equal((await request(owner.cookie, `/blog-images/${id}`)).status, 200);
  });

  await t.test("unreferenced uploads older than seven days are pruned", async () => {
    const orphan = await db.blogImage.create({ data: {
      authorId: owner.id, mimeType: "image/webp", data: Buffer.from("old"), width: 1, height: 1,
      createdAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000),
    } });
    await pruneUnreferenced(db);
    assert.equal(await db.blogImage.findUnique({ where: { id: orphan.id } }), null);
  });
});
