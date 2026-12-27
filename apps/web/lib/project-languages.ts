import type { Locale } from "./locale";
import type { Project, ProjectText } from "./types";

export const projectLocales: readonly Locale[] = ["fa", "en", "ru"];

/** Same rule as the API: Persian text often carries Latin names, so a third of the letters is enough. */
export function detectProjectLanguage({ tagline, description }: Pick<ProjectText, "tagline" | "description">): Locale | undefined {
  const text = `${tagline} ${description}`;
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  if (!letters) return undefined;
  const share = (script: RegExp) => (text.match(script)?.length ?? 0) / letters;
  if (share(/\p{Script=Arabic}/gu) >= 0.3) return "fa";
  if (share(/\p{Script=Cyrillic}/gu) >= 0.3) return "ru";
  return "en";
}

/** Everything a visitor may search by: the text shown and the maker's own words. */
export const searchableText = (project: Project) =>
  [project, project.original].flatMap((text) => text ? [text.name, text.tagline, ...(text.tags ?? [])] : []).join(" ");

/** A language's name in the visitor's own language, for use inside a sentence. */
export const languageName = (language: Locale, locale: Locale) =>
  new Intl.DisplayNames([locale], { type: "language" }).of(language) ?? language;
