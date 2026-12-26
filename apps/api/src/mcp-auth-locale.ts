import type { Request } from 'express';

export type McpAuthLocale = 'en'|'fa'|'ru';
export function parseMcpAuthLocale(value: unknown): McpAuthLocale | undefined {
  return value === 'ru' || value === 'en' || value === 'fa' ? value : undefined;
}
export function requestMcpAuthLocale(req: Request): McpAuthLocale {
  const cookie = parseMcpAuthLocale(req.cookies?.['vhouse-active-locale']) ?? parseMcpAuthLocale(req.cookies?.['vhouse-locale']);
  if (cookie) return cookie;
  const languages = (req.get('accept-language') ?? '').split(',').map(item => {
    const [tag, ...params] = item.trim().split(';');
    const q = params.map(param => param.trim()).find(param => /^q=/i.test(param));
    return { locale: parseMcpAuthLocale(tag.split('-')[0].toLowerCase()), quality: q ? Number(q.slice(2)) : 1 };
  }).filter(item => item.locale && item.quality > 0 && item.quality <= 1).sort((a,b) => b.quality - a.quality);
  if (languages[0]?.locale) return languages[0].locale;
  return 'fa';
}
export function mcpLoginPath(path: string, locale: McpAuthLocale): string {
  // Always use an explicit prefix, including Persian, so a stale timezone or preference cannot redirect this interaction to another language.
  const login = '/' + locale + '/login';
  return login + '?' + new URLSearchParams({next: path, mcpLang: locale});
}
