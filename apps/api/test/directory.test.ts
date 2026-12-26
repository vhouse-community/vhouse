import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import { Readable } from "node:stream";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startTestApp } from "./test-app";
import { Database } from "../src/database";
import { registerAccount, verificationMailbox } from "./auth-helpers";
import { parseFrontMatter, parseMapList } from "../src/directory/front-matter";
import { readTarball } from "../src/directory/tarball";
import { parseFeed, type Fetcher } from "../src/directory/sources";
import { dueSources, syncDirectorySource } from "../src/directory/sync";
import { ToolsSyncScheduler } from "../src/tools-sync-scheduler";
import { imageType, logoHost, siteLogo } from "../src/directory/logos";

function tarEntry(path: string, body: string, type = "0") {
  const header = Buffer.alloc(512);
  const data = Buffer.from(body);
  header.write(path.slice(0, 100), 0);
  header.write("0000644\0", 100);
  header.write(`${data.length.toString(8).padStart(11, "0")}\0`, 124);
  header.write(type, 156);
  return Buffer.concat([header, data, Buffer.alloc((512 - (data.length % 512)) % 512)]);
}

const archive = (files: Record<string, string>) => gzipSync(Buffer.concat([
  ...Object.entries(files).map(([path, body]) => tarEntry(`best-of-ai-main/${path}`, body)), Buffer.alloc(1024),
]));

const toolFile = (name: string, extra = "", body = "Long text.\n\nSecond paragraph.") => `---
title: '${name}'
name: '${name}'
subtitle: '${name} does one thing well'
description: 'A tool named ${name}.'
website: 'https://${name.toLowerCase().replace(/\W+/g, "-")}.example.com'
category: 'code-assistant'
price: 'Freemium'
rank: 8
date: '2026-12-01'
${extra}
---

${body}`;

const catalog: Record<string, string> = {
  "content/tools/alpha.md": toolFile("Alpha", "company: 'acme'\nalternatives:\n  - gamma\n  - beta\ntags: [ide, open_source]"),
  "content/tools/beta.md": toolFile("Beta", "", "Beta is open source.").replace("price: 'Freemium'", "price: 'Free'\ntags: [open_source]"),
  "content/tools/gamma.md": toolFile("Gamma"),
  "content/tools/benchmarks.md": toolFile("Benchmarks"),
  "content/tools/gone.md": toolFile("Gone", "dead: true\ndead_reason: 'It closed.'\ndead_date: '2026-10-01'"),
  "content/tools/broken.md": "---\nname: 'Broken'\nwebsite: 'javascript:alert(1)'\n---\n",
  "content/companies/acme.md": "---\nname: 'Acme'\ndescription: 'Makes Alpha.'\nwebsite: 'https://acme.example.com'\nfounders:\n  - 'Ada O''Neil'\nai_native: true\nrank: 9\n---\nAcme text.",
  "content/models/a-1.md": "---\nname: 'A-1'\nsubtitle: 'Acme model'\ncompany: 'acme'\nmodel_type: 'Language'\nproduct_url: 'https://acme.example.com/a1'\nopen_weight: true\ncontext_window_tokens: 128000\nrelease_date: '2026-11-02'\nrank: 7\n---\nModel text.",
  "data/leaderboard.yaml": "- rank: 1\n  slug: beta\n  badge: \"Best\"\n\n- rank: 2\n  slug: alpha\n  badge: \"\"\n\n- rank: 3\n  slug: gamma\n  badge: \"\"\n",
  "data/archive/leaderboard-2026-12.yaml": "- rank: 1\n  slug: alpha\n  badge: \"\"\n\n- rank: 2\n  slug: beta\n  badge: \"\"\n",
  "content/tools/../../escape.md": "ignored",
};

function catalogFetcher(files: Record<string, string>, etag: string): Fetcher {
  return async (_url, init) => new Headers(init?.headers).get("if-none-match") === etag
    ? new Response(null, { status: 304, headers: { etag } })
    : new Response(new Uint8Array(archive(files)), { headers: { etag } });
}

test("front matter keeps quotes, lists, numbers and booleans", () => {
  const { data, body } = parseFrontMatter("---\nname: 'It''s: fine'\nempty: ''\nn: 12.5\nflag: true\ninline: [a, 'b, c', 3]\nlist:\n  - 'x'\n  - y-z\nlast: \"q\\\"q\"\n---\n\nBody --- text\n");
  assert.deepEqual(data, { name: "It's: fine", empty: "", n: 12.5, flag: true, inline: ["a", "b, c", 3], list: ["x", "y-z"], last: 'q"q' });
  assert.equal(body, "Body --- text");
  assert.deepEqual(parseMapList("- rank: 1\n  slug: a\n\n- rank: 2\n  slug: b-c\n"), [{ rank: 1, slug: "a" }, { rank: 2, slug: "b-c" }]);
});

