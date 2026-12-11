import type { Metadata } from 'next';
import { McpSetup } from '../../components/feature/mcp-setup';

export const metadata: Metadata = { title: 'MCP' };

export default async function McpPage({ searchParams }: { searchParams: Promise<{ task?: string }> }) {
  const { task } = await searchParams;
  return <McpSetup task={task} />;
}
