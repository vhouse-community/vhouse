import 'reflect-metadata';
import assert from "node:assert/strict";
import { test } from "node:test";
import sharp from "sharp";
import { Database } from "../src/database";
import { importProviderAvatar } from "../src/provider-avatar";
import { startTestApp } from "./test-app";

test("OAuth avatar import is verified-provider-only, bounded, best-effort, and preserves removal/custom photos", {timeout:120000}, async t => {
  process.env.NODE_ENV = "test";
  process.env.GITHUB_CLIENT_ID = "fictional-github-client";
  process.env.GITHUB_CLIENT_SECRET = "fictional-github-secret";
  t.after(() => { delete process.env.GITHUB_CLIENT_ID; delete process.env.GITHUB_CLIENT_SECRET; });
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const picture = await sharp({ create: { width: 20, height: 30, channels: 3, background: "#6DCB91" } }).png().toBuffer();
  const custom = await sharp({ create: { width: 10, height: 10, channels: 3, background: "#F05D23" } }).webp().toBuffer();
  const original = globalThis.fetch;
  const downloads: string[] = [];
  globalThis.fetch = async (input, init) => {
    const href = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (href === "https://github.com/login/oauth/access_token") return Response.json({ access_token: "fictional-token" });
    if (href === "https://api.github.com/user") return Response.json({ id: 9281, login: "avatar-audit", name: "Avatar Audit", avatar_url: "https://avatars.githubusercontent.com/u/9281?v=4" });
    if (href.startsWith("https://api.github.com/user/emails")) return Response.json([{email:"provider-avatar@example.test",verified:true,primary:true}]);
    if (href.startsWith("https://avatars.githubusercontent.com/") || href.startsWith("https://lh3.googleusercontent.com/")) {
      downloads.push(href);
      assert.equal(init?.redirect, "error");
      assert.ok(!new Headers(init?.headers).has("Authorization"));
      if (href.endsWith("/too-large")) return new Response(new Uint8Array([1,2,3]), { headers: { "content-length":"1048577" } });
      if (href.endsWith("/broken")) return new Response(new Uint8Array([1,2,3]));
      return new Response(new Uint8Array(picture), { headers: { "content-type":"image/png" } });
    }
    if (!href.startsWith(base)) throw new Error("Unexpected external fetch");
    return original(input, init);
  };
  t.after(()=>{globalThis.fetch=original});
  async function request(path: string, method = "GET", body?: unknown, cookie = "") {
    return fetch(base+path,{method,redirect:"manual",headers:{Host:"localhost:3000",...(cookie?{Cookie:cookie}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},body:body===undefined?undefined:JSON.stringify(body)});
  }
  const authStart = await request("/auth/oauth/github");
  assert.equal(authStart.status,302);
  const oauthCookie=authStart.headers.getSetCookie()[0].split(";")[0];
  const state=new URL(authStart.headers.get("location")!).searchParams.get("state");
  const callback = await request("/auth/oauth/github/callback?code=fixture&state="+state,"GET",undefined,oauthCookie);
  assert.equal(callback.status,302);
  assert.equal(new URL(callback.headers.get("location")!).pathname,"/profile");
  const sessionCookie=callback.headers.getSetCookie().find(x=>x.startsWith("vhouse_session="))!.split(";")[0];
  const created=await db.user.findUniqueOrThrow({where:{email:"provider-avatar@example.test"}});
  assert.equal(created.avatarMimeType,"image/webp");
  assert.ok(created.avatarData);
  assert.equal((await sharp(Buffer.from(created.avatarData!)).metadata()).format,"webp");
  assert.equal(downloads.length,1);
  // No extra download for a profile which already has a custom/imported photo.
  await db.user.update({where:{id:created.id},data:{avatarData:custom,avatarMimeType:"image/webp"}});
  await importProviderAvatar(db,created.id,"github","https://avatars.githubusercontent.com/u/9281?v=4");
  const retained=await db.user.findUniqueOrThrow({where:{id:created.id}});
  assert.deepEqual(Buffer.from(retained.avatarData!),custom);
  assert.equal(downloads.length,1);
  // Real profile edit sets durable opt-out. Later OAuth photo import noops.
  assert.equal((await request("/auth/me","PATCH",{avatar:null},sessionCookie)).status,200);
  await importProviderAvatar(db,created.id,"github","https://avatars.githubusercontent.com/u/9281?v=4");
  const removed=await db.user.findUniqueOrThrow({where:{id:created.id}});
  assert.equal(removed.avatarData,null);
  assert.equal(removed.avatarImportDisabled,true);
  assert.equal(downloads.length,1);
  // A genuinely blank user receives a valid photo; invalid hosts, non-HTTPS,
  // excessive/truncated responses, and malformed image data cannot add one.
  const blank=await db.user.create({data:{email:"blank-avatar@example.test",handle:"blank-avatar",name:"Blank avatar"}});
  for (const url of ["http://lh3.googleusercontent.com/photo", "https://lh3.googleusercontent.com.evil.test/photo","https://127.0.0.1/avatar","https://lh3.googleusercontent.com:444/photo"]) {
    await importProviderAvatar(db,blank.id,"google",url);
  }
  assert.equal(downloads.length,1);
  await importProviderAvatar(db,blank.id,"google","https://lh3.googleusercontent.com/too-large");
  await importProviderAvatar(db,blank.id,"google","https://lh3.googleusercontent.com/broken");
  assert.equal((await db.user.findUniqueOrThrow({where:{id:blank.id}})).avatarData,null);
  await importProviderAvatar(db,blank.id,"google","https://lh3.googleusercontent.com/photo");
  assert.equal((await db.user.findUniqueOrThrow({where:{id:blank.id}})).avatarMimeType,"image/webp");
});
