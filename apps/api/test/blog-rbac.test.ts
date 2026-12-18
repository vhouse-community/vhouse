import "reflect-metadata";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { ForbiddenException } from "@nestjs/common";
import express, { type Request } from "express";
import { Database } from "../src/database";
import { newToken, sessionCookie, tokenHash } from "../src/identity";
import { RbacService } from "../src/rbac";

let dir: string;
let db: Database;
let rbac: RbacService;

before(async () => {
  dir = await mkdtemp(join(tmpdir(), "vhouse-blog-rbac-"));
  const path = join(dir, "roles.db");
  await writeFile(path, "");
  process.env.DATABASE_URL = `file:${path}`;
  process.env.COMMUNITY_ADMIN_HANDLES = "";
  const prisma = require.resolve("prisma/build/index.js");
  execFileSync(process.execPath, [prisma, "db", "push", "--schema", "prisma/schema.prisma"], {
    cwd: resolve(__dirname, ".."),
    stdio: "pipe",
  });
  db = new Database();
  rbac = new RbacService(db);
  await rbac.onModuleInit();
});

after(async () => {
  await db?.$disconnect();
  if (dir) await rm(dir, { recursive: true, force: true });
});

async function userWithRole(key: string) {
  return db.user.create({
    data: {
      handle: key,
      email: `${key}@example.test`,
      name: key,
      userRoles: { create: { role: { connect: { key } } } },
    },
  });
}

test("only admin and super_admin can review blogs by default", async () => {
  const expected = { admin: true, super_admin: true, editor: false, viewer: false, moderator: false, member: false };
  for (const [key, canReview] of Object.entries(expected)) {
    const user = await userWithRole(key);
    const access = await rbac.getUserAccess(user.id);
    assert.equal(access.roles[0].permissions.includes("articles.moderate"), canReview, key);
    assert.equal(rbac.hasPermission(access, "articles.moderate"), canReview, key);
  }
});

test("article CRUD, management and admin MCP access do not imply review", async () => {
  const grants = ["articles.read", "articles.create", "articles.update", "articles.delete", "articles.manage", "mcp.admin"];
  for (const permission of grants) {
    const key = permission.replace(".", "_");
    await rbac.createRole({ key, name: key, permissions: ["admin.access", permission] });
    const user = await userWithRole(key);
    const access = await rbac.getUserAccess(user.id);
    assert.ok(rbac.hasPermission(access, permission));
    assert.equal(rbac.hasPermission(access, "articles.moderate"), false, permission);
  }
});

test("a custom review grant requires admin access and revocation applies to an open session", async () => {
  const role = await rbac.createRole({
    key: "reviewer",
    name: "Reviewer",
    permissions: ["articles.moderate"],
  });
  const user = await userWithRole(role.key);
  const token = newToken();
  await db.session.create({
    data: { userId: user.id, tokenHash: tokenHash(token), expiresAt: new Date(Date.now() + 60_000) },
  });
  const request: Request = Object.create(express.request);
  request.cookies = { [sessionCookie]: token };
  const review = () => rbac.requireAdmin(request, "articles.moderate");
  await assert.rejects(review, ForbiddenException);

  await db.userRole.create({
    data: { user: { connect: { id: user.id } }, role: { connect: { key: "editor" } } },
  });
  const { access } = await review();
  assert.ok(access.canUseAdminMcp);

  await db.userRole.delete({ where: { userId_roleId: { userId: user.id, roleId: role.id } } });
  await assert.rejects(review, ForbiddenException);
  const remaining = await rbac.getUserAccess(user.id);
  assert.ok(remaining.canUseAdminMcp);
  assert.ok(rbac.hasPermission(remaining, "articles.manage"));
});
