import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { AgentActions } from "../src/agent-actions";
import { Database } from "../src/database";
import { detectLanguage, planTranslations } from "../src/project-translations";
import { ProjectTranslationWorker, ProjectTranslator, TranslatorUnavailable } from "../src/project-translator";
import type { ProjectLocale } from "../src/validation";
import { registerAccount, verificationMailbox } from "./auth-helpers";
import { startTestApp } from "./test-app";
import sharp from "sharp";

const persian = { tagline: "ابزار مدیریت کار با React", description: "این برنامه با Next.js و Prisma کارهای روزانه را مرتب می‌کند." };
const english = { tagline: "A calm task manager", description: "Keeps your daily tasks in order." };
const russian = { tagline: "Спокойный менеджер задач", description: "Помогает держать ежедневные дела в порядке." };

test("detects the language of project text", () => {
  assert.equal(detectLanguage(persian), "fa");
  assert.equal(detectLanguage(english), "en");
  assert.equal(detectLanguage(russian), "ru");
  assert.equal(detectLanguage({ tagline: "12345", description: "1234567890" }), "fa");
});

test("keeps maker text and drops stale automatic text", () => {
  const before = { ...persian, language: "fa", translations: [
    { locale: "en", ...english, source: "auto" }, { locale: "ru", ...russian, source: "maker" },
  ] };
  assert.deepEqual(planTranslations(before, persian), { language: "fa", save: [], remove: [] });
  const edited = { ...persian, tagline: "معرفی تازهٔ همین ابزار" };
  assert.deepEqual(planTranslations(before, edited).remove, ["en"]);
  // The form sends back what it was given. Unedited automatic text is still automatic.
  assert.deepEqual(planTranslations(before, edited, { en: english, ru: russian }), { language: "fa", save: [], remove: ["en"] });
  assert.deepEqual(planTranslations(before, persian, { en: { ...english, tagline: "My own words" }, ru: null }), {
    language: "fa", save: [{ locale: "en", ...english, tagline: "My own words" }], remove: ["ru"],
  });
  assert.deepEqual(planTranslations(before, english).remove, ["en"], "the original language needs no translation");
});

