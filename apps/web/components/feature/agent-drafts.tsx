'use client';
import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { api } from '../../lib/api';
import { useTranslator, useFormats } from '../ui/locale-provider';
import { Page, Status, LoadError, isApiStatus, useResource } from './shared';
import { DraftList, type AgentDraft } from './mcp-setup';
import s from './agent.module.css';

export function AgentDrafts() {
 const t=useTranslator(),[v,setV]=useState(0),state=useResource<AgentDraft[]>('/agent/drafts',v);
 return <Page title={t('Review agent drafts')} description={t('Your assistant prepares it. You review and confirm.')}><Link className="button" href="/mcp">{t('Connected assistants')}</Link>{state.error?<DraftError error={state.error} retry={()=>setV(x=>x+1)}/>:!state.data?<Status>{t('Loading…')}</Status>:<DraftList drafts={state.data}/>}</Page>;
}
function DraftError({error,retry}:{error:unknown;retry:()=>void}){const t=useTranslator(),path=usePathname();return isApiStatus(error,401)?<Link href={`/login?next=${encodeURIComponent(path)}`}>{t('Sign in to continue')}</Link>:<LoadError onRetry={retry}>{error instanceof Error?error.message:t('Please try again.')}</LoadError>;}
function Fields({value}:{value:Record<string,unknown>}) {
 const t=useTranslator(),f=useFormats();
 const enums = new Set(['kind','stage','category','businessModel','businessCategory','availability','topic']);
 return <dl className={s.preview}>{Object.entries(value).map(([key,v])=><div key={key}><dt>{t(`Agent field: ${key}`)}</dt><dd dir="auto">{key==='images'&&Array.isArray(v)?t('{count} images',{count:f.formatNumber(v.length)}):v&&typeof v==='object'&&!Array.isArray(v)?<Fields value={v as Record<string,unknown>}/>:Array.isArray(v)?v.map(x=>typeof x==='object'?JSON.stringify(x):String(x)).join(', '):typeof v==='boolean'?t(v?'Yes':'No'):v===null?t('Not set'):typeof v==='number'?f.formatNumber(v):enums.has(key)?t(`Agent value: ${String(v)}`):String(v)}</dd></div>)}</dl>;
}
export function ReviewAgentDraft({id}:{id:string}) {
 const t=useTranslator(),f=useFormats(),[v,setV]=useState(0),state=useResource<AgentDraft>(`/agent/drafts/${encodeURIComponent(id)}`,v);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[edit,setEdit]=useState<string|null>(null);
 const d=state.data,active=d?.status==='pending'&&Date.parse(d.expiresAt)>Date.now(),deletion=d?.kind==='project_delete';
 async function act(action:'confirm'|'reject'|'save') {
  if(!d)return;setBusy(true);setError('');
  try {await api(`/agent/drafts/${encodeURIComponent(id)}${action==='save'?'':`/${action}`}`,{method:action==='save'?'PATCH':'POST',body:JSON.stringify(action==='save'?{revision:d.revision,payload:JSON.parse(edit??'{}')}:{revision:d.revision})});setEdit(null);setV(x=>x+1);}catch(e){setError(e instanceof SyntaxError?t('Enter valid JSON.'):e instanceof Error?e.message:t('Please try again.'));}finally{setBusy(false);}
 }
 const target=d?.result?.url,link=target?.startsWith('/')&&!target.startsWith('//')&&!target.includes('\\')?target:null;
 return (
  <Page narrow title={t('Review before confirming')} description={t('Nothing is published or sent until you confirm here.')}>
   <p><Link href="/mcp/drafts">{t('Review agent drafts')}</Link></p>
   {error&&<Status error>{error}</Status>}
   {state.error ? <DraftError error={state.error} retry={()=>setV(x=>x+1)}/> : !d ? <Status>{t('Loading…')}</Status> : (
    <div className={s.stack}>
     <section className={s.panel}>
      <h2>{t(`Agent action: ${d.kind}`)}</h2>
      <p className={s.draftAgent}><Bot size={15} aria-hidden />{t('Prepared by')} <bdi>{d.agentName ?? t('MCP client')}</bdi></p>
      <p className={s.clientNameNote}>{t('Client name is supplied by the connected app.')}</p>
      <p>{t(`Agent status: ${d.status}`)}</p>
      <p>{t('Expires: {date}',{date:f.formatDateTime(d.expiresAt)})}</p>
      <Fields value={d.payload}/>
     </section>
     {active ? (
      <section className={s.panel}>
       <p>{t(deletion ? 'Confirming permanently deletes this project, its images, votes and analytics. Existing project updates stay but are unlinked.' : 'Confirming applies this change to your account. It will be published only as shown.')}</p>
       <div className={s.actions}>
        <button className="button primary" disabled={busy||edit!==null} onClick={()=>act('confirm')}>{t(deletion ? 'Confirm project deletion' : 'Confirm and apply')}</button>
        <button className="button" disabled={busy} onClick={()=>act('reject')}>{t('Reject draft')}</button>
        {!deletion && <button className="button" disabled={busy} onClick={()=>setEdit(edit===null?JSON.stringify(d.payload,null,2):null)}>{t(edit===null?'Edit details':'Cancel editing')}</button>}
       </div>
       {edit!==null&&<><label className={s.field}>{t('Draft details (JSON)')}<textarea dir="ltr" value={edit} onChange={e=>setEdit(e.target.value)}/></label><button className="button" disabled={busy} onClick={()=>act('save')}>{t('Save draft changes')}</button><p>{t('Save your changes, then review the updated draft before confirming.')}</p></>}
      </section>
     ) : <Status>{t(d.status==='pending'?'This draft has expired. Ask your assistant to prepare a new one.':d.status==='published'?'This change has already been applied.':'This draft is closed.')}</Status>}
     {link&&<Link className="button primary" href={link}>{t('View result')}</Link>}
    </div>
   )}
  </Page>
 );
}
