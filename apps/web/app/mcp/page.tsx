import { getTranslator } from '../../lib/locale-server';
import { McpSetup } from '../../components/feature/mcp-setup';
export async function generateMetadata(){const t=await getTranslator();return {title:t('Connect your agent')};}
export default async function McpPage({searchParams}:{searchParams:Promise<{task?:string}>}){const {task}=await searchParams;return <McpSetup task={task}/>;}
