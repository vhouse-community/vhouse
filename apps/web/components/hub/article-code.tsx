'use client';

import { Check, Copy } from 'lucide-react';
import React, { useEffect, useState, type CSSProperties } from 'react';
import { useTranslator } from '../ui/locale-provider';
import type { Language, highlightCode } from './code-highlight';

type Lines = Awaited<ReturnType<typeof highlightCode>>;

const labels: Record<Language, string> = {
  javascript: 'JavaScript', typescript: 'TypeScript', jsx: 'JSX', tsx: 'TSX', html: 'HTML', css: 'CSS',
  json: 'JSON', yaml: 'YAML', shellscript: 'Shell', python: 'Python', sql: 'SQL', go: 'Go',
  rust: 'Rust', java: 'Java', c: 'C', cpp: 'C++', csharp: 'C#', php: 'PHP', ruby: 'Ruby',
};
const aliases = new Map<string, Language>([
  ['js', 'javascript'], ['ts', 'typescript'], ['py', 'python'], ['yml', 'yaml'],
  ['bash', 'shellscript'], ['sh', 'shellscript'], ['shell', 'shellscript'], ['zsh', 'shellscript'],
  ['rs', 'rust'], ['rb', 'ruby'], ['c++', 'cpp'], ['cs', 'csharp'], ['c#', 'csharp'],
]);

export function codeLanguage(tag: string) {
  const key = tag.toLowerCase();
  const id = aliases.get(key) ?? key;
  return Object.hasOwn(labels, id) ? id as Language : undefined;
}

export function ArticleCode({ source, tag }: { source: string; tag: string }) {
  const t = useTranslator();
  const language = codeLanguage(tag);
  const [lines, setLines] = useState<Lines>();
  const [feedback, setFeedback] = useState<'copied' | 'error'>();

  useEffect(() => {
    setLines(undefined);
    if (!language || !source) return;
    let active = true;
    import('./code-highlight')
      .then(({ highlightCode }) => active ? highlightCode(source, language) : undefined)
      .then(tokens => { if (active) setLines(tokens); })
      .catch(() => { /* Keep plain text available if the highlighter fails to load. */ });
    return () => { active = false; };
  }, [language, source]);

  useEffect(() => {
    if (feedback !== 'copied') return;
    const timer = setTimeout(() => setFeedback(undefined), 3500);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(source);
      setFeedback('copied');
    } catch {
      setFeedback('error');
    }
  }

  const copied = feedback === 'copied';
  return (
    <figure dir="ltr">
      <figcaption>
        <bdi>{language ? labels[language] : t('Plain text')}</bdi>
        <button type="button" dir="auto" className="button" onClick={copy} disabled={!source} aria-live="polite">
          {copied ? <Check size={16} aria-hidden/> : <Copy size={16} aria-hidden/>}
          {t(copied ? 'Copied' : 'Copy code')}
        </button>
      </figcaption>
      {feedback === 'error' && <p dir="auto" role="alert">{t('Copy is unavailable. Select and copy the text instead.')}</p>}
      <pre dir="ltr" tabIndex={0}><code dir="ltr">{lines ? lines.map((line, index) => (
        <React.Fragment key={index}>
          {index > 0 && '\n'}
          {line.map(token => (
            <span key={token.offset} style={{
              '--code-dark': token.variants.dark.color,
              '--code-light': token.variants.light.color,
            } as CSSProperties}>{token.content}</span>
          ))}
        </React.Fragment>
      )) : source}</code></pre>
    </figure>
  );
}
