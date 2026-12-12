'use client';
import { useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { Bot } from 'lucide-react';
import { api } from '../../lib/api';
import type { AiTool, ProjectAiTool, Project, ProjectImageKind } from '../../lib/types';
import { ProjectSetupEditor } from './ai-stack';
import { ProjectImages, type ImageDraft } from './project-images';
import { useTranslator, useFormats } from '../ui/locale-provider';
import { Page, Status, LoadError, isApiStatus, useResource } from './shared';
import { DraftList, type AgentDraft } from './mcp-setup';
import s from './agent.module.css';

export function AgentDrafts() {
 const t=useTranslator(),[v,setV]=useState(0),state=useResource<AgentDraft[]>('/agent/drafts',v);
 return <Page title={t('Review agent drafts')} description={t('Your assistant prepares it. You review and confirm.')}><Link className="button" href="/mcp">MCP</Link>{state.error?<DraftError error={state.error} retry={()=>setV(x=>x+1)}/>:!state.data?<Status>{t('Loading…')}</Status>:<DraftList drafts={state.data}/>}</Page>;
}
function DraftError({error,retry}:{error:unknown;retry:()=>void}){const t=useTranslator(),path=usePathname();return isApiStatus(error,401)?<Link href={`/login?next=${encodeURIComponent(path)}`}>{t('Sign in to continue')}</Link>:<LoadError onRetry={retry}>{error instanceof Error?error.message:t('Please try again.')}</LoadError>;}
type DraftImage = ({ id: string } | { data: string }) & { kind?: ProjectImageKind | null };

function draftImages(images: unknown[], slug: string): ImageDraft[] {
  return images.flatMap((value, index): ImageDraft[] => {
    if (!value || typeof value !== 'object') return [];
    const image = value as Partial<DraftImage>;
    const key = `draft-image-${index}`;
    if ('id' in image && typeof image.id === 'string' && image.id.trim() && slug) {
      return [{ id: image.id, kind: image.kind, key, url: `/api/projects/${encodeURIComponent(slug)}/images/${encodeURIComponent(image.id)}` }];
    }
    if ('data' in image && typeof image.data === 'string' && image.data.trim()) {
      return [{
        data: image.data, kind: image.kind, key,
        url: `data:image/${image.data.startsWith('UklGR') ? 'webp' : 'jpeg'};base64,${image.data}`,
      }];
    }
    return [];
  });
}

function Fields({ value, skipImages = false }: { value: Record<string, unknown>; skipImages?: boolean }) {
  const t = useTranslator(), f = useFormats();
  const enums = new Set(['kind', 'stage', 'category', 'businessModel', 'businessCategory', 'availability', 'topic']);
  return <dl className={s.preview}>{Object.entries(value).map(([key, v]) => {
    if (skipImages && key === 'images') return null;
    let display;
    if (key === 'images' && Array.isArray(v)) {
      display = t('{count} images', { count: f.formatNumber(v.length) });
    } else if (key === 'aiStack' && Array.isArray(v)) {
      const tools = v.filter((item): item is AiTool => Boolean(item && typeof item.id === 'string' && typeof item.name === 'string'));
      display = tools.length ? <ul className={s.draftTools}>{tools.map(tool =>
        <li key={tool.id}><bdi>{tool.name}</bdi></li>
      )}</ul> : t('Not set');
    } else if (v && typeof v === 'object' && !Array.isArray(v)) {
      display = <Fields value={v as Record<string, unknown>} skipImages={skipImages} />;
    } else if (Array.isArray(v)) {
      display = v.map(x => typeof x === 'object' ? JSON.stringify(x) : String(x)).join(', ');
    } else if (typeof v === 'boolean') {
      display = t(v ? 'Yes' : 'No');
    } else if (v === null) {
      display = t('Not set');
    } else if (typeof v === 'number') {
      display = f.formatNumber(v);
    } else {
      display = enums.has(key) ? t(`Agent value: ${String(v)}`) : String(v);
    }
    return <div key={key}><dt>{t(`Agent field: ${key}`)}</dt><dd dir="auto">{display}</dd></div>;
  })}</dl>;
}

function DraftProjectMedia({ project, slug, busy, existing, onSave }: {
  project: Record<string, unknown>;
  slug: string;
  busy: boolean;
  existing?: Project;
  onSave: (project: Record<string, unknown>) => void;
}) {
  const t = useTranslator();
  const [images, setImages] = useState<ImageDraft[]>();
  const [tools, setTools] = useState<ProjectAiTool[]>();
  const [processing, setProcessing] = useState(false);
  const projectImages = Array.isArray(project.images)
    ? draftImages(project.images, slug)
    : existing && (existing.images ?? []).map(image => ({ ...image, key: image.id }));
  const projectTools = Array.isArray(project.aiStack) ? project.aiStack as ProjectAiTool[] : existing && (existing.aiStack ?? []);
  function save() {
    onSave({
      ...project,
      ...(images && { images: images.map(image => 'id' in image ? { id: image.id, kind: image.kind } : { data: image.data, kind: image.kind }) }),
      ...(tools && { aiStack: tools }),
    });
  }
  return <div className={s.draftMediaEditor}>
    <ProjectImages images={images ?? projectImages ?? []} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={busy} />
    {images && <Status>{t('Save the draft changes to keep these images.')}</Status>}
    <ProjectSetupEditor value={tools ?? projectTools ?? []} onChange={setTools} disabled={busy} />
    <button type="button" className="button" disabled={busy || processing || (!images && !tools)} onClick={save}>{t('Save draft changes')}</button>
  </div>;
}

export function ReviewAgentDraft({id}:{id:string}) {
 const t=useTranslator(),f=useFormats(),[v,setV]=useState(0),state=useResource<AgentDraft>(`/agent/drafts/${encodeURIComponent(id)}`,v);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[edit,setEdit]=useState<string|null>(null);
 const [editMedia,setEditMedia]=useState(false);
 const d=state.data,active=d?.status==='pending'&&Date.parse(d.expiresAt)>Date.now(),deletion=d?.kind==='project_delete';
 const project = d?.kind === 'project' ? d.payload : d?.kind === 'project_update' ? d.payload.project as Record<string, unknown> : undefined;
 const slug = d?.kind === 'project_update' ? String(d.payload.slug) : '';
 const galleryUnchanged = Boolean(slug && project?.images === undefined);
 const needsCurrent = active && slug && (galleryUnchanged || (editMedia && !Array.isArray(project?.aiStack)));
 const existing = useResource<Project>(needsCurrent ? `/projects/${encodeURIComponent(slug)}` : null, v);
 const previews = Array.isArray(project?.images) ? draftImages(project.images, slug) : [];
 const missingImages = Boolean(project && !(galleryUnchanged ? existing.data?.images?.length : previews.length));
 async function act(action:'confirm'|'reject'|'save', payload?: Record<string, unknown>) {
  if(!d || (action==='confirm' && missingImages))return;setBusy(true);setError('');
  try {await api(`/agent/drafts/${encodeURIComponent(id)}${action==='save'?'':`/${action}`}`,{method:action==='save'?'PATCH':'POST',body:JSON.stringify(action==='save'?{revision:d.revision,payload:payload ?? JSON.parse(edit??'{}')}:{revision:d.revision})});setEdit(null);setEditMedia(false);setV(x=>x+1);}catch(e){setError(e instanceof SyntaxError?t('Enter valid JSON.'):e instanceof Error?e.message:t('Please try again.'));}finally{setBusy(false);}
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
      <Fields value={d.payload} skipImages={Boolean(project)}/>
     </section>
     {project && <section className={s.panel} aria-labelledby="draft-images-heading">
      <div className={s.managementHeading}>
       <h2 id="draft-images-heading">{t('Product images')}</h2>
       {active && edit===null && <button className="button" type="button" disabled={busy} onClick={()=>setEditMedia(open=>!open)} aria-expanded={editMedia}>
        {t(editMedia ? 'Cancel editing' : missingImages && (!galleryUnchanged || existing.data) ? 'Add images' : 'Edit images and AI tools')}
       </button>}
      </div>
      {existing.error ? <LoadError onRetry={()=>setV(x=>x+1)}>{t('Could not load current project details.')}</LoadError>
       : needsCurrent && !existing.data ? <Status>{t('Loading…')}</Status>
       : editMedia && active
       ? <DraftProjectMedia existing={existing.data} project={project} slug={slug} busy={busy} onSave={values=>void act('save', d.kind==='project' ? values : { ...d.payload, project: values })} />
       : previews.length
        ? <ul className={s.draftImages}>{previews.map((image, index) =>
          <li key={image.key}>
           <Image src={image.url} width={160} height={100} alt={t('Image {index}', { index: f.formatNumber(index + 1) })} unoptimized />
          </li>)}
         </ul>
        : active && missingImages ? <p role="status" className={s.draftImageNotice}>{t('At least one image is required to publish or update a project.')}</p>
        : <p className={s.draftImageNotice}>{t(galleryUnchanged ? 'The current project images will stay as they are.' : 'No images were attached to this draft.')}</p>}
     </section>}
     {active ? (
      <section className={s.panel}>
       <p>{t(deletion ? 'Confirming permanently deletes this project, its images, votes and analytics. Existing project updates stay but are unlinked.' : 'Confirming applies this change to your account. It will be published only as shown.')}</p>
       <div className={s.actions}>
        <button className="button primary" disabled={busy||edit!==null||editMedia||missingImages} onClick={()=>act('confirm')}>{t(deletion ? 'Confirm project deletion' : 'Confirm and apply')}</button>
        <button className="button" disabled={busy} onClick={()=>act('reject')}>{t('Reject draft')}</button>
        {!deletion && !editMedia && <button className="button" disabled={busy} onClick={()=>setEdit(edit===null?JSON.stringify(d.payload,null,2):null)}>{t(edit===null?'Edit details':'Cancel editing')}</button>}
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
