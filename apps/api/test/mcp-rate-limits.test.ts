import assert from "node:assert/strict";
import { test } from "node:test";
import type { Request, RequestHandler, Response } from "express";
import { createMcpRateLimits, limitWrites } from "../src/write-limits";

function invoke(middleware: RequestHandler, request: Request) {
  let passed = false, status = 0, retry = "";
  const response = {
    setHeader(key: string, value: string) { if (key === "Retry-After") retry = value; return this; },
    status(value: number) { status = value; return this; },
    json() { return this; },
  } as unknown as Response;
  middleware(request, response, () => { passed = true; });
  return { passed, status, retry };
}

const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
const read = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "read_my_projects" } };
const write = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "prepare_project" } };
function req(body: unknown, ip = "shared-ip") { return { path: "/mcp", method: "POST", ip, body } as Request; }

function verified(limits: ReturnType<typeof createMcpRateLimits>, body: unknown, userId: string, clientId: string, ip = "shared-ip") {
  const request = req(body, ip);
  const ingress = invoke(limits.preAuth, request);
  if (!ingress.passed) return ingress;
  // Simulate requireBearerAuth: auth only exists after successful token verification.
  request.auth = { clientId, token: "fictional", scopes: [], extra: { userId } };
  return invoke(limits.authenticated, request);
}

test("authenticated MCP reads no longer contend with other callers or their mutation budget", () => {
  const limits = createMcpRateLimits();
  for (let i = 0; i < 300; i++) assert.ok(verified(limits, i % 2 ? list : read, "maker", "agent-one").passed);
  assert.equal(verified(limits, read, "maker", "agent-one").status, 429);
  assert.ok(verified(limits, read, "peer", "agent-two").passed); // shared IP, different user
  for (let i = 0; i < 300; i++) assert.ok(verified(limits, read, "maker", "agent-two").passed);
  assert.equal(verified(limits, read, "maker", "agent-three").status, 429); // aggregate user
  for (let i = 0; i < 60; i++) assert.ok(verified(limits, write, "maker", "agent-one").passed);
  assert.equal(verified(limits, write, "maker", "agent-two").status, 429);
  assert.ok(verified(limits, write, "peer", "agent-two").passed);
});

test("MCP unsuccessful auth retains pre-parser per-IP protection and resets normally", () => {
  let time = 0;
  const limits = createMcpRateLimits(() => time);
  for (let i = 0; i < 60; i++) {
    const request = req(read);
    // A missing/invalid token never reaches the authenticated callback.
    assert.ok(invoke(limits.preAuth, request).passed);
  }
  assert.deepEqual(invoke(limits.preAuth, req(read)), { passed: false, status: 429, retry: "60" });
  assert.ok(verified(limits, read, "maker", "agent-one", "another-ip").passed);
  time = 60_000;
  assert.ok(verified(limits, read, "maker", "agent-one").passed);
});

test("MCP cannot gain read quota from unknown tool, mixed batch, or missing auth", () => {
  const limits = createMcpRateLimits();
  const request = req(read);
  assert.ok(invoke(limits.preAuth, request).passed);
  assert.equal(invoke(limits.authenticated, request).status, 401);
  const mixed = [read, write];
  for (let i = 0; i < 30; i++) assert.ok(verified(limits, mixed, "maker", "agent-one").passed);
  assert.equal(verified(limits, { method: "tools/call", params: { name: "unknown_future_tool" } }, "maker", "agent-one").status, 429);
  assert.ok(verified(limits, list, "maker", "agent-one").passed);
});

test("normal public signup and content-write limits remain unchanged", () => {
  const normal = limitWrites();
  for (let i = 0; i < 12; i++) assert.ok(invoke(normal, { path: "/auth/register", method: "POST", ip: "ip" } as Request).passed);
  assert.equal(invoke(normal, { path: "/auth/register", method: "POST", ip: "ip" } as Request).status, 429);
  for (let i = 0; i < 60; i++) assert.ok(invoke(normal, { path: "/projects", method: "POST", ip: "ip" } as Request).passed);
  assert.equal(invoke(normal, { path: "/projects", method: "POST", ip: "ip" } as Request).status, 429);
});


test("private photo conversion has its own bounded quota without starving sign-in or profile writes", () => {
  let time=0;
  const normal=limitWrites(()=>time);
  const photo={path:"/auth/me/avatar/prepare",method:"POST",ip:"shared"} as Request;
  for(let i=0;i<12;i++) assert.ok(invoke(normal,photo).passed);
  assert.equal(invoke(normal,photo).status,429);
  assert.ok(invoke(normal,{path:"/auth/login",method:"POST",ip:"shared"} as Request).passed);
  assert.ok(invoke(normal,{path:"/auth/me",method:"PATCH",ip:"shared"} as Request).passed);
  assert.ok(invoke(normal,{...photo,ip:"other"} as Request).passed);
  time=60_000;
  assert.ok(invoke(normal,photo).passed);
});
