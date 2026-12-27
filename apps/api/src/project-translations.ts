import { BadRequestException } from "@nestjs/common";
import { Prisma } from "./generated/prisma/client";
import { projectLocales, type ProjectLocale } from "./validation";

export type ProjectLink = { url: string; label: string };
/** An agent skill in the AI stack. The stack's other entries are product names. */
export type ProjectSkill = { id: string; name?: string; notes?: string };
type StackItem = { id: string; name: string; kind: string; notes?: string };
/** Everything a maker writes about a project that visitors read. */
export type ProjectText = { name: string; tagline: string; description: string; tags: string[]; links: ProjectLink[]; skills: ProjectSkill[] };
export type TextField = keyof ProjectText;
type Translated = { [Field in TextField]: ProjectText[Field] | null };
type StoredProject = {
  name: string; tagline: string; description: string; tags: Prisma.JsonValue; links: Prisma.JsonValue; aiStack: Prisma.JsonValue; language: string | null;
};
type StoredTranslation = {
  locale: string; name: string | null; tagline: string | null; description: string | null;
  tags: Prisma.JsonValue; links: Prisma.JsonValue; skills: Prisma.JsonValue; makerFields: Prisma.JsonValue;
};
type TranslationInput = Partial<Record<ProjectLocale, { [Field in TextField]?: ProjectText[Field] | null } | null | undefined>>;

export const textFields = ["name", "tagline", "description", "tags", "links", "skills"] as const satisfies readonly TextField[];
export const translationSelect = {
  locale: true, name: true, tagline: true, description: true, tags: true, links: true, skills: true, makerFields: true,
} satisfies Prisma.ProjectTranslationSelect;

const languageNames: Record<ProjectLocale, string> = { fa: "Persian", en: "English", ru: "Russian" };

/** Persian text often carries Latin brand and technology names, so a third of the letters is enough. */
export function detectLanguage({ tagline, description }: Pick<ProjectText, "tagline" | "description">): ProjectLocale {
  const text = `${tagline} ${description}`;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return "fa";
  const share = (script: RegExp) => (text.match(script)?.length ?? 0) / letters;
  if (share(/\p{Script=Arabic}/gu) >= 0.3) return "fa";
  if (share(/\p{Script=Cyrillic}/gu) >= 0.3) return "ru";
  return "en";
}

/** Projects saved before languages were recorded have no stored language. */
export function projectLanguage(project: Pick<StoredProject, "tagline" | "description" | "language">): ProjectLocale {
  return projectLocales.find((locale) => locale === project.language) ?? detectLanguage(project);
}

export const stackSkills = (aiStack: unknown): ProjectSkill[] => ((aiStack ?? []) as StackItem[]).filter(({ kind }) => kind === "skill")
  .map(({ id, name, notes }) => ({ id, name, ...(notes ? { notes } : {}) }));

export function projectText(project: Omit<StoredProject, "language">): ProjectText {
  return {
    name: project.name, tagline: project.tagline, description: project.description,
    tags: project.tags as string[], links: project.links as ProjectLink[], skills: stackSkills(project.aiStack),
  };
}

function translatedText(row: StoredTranslation): Translated {
  return {
    name: row.name, tagline: row.tagline, description: row.description,
    tags: row.tags as string[] | null, links: row.links as ProjectLink[] | null, skills: row.skills as ProjectSkill[] | null,
  };
}

export const makerFields = (row: Pick<StoredTranslation, "makerFields"> | undefined) => (row?.makerFields ?? []) as TextField[];
/** PostgreSQL reorders object keys, so lists of objects are compared by their values. */
function comparable(field: TextField, value: Translated[TextField]) {
  if (field === "links") return JSON.stringify((value as ProjectLink[]).map(({ url, label }) => [url, label]));
  if (field === "skills") return JSON.stringify((value as ProjectSkill[]).map(({ id, name, notes }) => [id, name ?? "", notes ?? ""]).sort());
  return JSON.stringify(value);
}
const sameValue = (field: TextField, a: Translated[TextField], b: Translated[TextField]) =>
  a === b || (a !== null && b !== null && comparable(field, a) === comparable(field, b));