test("tarballs are read across chunk boundaries and reject truncation", async () => {
  const data = archive({ "a.md": "x".repeat(1500), "skip.txt": "no", "b.md": "سلام" });
  const pieces = Array.from({ length: Math.ceil(data.length / 7) }, (_, index) => data.subarray(index * 7, index * 7 + 7));
  const files: string[] = [];
  for await (const file of readTarball(Readable.from(pieces), (path) => path.endsWith(".md"))) files.push(`${file.path}:${file.text.length}`);
  assert.deepEqual(files, ["a.md:1500", "b.md:4"]);
  await assert.rejects(async () => {
    for await (const _file of readTarball(Readable.from([data.subarray(0, data.length - 20)]), () => true)) { /* drain */ }
  });
});

test("feeds accept RSS and Atom and drop unsafe links", () => {
  const items = parseFeed(`<rss><item><title><![CDATA[One & two]]></title><link>https://a.example/1</link><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate></item>
    <item><title>Bad</title><link>javascript:alert(1)</link><pubDate>Thu, 24 Dec 2026 10:00:00 GMT</pubDate></item></rss>
    <feed><entry><title>Three &#39;x&#39;</title><link rel="alternate" href="https://a.example/3?a=1&amp;b=2"/><updated>2026-12-23T00:00:00Z</updated></entry></feed>`);
  assert.deepEqual(items.map((item) => [item.title, item.link]), [["One & two", "https://a.example/1"], ["Three 'x'", "https://a.example/3?a=1&b=2"]]);
});

test("logos accept only raster images from real product hosts", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "vhouse-logo-test-"));
  process.env.LOGO_CACHE_DIR = directory;
  t.after(async () => { delete process.env.LOGO_CACHE_DIR; await rm(directory, { recursive: true, force: true }); });
  const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), Buffer.alloc(16)]);
  assert.equal(imageType(png), "image/png");
  assert.equal(imageType(Buffer.from("<svg onload=alert(1)></svg>")), null);
  assert.equal(logoHost("https://www.cursor.com/x"), "cursor.com");
  for (const url of ["https://github.com/a/b", "https://theresanaiforthat.com/go/x/?ref=mcp", "http://127.0.0.1/", "http://localhost/", "nope"]) assert.equal(logoHost(url), null);
  let calls = 0;
  const ok = (async () => { calls += 1; return new Response(new Uint8Array(png)); }) as typeof fetch;
  const down = (async () => { calls += 1; throw new Error("offline"); }) as typeof fetch;
  assert.equal(await siteLogo("down.example", down), null);
  assert.equal((await siteLogo("down.example", ok))?.type, "image/png", "a network failure is not remembered as a missing icon");
  assert.equal((await siteLogo("down.example", down))?.type, "image/png");
  assert.equal(calls, 2);
});

