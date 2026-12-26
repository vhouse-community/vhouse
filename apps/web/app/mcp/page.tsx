import { sectionMetadata } from "../../lib/seo";
import type { Metadata } from 'next';
import { McpSetup } from '../../components/feature/mcp-setup';
import { getLocale } from '../../lib/locale-server';

export async function generateMetadata(): Promise<Metadata> {
  return sectionMetadata(await getLocale(), "/mcp");
}

export default async function McpPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  return <McpSetup task={task} />;
}
