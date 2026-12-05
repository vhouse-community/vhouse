import { getTranslator } from '../../../lib/locale-server';
import { AgentDrafts } from '../../../components/feature/agent-drafts';
export async function generateMetadata(){const t=await getTranslator();return {title:t('Review agent drafts')};}
export default function Drafts(){return <AgentDrafts/>;}