async function setup(t: TestContext) {
  const { app, base } = await startTestApp(t);
  const mailbox = verificationMailbox(t);
  const request = (path: string, method = "GET", body?: unknown, cookie = "") => fetch(base + path, {
    method, headers: { Host: "localhost:3000", "Content-Type": "application/json", Cookie: cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const cookie = await registerAccount(mailbox, (path, body) => request(path, "POST", body), {
    handle: "polyglot", name: "Fictional maker", email: "polyglot@example.test", password: "fictional-test-password-123",
  });
  const db = app.get(Database);
  const image = (await sharp({ create: { width: 40, height: 30, channels: 3, background: "#304050" } }).jpeg().toBuffer()).toString("base64");
  const payload = { name: "Fictional tasks", ...persian, category: "other", stage: "building", tags: ["test"], images: [{ data: image, kind: "cover" }] };
  return { app, db, request, cookie, payload, owner: await db.user.findUniqueOrThrow({ where: { handle: "polyglot" } }) };
}

const texts: Record<ProjectLocale, typeof english> = { fa: persian, en: english, ru: russian };

function fakeTranslator(translate?: () => Promise<void>) {
  const calls: { from: string; to: string[] }[] = [];
  const translator = {
    configured: () => true,
    async translate(_project: unknown, from: ProjectLocale, to: ProjectLocale[]) {
      calls.push({ from, to });
      await translate?.();
      return Object.fromEntries(to.map((locale) => [locale, texts[locale]]));
    },
  } as unknown as ProjectTranslator;
  return { calls, translator };
}

test("projects entered by hand need one language and are translated later", async (t) => {
  const { db, request, cookie, payload } = await setup(t);
  const created = await request("/projects", "POST", payload, cookie);
  assert.equal(created.status, 201, await created.clone().text());
  const { slug } = await created.json();
  const before = await db.project.findUniqueOrThrow({ where: { slug }, include: { translations: true } });
  assert.equal(before.language, "fa");
  assert.equal(before.translations.length, 0);
  const untranslated = await (await request(`/projects/${slug}?locale=en`)).json();
  assert.equal(untranslated.tagline, persian.tagline);
  assert.equal(untranslated.language, "fa");
  assert.equal(untranslated.original, undefined);

  // A project saved before languages were recorded.
  await db.project.update({ where: { slug }, data: { language: null, updatedAt: before.updatedAt } });
  const { calls, translator } = fakeTranslator();
  const worker = new ProjectTranslationWorker(db, translator);
  await worker.tick();
  await worker.tick();
  assert.deepEqual(calls, [{ from: "fa", to: ["en", "ru"] }], "a finished project is not translated again");
  const after = await db.project.findUniqueOrThrow({ where: { slug } });
  assert.equal(after.language, "fa");
  assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime(), "a translation is not an edit");

  const shown = await (await request(`/projects/${slug}?locale=en`)).json();
  assert.equal(shown.tagline, english.tagline);
  assert.equal(shown.translatedBy, "auto");
  assert.deepEqual(shown.original, { ...persian, language: "fa" });
  assert.equal((await (await request("/projects?locale=ru")).json())[0].tagline, russian.tagline);
  assert.equal((await (await request("/makers/polyglot?locale=en")).json()).projects[0].tagline, english.tagline);
  const original = await (await request(`/projects/${slug}`)).json();
  assert.equal(original.tagline, persian.tagline);
  assert.deepEqual(original.translations.en, { ...english, source: "auto" });
  assert.equal((await (await request(`/projects/${slug}?locale=xx`)).json()).tagline, persian.tagline);

  // Changing the text by hand drops automatic text, and keeps the maker's own.
  const own = { tagline: "My own English line", description: "Written by the maker, not translated." };
  const { images: _images, ...fields } = payload;
  const saved = await request(`/projects/${slug}`, "PATCH", { ...fields, description: `${persian.description} نسخهٔ تازه.`, translations: { en: own } }, cookie);
  assert.equal(saved.status, 200, await saved.clone().text());
  const rows = await db.projectTranslation.findMany();
  assert.deepEqual(rows.map(({ locale, source }) => [locale, source]), [["en", "maker"]]);
  await worker.tick();
  assert.deepEqual(calls.at(-1), { from: "fa", to: ["ru"] });
  assert.equal((await db.projectTranslation.findFirstOrThrow({ where: { locale: "en" } })).tagline, own.tagline);
});

test("the translator never overwrites a concurrent edit and backs off on failure", async (t) => {
  const { db, request, cookie, payload } = await setup(t);
  const { slug } = await (await request("/projects", "POST", payload, cookie)).json();
  const racing = fakeTranslator(async () => {
    await db.project.update({ where: { slug }, data: { tagline: "معرفی تازه هنگام ترجمه", updatedAt: new Date(Date.now() + 5000) } });
  });
  await new ProjectTranslationWorker(db, racing.translator).tick();
  assert.equal(racing.calls.length, 1);
  assert.equal(await db.projectTranslation.count(), 0);

  const failing = fakeTranslator(async () => { throw new Error("bad output"); });
  const worker = new ProjectTranslationWorker(db, failing.translator);
  await worker.tick(0);
  await worker.tick(60_000);
  assert.equal(failing.calls.length, 1);
  await worker.tick(6 * 60_000);
  assert.equal(failing.calls.length, 2);

  const down = fakeTranslator(async () => { throw new TranslatorUnavailable("no credit"); });
  const paused = new ProjectTranslationWorker(db, down.translator);
  await paused.tick(0);
  await paused.tick(60_000);
  assert.equal(down.calls.length, 1);
  await paused.tick(16 * 60_000);
  assert.equal(down.calls.length, 2);
});

test("assistants must write every language", async (t) => {
  const { app, db, payload, owner } = await setup(t);
  const actions = app.get(AgentActions);
  const prepare = (kind: "project" | "project_update", data: unknown, key: string) => actions.prepare(owner.id, "fixture", kind, data, key);
  await assert.rejects(prepare("project", payload, "language-fixture-1"), /Missing: language/);
  await assert.rejects(prepare("project", { ...payload, language: "fa", translations: { en: english } }, "language-fixture-2"), /Missing: ru/);
  const draft = await prepare("project", { ...payload, language: "fa", translations: { en: english, ru: russian } }, "language-fixture-3");
  await actions.confirm(owner.id, draft.id, 1);
  const project = await db.project.findFirstOrThrow({ include: { translations: true } });
  assert.deepEqual(project.translations.map(({ locale, source }) => `${locale}:${source}`).sort(), ["en:maker", "ru:maker"]);

  // Edits that leave the text alone need no translations.
  const stage = await prepare("project_update", { slug: project.slug, project: { tags: ["changed"] } }, "language-fixture-4");
  await actions.confirm(owner.id, stage.id, 1);
  assert.equal(await db.projectTranslation.count(), 2);
  const tagline = "یک معرفی کوتاه تازه";
  await assert.rejects(prepare("project_update", { slug: project.slug, project: { tagline } }, "language-fixture-5"), /Missing: en, ru/);
  await prepare("project_update", { slug: project.slug, project: { tagline, translations: { en: english, ru: russian } } }, "language-fixture-6");
});

test("the translator checks what the model returns", async (t) => {
  process.env.PROJECT_TRANSLATION_OPENROUTER_KEY = "fixture-key";
  t.after(() => { delete process.env.PROJECT_TRANSLATION_OPENROUTER_KEY; });
  let reply = () => Response.json({});
  const sent: { models: string[]; response_format: { json_schema: { schema: { required: string[] } } } }[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer fixture-key");
    sent.push(JSON.parse(String(init.body)));
    return reply();
  });
  const answer = (content: unknown, finish_reason = "stop") => () => Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] });
  const translate = () => new ProjectTranslator().translate({ name: "Fixture", ...persian }, "fa", ["en", "ru"]);

  reply = answer({ en: english, ru: russian });
  assert.deepEqual(await translate(), { en: english, ru: russian });
  assert.ok(sent[0].models.length > 1 && sent[0].models.every((model) => model.endsWith(":free")));
  assert.deepEqual(sent[0].response_format.json_schema.schema.required, ["en", "ru"]);

  const ownFault = (error: unknown) => error instanceof Error && !(error instanceof TranslatorUnavailable);
  reply = answer({ en: english });
  await assert.rejects(translate, ownFault);
  reply = answer({ en: english, ru: { ...russian, tagline: "a".repeat(161) } });
  await assert.rejects(translate, ownFault);
  reply = answer({ en: english, ru: russian }, "length");
  await assert.rejects(translate, ownFault);
  for (const status of [401, 403, 404, 429, 503]) {
    reply = () => new Response("{}", { status });
    await assert.rejects(translate, TranslatorUnavailable);
  }
});
