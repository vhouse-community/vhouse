import type { Metadata } from 'next';
import { McpSetup } from '../../components/feature/mcp-setup';
import { getTranslator } from '../../lib/locale-server';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslator();
  return { title: t('MCP') };
}

export default async function McpPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  return <McpSetup task={task} />;
}
