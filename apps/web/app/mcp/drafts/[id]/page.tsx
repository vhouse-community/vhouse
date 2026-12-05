import { getTranslator } from '../../../../lib/locale-server';
import { ReviewAgentDraft } from '../../../../components/feature/agent-drafts';
export async function generateMetadata(){const t=await getTranslator();return {title:t('Review before confirming')};}
export default async function Draft({params}:{params:Promise<{id:string}>}){const {id}=await params;return <ReviewAgentDraft id={id}/>;}
