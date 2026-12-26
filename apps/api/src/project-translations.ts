import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "./generated/prisma/client";
import { projectLocales, type ProjectLocale } from "./validation";

export type ProjectText = { tagline: string; description: string };
type StoredTranslation = ProjectText & { locale: string; source: string };
type StoredText = ProjectText & { language: string | null };
type TranslationInput = Partial<Record<ProjectLocale, ProjectText | null | undefined>>;

const languageNames: Record<ProjectLocale, string> = { fa: "Persian", en: "English", ru: "Russian" };

/** Persian text often carries Latin brand and technology names, so a third of the letters is enough. */
export function detectLanguage({ tagline, description }: ProjectText): ProjectLocale {
  const text = `${tagline} ${description}`;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return "fa";
  const share = (script: RegExp) => (text.match(script)?.length ?? 0) / letters;
  if (share(/\p{Script=Arabic}/gu) >= 0.3) return "fa";
  if (share(/\p{Script=Cyrillic}/gu) >= 0.3) return "ru";
  return "en";
}

/** Projects saved before languages were recorded have no stored language. */
export function projectLanguage(project: StoredText): ProjectLocale {
  return projectLocales.find((locale) => locale === project.language) ?? detectLanguage(project);
}

const sameText = (a: ProjectText, b: ProjectText) => a.tagline === b.tagline && a.description === b.description;

/**
 * Decides which translations to keep when a project is saved.
 *
 * Text a maker or their assistant supplied is never replaced by the automatic
 * translator. Automatic text is dropped once the original changes, so the
 * translator writes it again. `null` clears a translation.
 */
export function planTranslations(
  before: (StoredText & { translations: StoredTranslation[] }) | undefined,
  next: ProjectText & { language?: ProjectLocale },
  input: TranslationInput = {},
) {
  const textChanged = !before || !sameText(before, next);
  const language = next.language ?? (textChanged ? detectLanguage(next) : projectLanguage(before));
  const stored = before?.translations ?? [];
  const save: (ProjectText & { locale: ProjectLocale })[] = [];
  const remove = stored.filter((row) => row.locale === language).map((row) => row.locale);
  for (const locale of projectLocales) {
    if (locale === language) continue;
    const row = stored.find((item) => item.locale === locale);
    const text = input[locale];
    if (text && !(row && sameText(row, text))) save.push({ locale, tagline: text.tagline, description: text.description });
    else if (row && (text === null || (textChanged && row.source === "auto"))) remove.push(locale);
  }
  return { language, save, remove };
}

export function translationWrites(projectId: string, { save, remove }: ReturnType<typeof planTranslations>) {
  return {
    deleteMany: { locale: { in: remove } },
    upsert: save.map(({ locale, ...text }) => ({
      where: { projectId_locale: { projectId, locale } },
      create: { locale, ...text, source: "maker" },
      update: { ...text, source: "maker" },
    })),
  } satisfies Prisma.ProjectTranslationUpdateManyWithoutProjectNestedInput;
}

/** Without a locale, returns the original with every translation. With one, returns the text to show in it. */
export function formatProjectText(project: StoredText & { translations: StoredTranslation[] }, locale?: ProjectLocale) {
  const language = projectLanguage(project);
  const original = { tagline: project.tagline, description: project.description, language };
  if (!locale) {
    return {
      ...original,
      translations: Object.fromEntries(project.translations.map(({ locale: key, tagline, description, source }) =>
        [key, { tagline, description, source }])),
    };
  }
  const translation = locale === language ? undefined : project.translations.find((row) => row.locale === locale);
  if (!translation) return original;
  return {
    tagline: translation.tagline, description: translation.description, language: locale,
    translatedBy: translation.source, original,
  };
}

/** Assistants can write every language, so drafts must include them all. The website form has no such rule. */
export function requireEveryLanguage(language: ProjectLocale | undefined, translations: TranslationInput = {}) {
  const missing = projectLocales.filter((locale) => locale !== language && !translations[locale]);
  if (language && !missing.length) return;
  throw new BadRequestException(
    `Write the tagline and description in every V-House language: ${projectLocales.map((locale) => `${locale} (${languageNames[locale]})`).join(", ")}. `
    + "Set language to the language of the main tagline and description, and put the others in translations as {locale: {tagline, description}}. "
    + (language ? `Missing: ${missing.join(", ")}.` : "Missing: language."),
  );
}

/** Advertises the same rule in a new project's tool schema. */
export function requireLanguagesInSchema(schema: { required?: string[] }) {
  return { ...schema, required: [...new Set([...(schema.required ?? []), "language", "translations"])] };
}
