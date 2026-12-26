import { pageMetadata } from "../../../lib/seo";
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { VhouseDocs } from '../../../components/feature/vhouse-docs';
import { getLocale } from '../../../lib/locale-server';
import { readDocsLanguage, docsLabels, docsLocalePath } from '../../../lib/vhouse-docs';

type Props = {searchParams: Promise<{lang?:string}>};
export async function generateMetadata({searchParams}:Props):Promise<Metadata> {
  const language=readDocsLanguage((await searchParams).lang,await getLocale());
  return pageMetadata(language, "/mcp/docs", 'MCP · '+docsLabels.title[language], docsLabels.lead[language]);
}
export default async function McpDocsPage({searchParams}:Props) {
  const language=await getLocale();
  const selected=readDocsLanguage((await searchParams).lang,language);
  if(selected!==language) redirect(docsLocalePath('/mcp/docs',selected));
  return <VhouseDocs language={language} mcpEntry/>;
}
