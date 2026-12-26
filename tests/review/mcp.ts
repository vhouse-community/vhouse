import { expect, type APIRequestContext } from "@playwright/test";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const apiPackage = createRequire(resolve("apps/api/package.json"));
const { Client, StreamableHTTPClientTransport } = apiPackage("@modelcontextprotocol/client") as typeof import("@modelcontextprotocol/client");

export async function connect(request: APIRequestContext, baseURL: string, allowAdmin = false) {
  const response = await request.post("/api/agent/api-keys", { data: { name: "review-test", allowAdmin } });
  await expect(response).toBeOK();
  const { token, id } = await response.json();
  const client = new Client({ name: "review-test", version: "1.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL("/api/mcp", baseURL), {
    requestInit: { headers: { Authorization: "Bearer " + token } },
  }));

  const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: args });
  return {
    call,
    async result(name: string, args: Record<string, unknown>, error = false) {
      const result = await call(name, args);
      expect(Boolean(result.isError)).toBe(error);
      const block = result.content[0];
      if (block.type !== "text") throw new Error("Expected a JSON result");
      return JSON.parse(block.text);
    },
    async close() {
      await client.close();
      await request.delete("/api/agent/api-keys/" + id);
    },
  };
}