/** The fields that still need text in another language. Tags, link labels and skills count only when the project has them. */
export function missingFields(project: ProjectText, translation?: { [Field in TextField]?: ProjectText[Field] | null } | null): TextField[] {
  return textFields.filter((field) => {
    if (field === "tags") return project.tags.length > 0 && !translation?.tags?.length;
    if (field === "links") return project.links.some(({ url, label }) => label && !translation?.links?.some((link) => link.url === url && link.label));
    if (field === "skills") return project.skills.some(({ id, notes }) => {
      const skill = translation?.skills?.find((item) => item.id === id);
      return !skill?.name || Boolean(notes && !skill.notes);
    });
    return !translation?.[field];
  });
}

const persianLetters = /[\u0620-\u064a\u066e-\u06d3]/;

/**
 * The automatic fields that still contain Persian letters in another language, usually a brand name the
 * model copied. Text a maker wrote is left alone, since they may quote Persian on purpose.
 */
export function persianLeft(locale: string, text: Partial<Translated>, byMaker: readonly TextField[] = []): TextField[] {
  if (locale === "fa") return [];
  return textFields.filter((field) => {
    const value = field === "links" ? text.links?.map(({ label }) => label) : text[field];
    return !byMaker.includes(field) && persianLetters.test(JSON.stringify(value ?? ""));
  });
}

/**
 * Decides what each translation contains after a project is saved.
 *
 * Text a maker or their assistant supplied is never replaced by the automatic
 * translator. An automatic field is dropped once its original changes, so the
 * translator writes it again. `null` clears a field, or a whole language.
 */
export function planTranslations(
  before: (StoredProject & { translations: StoredTranslation[] }) | undefined,
  next: ProjectText & { language?: ProjectLocale },
  input: TranslationInput = {},
) {
  const previous = before && projectText(before);
  const changed = (field: TextField) => !previous || !sameValue(field, previous[field], next[field]);
  const language = next.language ?? (before && !changed("tagline") && !changed("description") ? projectLanguage(before) : detectLanguage(next));
  // Labels and skills are kept only while their link or skill is still on the project.
  const tidy = <Field extends TextField>(field: Field, value: Translated[Field]): Translated[Field] => {
    if (field === "tags") return ((value as string[] | null)?.length ? value : null) as Translated[Field];
    if (field === "skills" && value) {
      const skills = next.skills.flatMap(({ id, notes }) => {
        const skill = (value as ProjectSkill[]).find((item) => item.id === id);
        const kept = { ...(skill?.name && { name: skill.name }), ...(notes && skill?.notes && { notes: skill.notes }) };
        return Object.keys(kept).length ? [{ id, ...kept }] : [];
      });
      return (skills.length ? skills : null) as Translated[Field];
    }
    if (field !== "links" || !value) return value;
    const labels = new Map((value as ProjectLink[]).map(({ url, label }) => [url, label]));
    const links = next.links.flatMap(({ url, label }) => label && labels.get(url) ? [{ url, label: labels.get(url)! }] : []);
    return (links.length ? links : null) as Translated[Field];
  };
  const rows = projectLocales.filter((locale) => locale !== language).flatMap((locale) => {
    const row = before?.translations.find((item) => item.locale === locale);
    const stored = row && translatedText(row);
    const text: Partial<Record<TextField, unknown>> = {};
    const byMaker: TextField[] = [];
    for (const field of textFields) {
      const current = tidy(field, stored?.[field] ?? null);
      const entry = input[locale];
      const given = entry === null ? null : entry?.[field] === undefined ? undefined : tidy(field, entry[field] ?? null);
      const replaced = given !== undefined && !sameValue(field, given, current);
      const owned = makerFields(row).includes(field);
      text[field] = replaced ? given : changed(field) && !owned ? null : current;
      if (text[field] !== null && (replaced || owned)) byMaker.push(field);
    }
    const translated = text as Translated;
    return textFields.some((field) => translated[field] !== null)
      ? [{ locale, ...translated, makerFields: byMaker,
        complete: !missingFields(next, translated).length && !persianLeft(locale, translated, byMaker).length }] : [];
  });
  return { language, rows };
}

/** Prisma tells an absent JSON column apart from a JSON null. */
export function translationData<Row extends Pick<Translated, "tags" | "links" | "skills">>(row: Row) {
  return { ...row, tags: row.tags ?? Prisma.DbNull, links: row.links ?? Prisma.DbNull, skills: row.skills ?? Prisma.DbNull };
}

