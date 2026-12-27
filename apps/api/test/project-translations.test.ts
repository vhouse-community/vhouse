import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { AgentActions } from "../src/agent-actions";
import { Database } from "../src/database";
import { detectLanguage, persianLeft, planTranslations, type ProjectSkill } from "../src/project-translations";
import { ProjectTranslationWorker, ProjectTranslator, TranslatorUnavailable } from "../src/project-translator";
import { Prisma } from "../src/generated/prisma/client";
import type { ProjectLocale } from "../src/validation";
import { registerAccount, verificationMailbox } from "./auth-helpers";
import { startTestApp } from "./test-app";
import sharp from "sharp";

const site = "https://example.com/guide";
const persian = { name: "کارنامه", tagline: "ابزار مدیریت کار با React", description: "این برنامه با Next.js و Prisma کارهای روزانه را مرتب می‌کند.",
  tags: ["بهره‌وری", "React"], links: [{ url: site, label: "راهنما" }], skills: [{ id: "skill/1", name: "بازبینی", notes: "بررسی ۳ بخش" }, { id: "skill/2", name: "React" }] };
const model = { id: "cursor", kind: "harness", name: "Cursor" };
const stack = (skills: ProjectSkill[]) => [model, ...skills.map((skill) => ({ kind: "skill", ...skill }))];
const english = { name: "Karnameh", tagline: "A calm task manager", description: "Keeps your daily tasks in order.",
  tags: ["Productivity", "React"], links: [{ url: site, label: "Guide" }], skills: [{ id: "skill/1", name: "Review", notes: "Checks 3 parts" }, { id: "skill/2", name: "React" }] };
const russian = { name: "Карнаме", tagline: "Спокойный менеджер задач", description: "Помогает держать ежедневные дела в порядке.",
  tags: ["Продуктивность", "React"], links: [{ url: site, label: "Руководство" }], skills: [{ id: "skill/1", name: "Проверка", notes: "Проверяет 3 части" }, { id: "skill/2", name: "React" }] };
const every = ["name", "tagline", "description", "tags", "links", "skills"] as const;

test("detects the language of project text", () => {
  assert.equal(detectLanguage(persian), "fa");
  assert.equal(detectLanguage(english), "en");
  assert.equal(detectLanguage(russian), "ru");
  assert.equal(detectLanguage({ tagline: "12345", description: "1234567890" }), "fa");
});

test("finds Persian letters left in automatic text", () => {
  assert.deepEqual(persianLeft("en", english), []);
  assert.deepEqual(persianLeft("fa", persian), []);
  assert.deepEqual(persianLeft("ru", persian), [...every]);
  assert.deepEqual(persianLeft("en", { ...english, tagline: "کارنامه, a calm task manager" }), ["tagline"]);
  assert.deepEqual(persianLeft("en", { ...english, tagline: "کارنامه, a calm task manager" }, ["tagline"]), []);
  assert.deepEqual(persianLeft("en", { links: [{ url: "https://example.com/راهنما", label: "Guide" }] }), [], "a URL is not text");
});

