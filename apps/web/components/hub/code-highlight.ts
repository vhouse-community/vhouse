import { createHighlighterCore, type HighlighterCore } from 'shiki/core';
import { createJavaScriptRegexEngine } from 'shiki/engine/javascript';
import light from 'shiki/themes/github-light-default.mjs';
import dark from 'shiki/themes/github-dark-default.mjs';

// Only load grammars we ship. Never use a fence label as an import path.
const grammars = {
  javascript: () => import('shiki/langs/javascript.mjs'),
  typescript: () => import('shiki/langs/typescript.mjs'),
  jsx: () => import('shiki/langs/jsx.mjs'),
  tsx: () => import('shiki/langs/tsx.mjs'),
  html: () => import('shiki/langs/html.mjs'),
  css: () => import('shiki/langs/css.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  yaml: () => import('shiki/langs/yaml.mjs'),
  shellscript: () => import('shiki/langs/shellscript.mjs'),
  python: () => import('shiki/langs/python.mjs'),
  sql: () => import('shiki/langs/sql.mjs'),
  go: () => import('shiki/langs/go.mjs'),
  rust: () => import('shiki/langs/rust.mjs'),
  java: () => import('shiki/langs/java.mjs'),
  c: () => import('shiki/langs/c.mjs'),
  cpp: () => import('shiki/langs/cpp.mjs'),
  csharp: () => import('shiki/langs/csharp.mjs'),
  php: () => import('shiki/langs/php.mjs'),
  ruby: () => import('shiki/langs/ruby.mjs'),
};

export type Language = keyof typeof grammars;

let highlighter: Promise<HighlighterCore> | undefined;

export async function highlightCode(code: string, lang: Language) {
  highlighter ??= createHighlighterCore({
    engine: createJavaScriptRegexEngine(),
    themes: [light, dark],
    langs: [],
  }).catch(error => {
    highlighter = undefined;
    throw error;
  });
  const [shiki, grammar] = await Promise.all([highlighter, grammars[lang]()]);
  if (!shiki.getLoadedLanguages().includes(lang)) await shiki.loadLanguage(grammar.default);
  return shiki.codeToTokensWithThemes(code, {
    lang,
    themes: { light: light.name, dark: dark.name },
    tokenizeMaxLineLength: 1000,
    tokenizeTimeLimit: 50,
  });
}