test("the open catalog syncs, updates, recovers and serves the directory", async (t) => {
  const mail = verificationMailbox(t);
  const { app, base } = await startTestApp(t);
  const database = app.get(Database);
  const get = async (path: string) => {
    const response = await fetch(base + path);
    return { status: response.status, body: response.headers.get("content-type")?.includes("json") ? await response.json() : null };
  };

  // Without its database the scheduler would fail quietly on every tick.
  assert.equal((app.get(ToolsSyncScheduler) as unknown as { db?: unknown }).db === database, true);

  // Before the first sync every page has something to show.
  const blank = (await get("/ai/overview")).body;
  assert.equal(blank.leaderboard, null);
  assert.equal(blank.sources.length, 6);
  assert.deepEqual((await get("/ai/leaderboard")).body.items, []);
  assert.deepEqual(await dueSources(database), ["bestofai", "openrouter", "huggingface", "news", "terminal-bench", "ccbench"]);

  const post = (path: string, body: object) => fetch(base + path, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify(body) });
  const cookie = await registerAccount(mail, post, { email: "dir@example.com", password: "example-passphrase", name: "Dir", handle: "dir-member" });
  const user = await database.user.findUniqueOrThrow({ where: { handle: "dir-member" } });
  // A member already listed Gamma; another importer had listed Alpha, with a rating and one save.
  await database.tool.create({ data: { slug: "my-gamma", name: "gamma", tagline: "Member entry", description: "Mine", website: "https://g.example.com", category: "agent", pricing: "free", status: "approved", submitterId: user.id } });
  const old = await database.tool.create({ data: { slug: "alpha-old", name: "Alpha", tagline: "Old", description: "Old", website: "https://old.example.com", category: "codeassist", pricing: "paid", status: "approved", source: "taaft", sourceId: "7", rating: 4.9, ratingCount: 10, hasApi: true, saveCount: 1 } });
  await database.toolSave.create({ data: { toolId: old.id, userId: user.id } });

  const first = await syncDirectorySource(database, "bestofai", { fetcher: catalogFetcher(catalog, '"one"') });
  assert.equal(first.status, "completed", first.message);
  assert.equal(first.warnings.length, 1, "the unsafe website is skipped with a warning");
  assert.deepEqual((await dueSources(database)), ["openrouter", "huggingface", "news", "terminal-bench", "ccbench"]);

  const alpha = await database.tool.findUniqueOrThrow({ where: { id: old.id } });
  assert.deepEqual([alpha.source, alpha.slug, alpha.rating, alpha.hasApi, alpha.saveCount, alpha.openSource], ["bestofai", "alpha-old", null, false, 1, false]);
  assert.equal(await database.tool.count({ where: { name: { in: ["Gamma", "gamma"] } } }), 1, "a member's entry is not duplicated");
  assert.equal((await database.tool.findUniqueOrThrow({ where: { slug: "benchmarks-2" } })).name, "Benchmarks", "page paths are never used as tool addresses");
  assert.equal((await database.tool.findUniqueOrThrow({ where: { slug: "beta" } })).pricing, "open_source");

  const list = (await get("/tools?sort=popular")).body;
  assert.deepEqual(list.items.slice(0, 2).map((tool: { name: string }) => tool.name), ["Beta", "Alpha"], "the ranking leads the default order");
  assert.equal(list.items.at(-1).name, "Gone", "discontinued tools come last");
  assert.equal((await get("/tools?q=alpha&sort=popular")).body.items[0].name, "Alpha");
  const detail = (await get("/tools/alpha-old")).body;
  assert.equal(detail.alternatives[0].name, "Beta");
  assert.equal((await get("/tools/gone")).body.discontinued.reason, "It closed.");

  // A vote moves popularity by its own share and leaves the ranking position in place.
  const vote = (voted: boolean) => fetch(`${base}/tools/beta/vote`, { method: "PUT", headers: { cookie, "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ voted }) });
  const before = (await database.tool.findUniqueOrThrow({ where: { slug: "beta" } })).popularity;
  assert.equal((await vote(true)).status, 200);
  const raised = (await database.tool.findUniqueOrThrow({ where: { slug: "beta" } })).popularity;
  assert.ok(raised > before && raised - before < 5);
  const own = await (await fetch(`${base}/tools?limit=5`, { headers: { cookie } })).json();
  assert.equal(own.items.find((tool: { slug: string }) => tool.slug === "beta").voted, true);
  assert.equal(own.items.find((tool: { slug: string }) => tool.slug === "alpha-old").saved, true);

  const board = (await get("/ai/leaderboard")).body;
  assert.equal(board.month, "2027-01", "the current ranking follows the newest archive");
  assert.deepEqual(board.items.map((item: { name: string; change: number | null; isNew: boolean }) => [item.name, item.change, item.isNew]), [["Beta", 1, false], ["Alpha", -1, false], ["Gamma", null, true]]);
  assert.equal((await get("/ai/leaderboard?month=2026-12")).body.items[0].name, "Alpha");
  assert.equal((await get("/ai/leaderboard?month=1999-01")).status, 404);

  const company = (await get("/ai/entries/company/acme")).body;
  assert.deepEqual([company.data.founders[0], company.related.models[0].name, company.related.tools[0].name], ["Ada O'Neil", "A-1", "Alpha"]);
  assert.equal((await get("/ai/entries/model?q=acme")).body.meta.total, 1);
  assert.equal((await get("/ai/entries/leaderboard")).status, 404);
  assert.equal((await get("/ai/entries/model/..%2Fx")).status, 404);
  assert.equal((await get("/ai/logos/tool/missing")).status, 404);

  // An unchanged archive costs one request and writes nothing.
  assert.equal((await syncDirectorySource(database, "bestofai", { fetcher: catalogFetcher(catalog, '"one"') })).status, "unchanged");

  // One edit is one update; a dropped tool is hidden and returns with its data.
  const edited: Record<string, string> = { ...catalog, "content/tools/beta.md": catalog["content/tools/beta.md"].replace("does one thing well", "does two things") };
  delete edited["content/tools/gone.md"];
  const second = await syncDirectorySource(database, "bestofai", { fetcher: catalogFetcher(edited, '"two"') });
  assert.deepEqual([second.created, second.updated, second.removed], [0, 1, 1]);
  assert.equal((await database.tool.findUniqueOrThrow({ where: { slug: "beta" } })).voteCount, 1);
  assert.equal((await get("/tools/gone")).status, 404);
  await syncDirectorySource(database, "bestofai", { fetcher: catalogFetcher(catalog, '"three"') });
  assert.equal((await get("/tools/gone")).status, 200);

  // A bad download never empties the directory, and the failure is recorded and retried sooner.
  const total = await database.tool.count({ where: { status: "approved" } });
  for (const fetcher of [
    (async () => new Response("nope", { status: 503 })) as Fetcher,
    (async () => new Response(new Uint8Array(archive({ "README.md": "moved" })))) as Fetcher,
    (async () => { throw new Error("offline"); }) as Fetcher,
  ]) assert.equal((await syncDirectorySource(database, "bestofai", { fetcher })).status, "failed");
  assert.equal(await database.tool.count({ where: { status: "approved" } }), total);
  assert.ok((await dueSources(database, Date.now() + 31 * 60_000)).includes("bestofai"));
  assert.equal(JSON.stringify((await get("/ai/overview")).body.sources).includes("offline"), false, "error details stay private");
  assert.equal((await fetch(`${base}/admin/directory`, { headers: { cookie } })).status, 403);

  // News keeps working when one publisher is down.
  const recent = new Date(Date.now() - 3_600_000).toUTCString();
  const partial = await syncDirectorySource(database, "news", {
    fetcher: async (url) => url.includes("openai.com")
      ? new Response(`<rss><item><title>Launch</title><link>https://openai.com/x</link><pubDate>${recent}</pubDate></item></rss>`)
      : url.includes("algolia")
        ? Response.json({ hits: [
          { objectID: "1", title: "New LLM released", url: "https://n.example/1", created_at: new Date().toISOString(), points: 90, num_comments: 4 },
          { objectID: "2", title: "Merry Christmas", created_at: new Date().toISOString(), points: 90 },
        ] })
        : new Response("", { status: 500 }),
  });
  assert.equal(partial.status, "completed");
  assert.equal(partial.warnings.length, 3);
  assert.deepEqual((await get("/ai/entries/news")).body.items.map((item: { name: string }) => item.name), ["New LLM released", "Launch"]);

  await syncDirectorySource(database, "openrouter", { fetcher: async () => Response.json({ data: [
    { id: "acme/a-1", name: "Acme: A-1", created: 1798084902, context_length: 1000, pricing: { prompt: "0.000003", completion: "0.000015" } },
    { id: "router/auto", name: "Auto", pricing: { prompt: "-1", completion: "-1" } },
  ] }) });
  const prices = (await get("/ai/entries/api-model")).body.items;
  assert.deepEqual([prices[0].name, prices[0].company, prices[0].data.inputPrice, prices[0].data.outputPrice], ["A-1", "Acme", 3, 15]);
  assert.equal(prices[1].data.inputPrice, null);
});

test("the directory serves more tools than SQLite can bind in one query", async (t) => {
  const { app, base } = await startTestApp(t);
  const database = app.get(Database);
  await database.tool.createMany({ data: Array.from({ length: 2500 }, (_, index) => ({
    slug: `bulk-${index}`, name: `Bulk ${index}`, tagline: "Bulk", description: "Bulk", website: `https://b${index}.example.com`, category: "agents", pricing: "free", status: "approved",
  })) });
  assert.equal((await (await fetch(`${base}/tools?limit=5`)).json()).meta.total, 2500);
  assert.equal((await (await fetch(`${base}/tools/bulk-1`)).json()).alternatives.length, 6);
  assert.equal((await fetch(`${base}/tools/meta`)).status, 200);
});

test("daily benchmark imports pick up new models and preserve complete scores on failure", async (t) => {
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const read = async (id: string) => (await (await fetch(base + "/ai/entries/benchmark/" + id)).json()).data.items;
  const row = (model: string, score: number) => ({
    metadata: {
      date: "2026-12-25", agent_display: { label: "New CLI" }, model_display: { label: model },
      model_org: { label: "Acme" }, reasoning_effort: "adaptive",
    },
    metrics: {
      n_trials: 100, accuracy: score, successes: score, accuracy_ci95_half_width: 1.4,
      pass_at_2: 0.95, pass_at_3: 0.96, pass_at_4: 0.98, pass_at_5: 1,
      avg_trial_duration_sec: 12500, total_cost_usd: 7250, total_tokens: 14_000_000_000,
      cached_input_tokens: 10, uncached_input_tokens: 100, output_tokens: 20,
    },
  });
  const sync = (rows: unknown[]) => syncDirectorySource(db, "terminal-bench", {
    trigger: "schedule", fetcher: async () => {
      const board = { leaderboard: { title: "Terminal-Bench 4.1" }, rows };
      return new Response(`<script>self.__next_f.push(${JSON.stringify([1, "27:" + JSON.stringify(board) + "\n"])})</script>`);
    },
  });
  const old = row("First", 70);
  assert.equal((await sync([old])).status, "completed");
  const now = Date.now();
  assert.ok(!(await dueSources(db, now + 23 * 3600_000)).includes("terminal-bench"));
  assert.ok((await dueSources(db, now + 24 * 3600_000)).includes("terminal-bench"));
  assert.equal((await sync([old, row("Just released", 91)])).updated, 1);
  const latest = await read("terminal-bench");
  assert.equal(latest.length, 2);
  assert.deepEqual([latest[0].model, latest[0].pass5, latest[0].score, latest[0].effort], ["Just released", 100, 91, "adaptive"]);
  for (const bad of [[], [old], [old, old], [old, row("Bad", 101)], [old, {}]]) {
    assert.equal((await sync(bad)).status, "failed");
    assert.deepEqual(await read("terminal-bench"), latest);
  }
  assert.ok((await dueSources(db, Date.now() + 31 * 60_000)).includes("terminal-bench"));
  const cc = await syncDirectorySource(db, "ccbench", { fetcher: async () => new Response(
    '<table><thead><tr><th>Agent</th><th>Success Rate</th></tr></thead><tbody>' +
    '<tr><td>New CLI w/ Beta &amp; Co</td><td>83.2<!-- -->%</td></tr></tbody></table>',
  ) });
  assert.equal(cc.status, "completed", cc.message);
  assert.deepEqual(await read("ccbench"), [{ agent: "New CLI", model: "Beta & Co", score: 83.2 }]);
  assert.ok(!(await dueSources(db)).includes("ccbench"));
  assert.ok((await dueSources(db, Date.now() + 24 * 3600_000)).includes("ccbench"));
});

test("model categories separate open licenses from open weights and combine with search and type", async (t) => {
  const { app, base } = await startTestApp(t);
  const db = app.get(Database);
  const model = (slug: string, category: string, data: Record<string, string | boolean | null>) => ({
    kind: "model", slug, name: slug, company: "Acme", category, source: "test", searchText: slug, data,
  });
  await db.aiEntry.createMany({ data: [
    model("mit-one", "Language", { openWeight: true, license: "MIT", runsAtHome: true }),
    model("modified", "Language", { openWeight: true, license: "Modified MIT", api: true }),
    model("shut", "Image", { openWeight: false, license: "Apache 2.0", api: true }),
    model("silent", "Image", { openWeight: null, license: "" }),
  ] });
  const list = async (query = "") => (await fetch(`${base}/ai/entries/model${query}`)).json();
  const slugs = async (query: string) => (await list(query)).items.map((item: { slug: string }) => item.slug).sort();

  assert.deepEqual((await list()).groups, { all: 4, "open-weights": 2, "open-source": 1, local: 1, api: 2, closed: 1, unknown: 1 });
  assert.deepEqual(await slugs("?group=open-source"), ["mit-one"]);
  assert.deepEqual(await slugs("?group=open-weights"), ["mit-one", "modified"]);
  assert.deepEqual(await slugs("?group=api&category=Image"), ["shut"]);
  assert.deepEqual(await slugs("?group=open-weights&q=modified"), ["modified"]);
  // Counts cover every match, not only the current page.
  const paged = await list("?group=open-weights&limit=1&page=2");
  assert.deepEqual([paged.items.length, paged.meta.total, paged.meta.pages, paged.groups.all], [1, 2, 2, 4]);
  assert.deepEqual(paged.categories, [{ value: "Language", count: 2 }]);

  // Benchmark rows take their license from the same maker and complete model name only.
  await db.aiEntry.create({ data: {
    kind: "benchmark", slug: "terminal-bench", name: "Terminal-Bench", source: "test",
    data: { items: [{ provider: "Acme", model: "MIT One" }, { provider: "Other", model: "MIT One" }, { provider: "Acme", model: "MIT" }] },
  } });
  const rows = (await (await fetch(`${base}/ai/entries/benchmark/terminal-bench`)).json()).data.items;
  assert.deepEqual(rows.map((row: { groups: string[] }) => row.groups), [["open-weights", "open-source", "local"], ["unknown"], ["unknown"]]);
});
