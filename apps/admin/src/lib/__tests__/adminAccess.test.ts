import { describe, expect, it } from "vitest";
import {
  canAccessResource,
  filterAccessibleResources,
  hasAnyPermission,
  hasPermission,
  isSuperAdmin,
  type AdminIdentity,
} from "../adminAccess";

describe("adminAccess multi-role helpers", () => {
  it("grants full access to super_admin", () => {
    const identity: AdminIdentity = {
      id: "u1",
      isAdmin: true,
      isSuperAdmin: true,
      roleKeys: ["super_admin"],
      permissions: [],
    };
    expect(isSuperAdmin(identity)).toBe(true);
    expect(hasPermission(identity, "rbac.manage")).toBe(true);
    expect(hasPermission(identity, "articles.delete")).toBe(true);
    expect(canAccessResource("rbac", identity)).toBe(true);
    expect(canAccessResource("newsletter", identity)).toBe(true);
  });

  it("combines permissions from multiple assigned roles and expands .manage", () => {
    const identity: AdminIdentity = {
      id: "u2",
      isAdmin: true,
      roleKeys: ["editor", "moderator"],
      roles: [
        {
          id: "r1",
          key: "editor",
          name: "سردبیر",
          color: "purple",
          isSystem: true,
          permissions: ["admin.access", "articles.manage"],
        },
        {
          id: "r2",
          key: "moderator",
          name: "ناظر",
          color: "blue",
          isSystem: true,
          permissions: ["posts.manage", "reports.read"],
        },
      ],
      permissions: ["admin.access", "articles.manage", "posts.manage", "reports.read"],
    };

    expect(hasPermission(identity, "articles.create")).toBe(true);
    expect(hasPermission(identity, "articles.delete")).toBe(true);
    expect(hasPermission(identity, "articles.moderate")).toBe(false);
    expect(hasPermission(identity, "posts.update")).toBe(true);
    expect(hasPermission(identity, "reports.read")).toBe(true);
    expect(hasPermission(identity, "reports.update")).toBe(false);
    expect(hasAnyPermission(identity, ["rbac.manage", "posts.delete"])).toBe(true);

    const visible = filterAccessibleResources(
      [
        { name: "articles" },
        { name: "posts" },
        { name: "reports" },
        { name: "rbac" },
        { name: "newsletter" },
      ],
      identity,
    ).map((r) => r.name);

    expect(visible).toEqual(["articles", "posts", "reports"]);
  });

  it("denies all resources when isAdmin is false", () => {
    const member: AdminIdentity = {
      id: "u3",
      isAdmin: false,
      roleKeys: ["member"],
      permissions: [],
    };
    expect(hasPermission(member, "articles.read")).toBe(false);
    expect(canAccessResource("articles", member)).toBe(false);
    expect(canAccessResource("appearance", member)).toBe(false);
  });

  it("allows a dedicated blog reviewer with articles.moderate to access the articles resource", () => {
    const reviewer: AdminIdentity = {
      id: "u4",
      isAdmin: true,
      roleKeys: ["blog_reviewer"],
      permissions: ["admin.access", "articles.moderate"],
    };
    expect(hasPermission(reviewer, "articles.moderate")).toBe(true);
    expect(hasPermission(reviewer, "articles.read")).toBe(false);
    expect(canAccessResource("articles", reviewer)).toBe(true);
  });
});