test("keeps maker text and drops stale automatic text", () => {
  const before = { ...persian, aiStack: stack(persian.skills), language: "fa", translations: [
    { locale: "en", ...english, makerFields: [] }, { locale: "ru", ...russian, makerFields: [...every] },
  ] };
  const plan = (next: typeof persian, input?: Parameters<typeof planTranslations>[2]) => {
    const { language, rows } = planTranslations(before, next, input);
    return { language, ...Object.fromEntries(rows.map(({ locale, ...row }) => [locale, row])) } as { language: string } & Record<"fa" | "en" | "ru", typeof rows[number] | undefined>;
  };
  const whole = { ...english, makerFields: [], complete: true };
  assert.deepEqual(plan(persian), { language: "fa", en: whole, ru: { ...russian, makerFields: [...every], complete: true } });

  // Only the field that changed is dropped, and only where a maker did not write it.
  const edited = plan({ ...persian, tagline: "معرفی تازهٔ همین ابزار" });
  assert.deepEqual(edited.en, { ...whole, tagline: null, complete: false });
  assert.equal(edited.ru?.complete, true);
  assert.deepEqual(plan({ ...persian, name: "کارنامهٔ نو", tags: ["تازه"] }).en, { ...whole, name: null, tags: null, complete: false });

  // The form sends back what it was given. Unedited automatic text is still automatic.
  assert.deepEqual(plan({ ...persian, tagline: "معرفی تازهٔ همین ابزار" }, { en: english, ru: russian }), edited);
  const own = plan(persian, { en: { name: "Daybook", tags: null }, ru: null });
  assert.deepEqual(own.en, { ...whole, name: "Daybook", tags: null, makerFields: ["name"], complete: false });
  assert.equal(own.ru, undefined);

  // A link label follows its URL. A new link needs a label, and a removed one takes its label along.
  const more = [{ url: "https://example.com/new", label: "تازه" }, ...persian.links];
  assert.equal(plan({ ...persian, links: more }).ru?.complete, false);
  assert.deepEqual(plan({ ...persian, links: more }).ru?.links, russian.links);
  assert.equal(plan({ ...persian, links: [] }).ru?.links, null);
  assert.equal(plan({ ...persian, links: [{ url: site, label: "" }], tags: [], skills: [] }).en?.complete, true, "nothing left to translate");

  // So do skills. Reordering them changes nothing.
  assert.deepEqual(plan({ ...persian, skills: [...persian.skills].reverse() }).en?.complete, true);
  const [review, react] = persian.skills;
  assert.deepEqual(plan({ ...persian, skills: [react, { ...review, notes: "" }] }).ru?.skills, [{ id: "skill/2", name: "React" }, { id: "skill/1", name: "Проверка" }]);
  assert.equal(plan({ ...persian, skills: [review, { ...react, notes: "تازه" }] }).ru?.complete, false);

  assert.equal(plan(english).language, "en");
  assert.equal(plan(english).en, undefined, "the original language needs no translation");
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
  const { skills, ...text } = persian;
  const payload = { ...text, aiStack: stack(skills), category: "other", stage: "building", images: [{ data: image, kind: "cover" }] };
  return { app, db, request, cookie, payload, owner: await db.user.findUniqueOrThrow({ where: { handle: "polyglot" } }) };
}

const texts: Record<ProjectLocale, typeof english> = { fa: persian, en: english, ru: russian };

type Needed = Partial<Record<ProjectLocale, (typeof every)[number][]>>;

function fakeTranslator(translate?: () => Promise<void>) {
  const calls: { from: string; needed: Needed }[] = [];
  const translator = {
    configured: () => true,
    async translate(_project: unknown, from: ProjectLocale, needed: Needed) {
      calls.push({ from, needed });
      await translate?.();
      return Object.fromEntries(Object.entries(needed).map(([locale, fields]) =>
        [locale, Object.fromEntries(fields.map((field) => [field, texts[locale as ProjectLocale][field]]))]));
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
  assert.deepEqual(calls, [{ from: "fa", needed: { en: [...every], ru: [...every] } }], "a finished project is not translated again");
  const after = await db.project.findUniqueOrThrow({ where: { slug } });
  assert.equal(after.language, "fa");
  assert.equal(after.updatedAt.getTime(), before.updatedAt.getTime(), "a translation is not an edit");

  const shown = await (await request(`/projects/${slug}?locale=en`)).json();
  for (const field of every) if (field !== "skills") assert.deepEqual(shown[field], english[field]);
  assert.deepEqual(shown.aiStack, stack(english.skills));
  assert.equal(shown.translatedBy, "auto");
  const { skills: _skills, ...text } = persian;
  assert.deepEqual(shown.original, { ...text, aiStack: stack(persian.skills), language: "fa" });
  assert.equal((await (await request("/projects?locale=ru")).json())[0].tagline, russian.tagline);
  assert.equal((await (await request("/makers/polyglot?locale=en")).json()).projects[0].tagline, english.tagline);
  const original = await (await request(`/projects/${slug}`)).json();
  assert.equal(original.tagline, persian.tagline);
  assert.deepEqual(original.translations.en, { ...english, makerFields: [] });
  assert.equal((await (await request(`/projects/${slug}?locale=xx`)).json()).tagline, persian.tagline);

  // Places that only mention the project use its translated name too.
  const post = await (await request("/posts", "POST", { kind: "update", title: "Fictional update", body: "A fictional update.", projectSlug: slug }, cookie)).json();
  assert.equal((await (await request(`/posts/${post.id}?locale=ru`)).json()).project.name, russian.name);
  assert.equal((await (await request("/posts?locale=en")).json())[0].project.name, english.name);
  assert.equal((await (await request("/hub/feed?locale=en")).json()).items[0].project.name, english.name);
  assert.equal((await (await request("/posts")).json())[0].project.name, persian.name);

  // Text saved before names, tags and links were translated is completed, not replaced.
  await db.projectTranslation.updateMany({ where: { locale: "ru" }, data: { name: null, tags: Prisma.DbNull, links: Prisma.DbNull, skills: Prisma.DbNull, complete: false } });
  await worker.tick();
  assert.deepEqual(calls.at(-1), { from: "fa", needed: { ru: ["name", "tags", "links", "skills"] } });

  // Changing the text by hand drops automatic text, and keeps the maker's own.
  const own = { tagline: "My own English line", description: "Written by the maker, not translated." };
  const { images: _images, ...fields } = payload;
  const saved = await request(`/projects/${slug}`, "PATCH", { ...fields, description: `${persian.description} نسخهٔ تازه.`, translations: { en: own } }, cookie);
  assert.equal(saved.status, 200, await saved.clone().text());
  const rows = await db.projectTranslation.findMany({ orderBy: { locale: "asc" } });
  assert.deepEqual(rows.map(({ locale, makerFields, complete }) => [locale, makerFields, complete]), [["en", ["tagline", "description"], true], ["ru", [], false]]);
  await worker.tick();
  assert.deepEqual(calls.at(-1), { from: "fa", needed: { ru: ["description"] } });
  assert.equal(await db.projectTranslation.count({ where: { complete: false } }), 0);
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

test("automatic text with Persian letters is written again and stays visible until then", async (t) => {
  const { db, request, cookie, payload } = await setup(t);
  const { slug } = await (await request("/projects", "POST", payload, cookie)).json();
  await new ProjectTranslationWorker(db, fakeTranslator().translator).tick();
  const tagline = "کارنامه, a calm task manager";
  const links = [{ url: site, label: "راهنما" }];
  await db.projectTranslation.updateMany({ where: { locale: "en" }, data: { name: "Daybook", tagline, links, complete: false } });
  await db.projectTranslation.updateMany({ where: { locale: "ru" }, data: { tagline, makerFields: ["tagline"], complete: false } });
  const englishPage = async () => (await request(`/projects/${slug}?locale=en`)).json();

  // The model leaves the letters in twice, then the third answer is taken as intended.
  const calls: unknown[][] = [];
  let answer: object = { en: { tagline, links } };
  const translator = { configured: () => true, translate: async (...args: unknown[]) => { calls.push(args.slice(2)); return answer; } } as unknown as ProjectTranslator;
  const worker = new ProjectTranslationWorker(db, translator);
  await worker.tick(0);
  assert.deepEqual(calls, [[{ en: ["tagline", "links"] }, { en: "Daybook", ru: russian.name }]], "the maker's own text is left alone");
  assert.equal((await englishPage()).tagline, tagline);
  await worker.tick(6 * 60_000);
  assert.equal(await db.projectTranslation.count({ where: { complete: false } }), 2);
  await worker.tick(60 * 60_000);
  assert.equal(calls.length, 3);
  assert.equal(await db.projectTranslation.count({ where: { complete: false } }), 0);
  await worker.tick(120 * 60_000);
  assert.equal(calls.length, 3, "it does not go on for ever");

  await db.projectTranslation.updateMany({ where: { locale: "en" }, data: { complete: false } });
  answer = { en: { tagline: "Daybook, a calm task manager", links: english.links } };
  await worker.tick(180 * 60_000);
  const shown = await englishPage();
  assert.deepEqual([shown.name, shown.tagline, shown.links], ["Daybook", "Daybook, a calm task manager", english.links]);
  assert.equal((await db.projectTranslation.findFirstOrThrow({ where: { locale: "ru" } })).tagline, tagline);
});

test("assistants must write every language", async (t) => {
  const { app, db, payload, owner } = await setup(t);
  const actions = app.get(AgentActions);
  const prepare = (kind: "project" | "project_update", data: unknown, key: string) => actions.prepare(owner.id, "fixture", kind, data, key);
  await assert.rejects(prepare("project", payload, "language-fixture-1"), /Missing: language/);
  await assert.rejects(prepare("project", { ...payload, language: "fa", translations: { en: english } }, "language-fixture-2"), /Missing: ru \(name, tagline, description, tags, links, skills\)\./);
  await assert.rejects(prepare("project", { ...payload, language: "fa", translations: { en: { ...english, tags: ["React"], links: [], skills: [{ id: "skill/1", name: "Review" }] }, ru: russian } }, "language-fixture-7"),
    /Missing: en \(links, skills, tags\)\./);
  const draft = await prepare("project", { ...payload, language: "fa", translations: { en: english, ru: russian } }, "language-fixture-3");
  await actions.confirm(owner.id, draft.id, 1);
  const project = await db.project.findFirstOrThrow({ include: { translations: true } });
  assert.deepEqual(project.translations.map(({ locale, makerFields, complete }) => [locale, makerFields, complete]).sort(), [["en", [...every], true], ["ru", [...every], true]]);

  // Edits that leave the text alone need no translations.
  const stage = await prepare("project_update", { slug: project.slug, project: { stage: "idea" } }, "language-fixture-4");
  await actions.confirm(owner.id, stage.id, 1);
  assert.equal(await db.projectTranslation.count(), 2);
  const tagline = "یک معرفی کوتاه تازه";
  await assert.rejects(prepare("project_update", { slug: project.slug, project: { tagline } }, "language-fixture-5"), /Missing: en \(tagline\); ru \(tagline\)\./);
  await assert.rejects(prepare("project_update", { slug: project.slug, project: { tags: ["تازه"] } }, "language-fixture-8"), /Missing: en \(tags\); ru \(tags\)\./);
  await prepare("project_update", { slug: project.slug, project: { tagline, translations: { en: { tagline: english.tagline }, ru: { tagline: russian.tagline } } } }, "language-fixture-6");
});

test("the translator checks what the model returns", async (t) => {
  process.env.PROJECT_TRANSLATION_OPENROUTER_KEY = "fixture-key";
  t.after(() => { delete process.env.PROJECT_TRANSLATION_OPENROUTER_KEY; });
  let reply = () => Response.json({});
  const sent: { models: string[]; response_format: { json_schema: { schema: { required: string[]; properties: Record<string, { required: string[] }> } } } }[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get("authorization"), "Bearer fixture-key");
    sent.push(JSON.parse(String(init.body)));
    return reply();
  });
  const answer = (content: unknown, finish_reason = "stop") => () => Response.json({ choices: [{ finish_reason, message: { content: JSON.stringify(content) } }] });
  const translate = () => new ProjectTranslator().translate(persian, "fa", { en: [...every], ru: ["name", "tags"] });

  // The model answers with labels only, in order.
  const en = { ...english, links: ["Guide"], skills: [{ name: "Review", notes: "Checks ۳ parts" }, { name: "React", notes: "" }] };
  const ru = { name: russian.name, tags: russian.tags };
  reply = answer({ en: { ...en, tagline: "More than ۳۰۰۰ tasks", tags: ["Tasks, notes", "React"] }, ru });
  assert.deepEqual(await translate(), { en: { ...english, tagline: "More than 3000 tasks", tags: ["Tasks notes", "React"] }, ru });
  assert.ok(sent[0].models.length > 1 && sent[0].models.every((model) => model.endsWith(":free")));
  assert.deepEqual(sent[0].response_format.json_schema.schema.required, ["en", "ru"]);
  assert.deepEqual(sent[0].response_format.json_schema.schema.properties.ru.required, ["name", "tags"]);

  const ownFault = (error: unknown) => error instanceof Error && !(error instanceof TranslatorUnavailable);
  for (const bad of [{ en }, { en: { ...en, tagline: "a".repeat(161) }, ru }, { en, ru: { ...ru, tags: ["React"] } }, { en: { ...en, skills: [{ name: "Review", notes: "" }, { name: "React", notes: "" }] }, ru }]) {
    reply = answer(bad);
    await assert.rejects(translate, ownFault);
  }
  reply = answer({ en, ru }, "length");
  await assert.rejects(translate, ownFault);
  for (const status of [401, 403, 404, 429, 503]) {
    reply = () => new Response("{}", { status });
    await assert.rejects(translate, TranslatorUnavailable);
  }
});
