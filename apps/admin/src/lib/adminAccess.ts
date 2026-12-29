export interface RoleSummary {
  id: string;
  key: string;
  name: string;
  description?: string;
  color: string;
  isSystem: boolean;
  permissions: string[];
}

export interface AdminIdentity {
  id?: string | null;
  name?: string | null;
  handle?: string | null;
  bio?: string | null;
  avatarMimeType?: string | null;
  avatar?: string;
  roles?: RoleSummary[] | null;
  roleKeys?: string[] | null;
  permissions?: string[] | null;
  isSuperAdmin?: boolean;
  isAdmin?: boolean;
  canUseAdminMcp?: boolean;
}

const RESOURCE_PERMISSIONS: Record<string, string | readonly string[]> = {
  dashboard: "dashboard.read",
  articles: ["articles.read", "articles.moderate"],
  projects: "projects.read",
  setups: "setups.read",
  tools: "tools.read",
  users: "users.read",
  rbac: "rbac.manage",
  posts: "posts.read",
  replies: "replies.read",
  groups: "groups.read",
  reports: "reports.read",
  cup: "reports.read",
  newsletter: "newsletter.read",
  advertising: "advertising.read",
  subscriptions: "subscriptions.read",
  agents: "agents.read",
  appearance: "admin.access",
  integrations: "integrations.manage",
};

export function isSuperAdmin(identity?: AdminIdentity | null): boolean {
  return Boolean(identity?.isSuperAdmin || identity?.roleKeys?.includes("super_admin"));
}

export function effectivePermissionSet(identity?: AdminIdentity | null): Set<string> {
  const set = new Set<string>(identity?.permissions ?? []);
  for (const role of identity?.roles ?? []) {
    for (const perm of role.permissions ?? []) {
      set.add(perm);
    }
  }
  return set;
}

export function hasPermission(
  identity?: AdminIdentity | null,
  permission?: string,
): boolean {
  if (!identity?.isAdmin && !isSuperAdmin(identity)) return false;
  if (!permission) return true;
  if (isSuperAdmin(identity)) return true;

  const held = effectivePermissionSet(identity);
  if (held.has(permission)) return true;

  const dot = permission.lastIndexOf(".");
  if (dot > 0) {
    const resource = permission.slice(0, dot);
    const action = permission.slice(dot + 1);
    if (["read", "create", "update", "delete"].includes(action)) {
      return held.has(`${resource}.manage`);
    }
  }
  return false;
}

export function hasAnyPermission(
  identity: AdminIdentity | null | undefined,
  permissions: readonly string[],
): boolean {
  return permissions.some((permission) => hasPermission(identity, permission));
}

export function canAccessResource(
  resource: string,
  identity?: AdminIdentity | null,
): boolean {
  if (!identity?.isAdmin && !isSuperAdmin(identity)) return false;
  const required = RESOURCE_PERMISSIONS[resource];
  if (!required) return isSuperAdmin(identity);
  return typeof required === "string"
    ? hasPermission(identity, required)
    : hasAnyPermission(identity, required);
}

export function filterAccessibleResources<T extends { name: string }>(
  resources: readonly T[],
  identity?: AdminIdentity | null,
): T[] {
  return resources.filter((resource) => canAccessResource(resource.name, identity));
}
