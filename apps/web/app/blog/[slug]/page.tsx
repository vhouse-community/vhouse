import type { Metadata } from 'next';
import Link from '../../../components/ui/locale-link';
import { ArticlePage } from '../../../components/hub/hub';
import { ArticleBody } from '../../../components/hub/article-body';
import { Page } from '../../../components/feature/shared';
import { getBlogArticle } from '../../../lib/public-pages';
import { getLocale, getTranslator } from '../../../lib/locale-server';
import { siteUrl } from '../../../lib/site';
import { textLanguage } from '../../../lib/text-direction';

type Props = { params: Promise<{ slug: string }> };
import { openGraphLocale, type Locale } from "../../../lib/locale";
import { localePath } from "../../../lib/locale-path";
const articleUrl = (slug: string, locale: Locale) => siteUrl(localePath(`/blog/${encodeURIComponent(slug)}`, locale));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getBlogArticle((await params).slug);
  if (!article?.published || article.kind !== 'blog') return { robots: { index: false } };
  const locale = await getLocale();
  const url = articleUrl(article.slug, locale);
  return {
    title: article.title, description: article.summary,
    alternates: { canonical: url },
    openGraph: { type: 'article', title: article.title, description: article.summary, url, locale: openGraphLocale(locale),
      publishedTime: article.publishedAt ?? article.createdAt, modifiedTime: article.updatedAt },
    twitter: { card: 'summary', title: article.title, description: article.summary },
  };
}

export default async function BlogPost({ params }: Props) {
  const { slug } = await params;
  const article = await getBlogArticle(slug);
  // Preserve the existing interactive retry and subscription behavior.
  if (!article?.published || article.kind !== 'blog' || article.locked || !article.body) {
    return <ArticlePage slug={slug} />;
  }
  const t = await getTranslator();
  const locale = await getLocale();
  const url = articleUrl(article.slug, locale);
  const schema = {
    '@context': 'https://schema.org', '@type': 'BlogPosting',
    headline: article.title, description: article.summary, url,
    mainEntityOfPage: url,
    datePublished: article.publishedAt ?? article.createdAt, dateModified: article.updatedAt,
    inLanguage: textLanguage(article.body) ?? 'en',
    ...(article.author ? { author: { '@type': 'Person', name: article.author.name } } : {}),
  };
  return <Page narrow title={article.title} description={<span dir="auto">{article.summary}</span>}>
    <Link href="/blog">{t('Blog')}</Link>
    {article.author && <p dir="auto">{article.author.name}</p>}
    {article.audioUrl && <audio controls preload="none" src={article.audioUrl} aria-label={article.title} />}
    <ArticleBody body={article.body} />
    {article.projectSlug && <Link className="button" href={`/projects/${encodeURIComponent(article.projectSlug)}`}>
      {t('Related product')}
    </Link>}
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
  </Page>;
}
