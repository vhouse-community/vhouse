import type { Metadata } from 'next';
import { VhouseDocs } from '../../components/feature/vhouse-docs';
import { getLocale } from '../../lib/locale-server';
import { readDocsLanguage, docsLabels } from '../../lib/vhouse-docs';

type Props = { searchParams: Promise<{lang?: string}> };
export async function generateMetadata({searchParams}: Props): Promise<Metadata> {
  const language=readDocsLanguage((await searchParams).lang,await getLocale());
  return {title:docsLabels.title[language],description:docsLabels.lead[language]};
}
export default async function DocsPage({searchParams}:Props) {
  const language=readDocsLanguage((await searchParams).lang,await getLocale());
  return <VhouseDocs language={language}/>;
}