export function translationWrites(projectId: string, { rows }: ReturnType<typeof planTranslations>) {
  return {
    // Not only the rows read earlier: the translator may have added one for the old text since.
    deleteMany: { locale: { notIn: rows.map(({ locale }) => locale) } },
    upsert: rows.map(({ locale, ...row }) => ({
      where: { projectId_locale: { projectId, locale } },
      create: { locale, ...translationData(row) },
      update: translationData(row),
    })),
  } satisfies Prisma.ProjectTranslationUpdateManyWithoutProjectNestedInput;
}

/** Without a locale, returns the original with every translation. With one, returns the text to show in it. */
export function formatProjectText(project: StoredProject & { translations: StoredTranslation[] }, locale?: ProjectLocale) {
  const language = projectLanguage(project);
  const { skills: _skills, ...text } = projectText(project);
  const aiStack = project.aiStack as StackItem[];
  const original = { ...text, aiStack, language };
  if (!locale) {
    return {
      ...original,
      translations: Object.fromEntries(project.translations.map((row) => [row.locale, { ...translatedText(row), makerFields: makerFields(row) }])),
    };
  }
  const row = locale === language ? undefined : project.translations.find((item) => item.locale === locale);
  // A page half in one language reads worse than the original.
  if (!row?.tagline || !row.description) return original;
  const translated = translatedText(row);
  const labels = new Map(translated.links?.map(({ url, label }) => [url, label]));
  const skills = new Map(translated.skills?.map((skill) => [skill.id, skill]));
  const shown = textFields.filter((field) => translated[field] !== null);
  return {
    name: row.name ?? text.name, tagline: row.tagline, description: row.description,
    tags: text.tags.length && translated.tags?.length ? [...new Set(translated.tags)] : text.tags,
    links: text.links.map(({ url, label }) => ({ url, label: (label && labels.get(url)) || label })),
    aiStack: aiStack.map((item) => {
      const skill = item.kind === "skill" ? skills.get(item.id) : undefined;
      return skill ? { ...item, name: skill.name ?? item.name, ...(item.notes && skill.notes && { notes: skill.notes }) } : item;
    }),
    language: locale,
    translatedBy: shown.every((field) => makerFields(row).includes(field)) ? "maker" : "auto",
    original,
  };
}

/** For places that only mention a project, such as a post about it. */
export const mentionSelect = {
  name: true, tagline: true, translations: { select: { locale: true, name: true, tagline: true } },
} satisfies Prisma.ProjectSelect;

/** Rows exist only for languages other than the original's, so a missing row means the original. */
export function mentionText(
  project: { name: string; tagline: string; translations: { locale: string; name: string | null; tagline: string | null }[] }, locale?: ProjectLocale,
) {
  const row = project.translations.find((item) => item.locale === locale);
  return { name: row?.name ?? project.name, tagline: row?.tagline ?? project.tagline };
}

/**
 * Assistants can write every language, so drafts must include them all. The website form has no such rule.
 * An edit needs only the fields it changes.
 */
export function requireEveryLanguage(
  project: ProjectText, language: ProjectLocale | undefined, translations: TranslationInput = {}, fields: readonly TextField[] = textFields,
) {
  const missing = projectLocales.filter((locale) => locale !== language).flatMap((locale) => {
    const translation = translations[locale];
    const absent = missingFields(project, translation).filter((field) => fields.includes(field));
    if (fields.includes("tags") && translation?.tags?.length && translation.tags.length !== project.tags.length) absent.push("tags");
    return absent.length ? [`${locale} (${absent.join(", ")})`] : [];
  });
  if (language && !missing.length) return;
  throw new BadRequestException(
    `Write the name, tagline, description, tags, link labels and agent skills in every V-House language: ${projectLocales.map((locale) => `${locale} (${languageNames[locale]})`).join(", ")}. `
    + "Set language to the language of the main text, and put the others in translations as {locale: {name, tagline, description, tags, links, skills}}. "
    + "Give the same number of tags in the same order, {url, label} for every link that has a label, and {id, name, notes} for every skill in aiStack. "
    + (language ? `Missing: ${missing.join("; ")}.` : "Missing: language."),
  );
}

/** Which text fields an edit changes. */
export const changedFields = (before: ProjectText, after: ProjectText) => textFields.filter((field) => !sameValue(field, before[field], after[field]));

/** Advertises the same rule in a new project's tool schema. */
export function requireLanguagesInSchema(schema: { required?: string[] }) {
  return { ...schema, required: [...new Set([...(schema.required ?? []), "language", "translations"])] };
}
