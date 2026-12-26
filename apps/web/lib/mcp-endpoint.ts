/** Never turn failed discovery into a guessed OAuth audience. Accept only
 * the page's own resource origin, or the canonical V-House production origin. */
export function validatedMcpEndpoint(resource: unknown, pageOrigin: string): string {
  if (typeof resource !== 'string') throw new Error('Missing MCP resource');
  const url = new URL(resource), page = new URL(pageOrigin);
  const loopback = ['localhost','127.0.0.1','[::1]'].includes(url.hostname);
  if ((url.protocol!=='https:' && !(loopback && url.protocol==='http:')) ||
      url.pathname!=='/api/mcp' || url.username || url.password || url.search || url.hash ||
      (url.origin!==page.origin && url.origin!=='https://vhouse.org')) throw new Error('Invalid MCP resource');
  return url.href;
}
