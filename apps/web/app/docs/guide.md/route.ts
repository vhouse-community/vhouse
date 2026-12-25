import { docsMarkdown } from '../../../lib/vhouse-docs-text';
import { readDocsLanguage } from '../../../lib/vhouse-docs';
import { siteOrigin } from '../../../lib/site';

export function GET(request: Request) {
  const language=readDocsLanguage(new URL(request.url).searchParams.get('lang'));
  return new Response(docsMarkdown(language,siteOrigin),{
    headers:{'Content-Type':'text/markdown; charset=utf-8','Content-Language':language,'Cache-Control':'public, max-age=900, stale-while-revalidate=3600','X-Robots-Tag':'noindex'},
  });
}
