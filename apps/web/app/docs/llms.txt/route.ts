import { docsIndex } from '../../../lib/vhouse-docs-text';
import { siteOrigin } from '../../../lib/site';

export function GET() {
  return new Response(docsIndex(siteOrigin),{
    headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=900, stale-while-revalidate=3600','X-Robots-Tag':'noindex'},
  });
}
