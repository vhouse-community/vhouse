import type { Metadata } from 'next';
import Link from '../../../components/ui/locale-link';
import { ArticlePage } from '../../../components/hub/hub';
import { ArticleBody } from '../../../components/hub/article-body';
import { Page } from '../../../components/feature/shared';
import { getBlogArticle } from '../../../lib/public-pages';
import { getLocale, getTranslator } from '../../../lib/locale-server';
import { openGraphLocale, type Locale } from '../../../lib/locale';
import { localePath } from '../../../lib/locale-path';
import { textDirection, textLanguage } from '../../../lib/text-direction';

type Props = { params: Promise<{ slug: string }> };
const articleUrl = (slug: string, locale: Locale) => new URL(localePath(`/blog/${encodeURIComponent(slug)}`, locale),
  process.env.APP_ORIGIN || 'https://vhouse.org').toString();

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = await getBlogArticle((await params).slug);
  if (!article) return {};
  const locale = await getLocale();
  const url = articleUrl(article.slug, locale);
  return {
    title: article.title, description: article.summary,
    alternates: { canonical: url },
    openGraph: { type: 'article', title: article.title, description: article.summary, url, locale: openGraphLocale(locale),
      publishedTime: article.createdAt, modifiedTime: article.updatedAt },
    twitter: { card: 'summary', title: article.title, description: article.summary },
  };
}

export default async function BlogPost({ params }: Props) {
  const { slug } = await params;
  const article = await getBlogArticle(slug);
  // Preserve the existing interactive retry and subscription behavior.
  if (!article || article.locked || !article.body) return <ArticlePage slug={slug} />;
  const t = await getTranslator();
  const locale = await getLocale();
  const url = articleUrl(article.slug, locale);
  const schema = {
    '@context': 'https://schema.org', '@type': 'BlogPosting',
    headline: article.title, description: article.summary, url,
    mainEntityOfPage: url,
    datePublished: article.createdAt, dateModified: article.updatedAt,
    inLanguage: textLanguage(article.body) ?? 'en',
    ...(article.author ? { author: { '@type': 'Person', name: article.author.name } } : {}),
  };
  return <Page narrow title={article.title} description={<span dir="auto">{article.summary}</span>}>
    <Link href="/blog">{t('Blog')}</Link>
    {article.author && <p dir="auto">{article.author.name}</p>}
    <ArticleBody body={article.body} />
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema).replace(/</g, '\\u003c') }} />
  </Page>;
}
