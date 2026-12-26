// These capability grants do not replace ownership, live RBAC or browser review.
export const agentScopes = ['vhouse:manage','vhouse:deploy','vhouse:inbox','vhouse:admin'] as const;
export function validAgentScopes(scopes: unknown): string[] {
  return Array.isArray(scopes)
    ? scopes.filter((scope):scope is string=>typeof scope==='string'&&(agentScopes as readonly string[]).includes(scope))
    : [];
}
