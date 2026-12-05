import { getTranslator } from "../../../lib/locale-server";
export async function generateMetadata() { const t = await getTranslator(); return { title: t("List a project with MCP") }; }
import { McpSetup } from '../../../components/feature/mcp-setup';
export default function McpPage() { return <McpSetup task="project" />; }
