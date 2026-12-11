const origin = process.argv[2];
if (!origin) {
  console.error("Usage: node scripts/check-mcp-oauth.mjs <public-origin>");
  process.exit(2);
}

const resource = new URL("/api/mcp", origin).href;
const metadataUrl = new URL("/.well-known/oauth-protected-resource/api/mcp", origin).href;

async function get(url, accept) {
  return fetch(url, { headers: { Accept: accept }, redirect: "manual", signal: AbortSignal.timeout(15_000) });
}

function describe(response) {
  const type = response.headers.get("content-type") ?? "no Content-Type";
  const ray = response.headers.get("wcdn-rayid");
  return `HTTP ${response.status}, ${type}${ray ? `, WCDN ray ${ray}` : ""}`;
}

function isJson(response) {
  return /^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "");
}

try {
  const response = await get(resource, "application/json, text/event-stream");
  const challenge = response.headers.get("www-authenticate") ?? "";
  const advertisedMetadata = challenge.match(/(?:[\s,])resource_metadata="([^"]+)"/i)?.[1];
  if (response.status !== 401 || !isJson(response) || !/^Bearer\s/i.test(challenge) || advertisedMetadata !== metadataUrl) {
    throw new Error(`${resource} returned ${describe(response)}. Expected a JSON 401 with a Bearer challenge advertising ${metadataUrl}.`);
  }
  await response.json();

  const metadataResponse = await get(advertisedMetadata, "application/json");
  if (metadataResponse.status !== 200 || !isJson(metadataResponse)) {
    throw new Error(`${advertisedMetadata} returned ${describe(metadataResponse)}. Expected JSON metadata with HTTP 200.`);
  }
  const metadata = await metadataResponse.json();
  const issuers = metadata?.authorization_servers;
  const expectedIssuer = new URL("/api/oauth", origin).href;
  if (metadata?.resource !== resource || !Array.isArray(issuers) || !issuers.includes(expectedIssuer)) {
    throw new Error(`${advertisedMetadata} did not advertise the expected MCP resource and authorization server.`);
  }
  console.log(`Verified MCP OAuth challenge and protected resource metadata at ${resource}`);
} catch (error) {
  console.error(`MCP OAuth check failed: ${error.message}`);
  process.exitCode = 1;
}
