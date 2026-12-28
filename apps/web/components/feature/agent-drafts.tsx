'use client';
import { TelegramInvite } from "./telegram-invite";
import { useEffect, useRef, useState } from 'react';
import Link from "../ui/locale-link";
import Image from 'next/image';
import { usePathname } from "../../lib/locale-navigation";
import { Bot } from 'lucide-react';
import { api } from '../../lib/api';
import type { AiTool, ProjectAiTool, Project, ProjectImageKind, Maker } from '../../lib/types';
import { ProjectSetupEditor } from './ai-stack';
import { ProjectImages, type ImageDraft } from './project-images';
import { avatarAccept, avatarFormatsHint, avatarProcessingHint, AvatarPreparationError, prepareAvatar } from '../../lib/prepare-avatar';
import { useTranslator, useFormats } from '../ui/locale-provider';
import { languageNames, type Locale } from '../../lib/locale';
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
  const enums = new Set(['kind', 'stage', 'category', 'businessModel', 'businessCategory', 'availability', 'topic', 'operation']);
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
      display = key === 'language' && Object.hasOwn(languageNames, String(v)) ? languageNames[v as Locale] : enums.has(key) ? t(`Agent value: ${String(v)}`) : key === 'visibility' || key === 'notification' ? t(String(v)) : String(v);
    }
    return <div key={key}><dt>{Object.hasOwn(languageNames, key) ? languageNames[key as Locale] : t(`Agent field: ${key}`)}</dt><dd dir="auto">{display}</dd></div>;
  })}</dl>;
}

type AvatarChange = { data: string } | null | undefined;

function avatarSource(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || !('data' in value) || typeof value.data !== 'string') return;
  const data = value.data;
  const mime = data.startsWith('UklGR') ? 'webp' : data.startsWith('/9j/') ? 'jpeg' : undefined;
  if (!mime || !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return;
  return `data:image/${mime};base64,${data}`;
}

/** Leave the original media payload intact when a reviewer edits non-media fields. */
function profileDetails(payload: Record<string, unknown>) {
  const { avatar: _avatar, ...fields } = payload;
  return fields;
}

function ReviewPhoto({ src, label }: { src?: string; label: string }) {
  const t = useTranslator();
  const [failed, setFailed] = useState<string>();
  return <figure className={s.reviewPhoto}>
    {src && failed !== src
      ? <Image src={src} width={112} height={112} alt={label} unoptimized onError={() => setFailed(src)} />
      : <span className={s.reviewPhotoEmpty}>{t(src ? 'Image unavailable' : 'No profile photo')}</span>}
    <figcaption>{label}</figcaption>
  </figure>;
}

function DraftProfileMedia({ profile, payload, active, busy, editing, setEditing, onSave }: {
  profile?: Maker | null; payload: Record<string, unknown>; active: boolean; busy: boolean;
  editing: boolean; setEditing: (open: boolean) => void; onSave: (avatar: AvatarChange) => void;
}) {
  const t = useTranslator();
  const input = useRef<HTMLInputElement>(null);
  const [choice, setChoice] = useState<AvatarChange>();
  const [changed, setChanged] = useState(false);
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState('');
  const next = editing && changed ? choice : payload.avatar;
  const current = profile?.avatarMimeType ? `/api/makers/${encodeURIComponent(profile.handle)}/avatar` : undefined;
  const proposed = next === undefined ? current : next === null ? undefined : avatarSource(next);
  const onlyPhotoChange = changed && choice === undefined && !Object.keys(profileDetails(payload)).length;
  return <section className={s.panel} aria-labelledby="draft-profile-photo">
    <div className={s.managementHeading}>
      <h2 id="draft-profile-photo">{t('Profile photo')}</h2>
      {active && <button type="button" className="button" disabled={busy || pending} aria-expanded={editing}
        onClick={() => setEditing(!editing)}>{t(editing ? 'Cancel editing' : 'Edit photo')}</button>}
    </div>
    <div className={s.reviewPhotos}>
      {active && profile !== undefined && <ReviewPhoto src={current} label={t('Current photo')} />}
      {next !== undefined && <ReviewPhoto src={proposed} label={t(next === null ? 'Remove photo' : 'Proposed photo')} />}
    </div>
    {!active && next === undefined ? <p>{t('No photo change was proposed.')}</p> :
      next === undefined ? <p>{t('Your current profile photo will stay as it is.')}</p> :
      next === null ? <p>{t('Confirming removes your profile photo and disables automatic photo import.')}</p> :
      !proposed ? <Status error>{t('Could not open this image.')}</Status> :
      <p>{t('Confirming makes the proposed profile photo public.')}</p>}
    {editing && active && <div className={s.draftMediaEditor}>
      <input ref={input} type="file" accept={avatarAccept} hidden disabled={busy || pending}
        aria-label={t('Change photo')} onChange={async event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (!file) return;
          setPending(true); setNotice('');
          try { const image = await prepareAvatar(file); setChoice({ data: image.data }); setChanged(true); }
          catch (error) { setNotice(error instanceof AvatarPreparationError ? t(error.message) : t('Could not open this image.')); }
          finally { setPending(false); }
        }} />
      <div className={s.actions}>
        <button type="button" className="button" disabled={busy || pending} onClick={() => input.current?.click()}>{t(pending ? 'Preparing photo…' : 'Change photo')}</button>
        <button type="button" className="button" disabled={busy || pending} onClick={() => { setChoice(null); setChanged(true); setNotice(''); }}>{t('Remove photo')}</button>
        <button type="button" className="button" disabled={busy || pending} onClick={() => { setChoice(undefined); setChanged(true); setNotice(''); }}>{t('Keep current photo')}</button>
      </div>
      <small>{t(avatarFormatsHint)}</small>
          <small>{t(avatarProcessingHint)}</small>
      {notice && <Status error>{notice}</Status>}
      {onlyPhotoChange && <Status>{t('This draft only changes the photo. Reject it to keep your current photo.')}</Status>}
      <button type="button" className="button" disabled={busy || pending || !changed || onlyPhotoChange}
        onClick={() => onSave(choice)}>{t('Save draft changes')}</button>
    </div>}
  </section>;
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
 const [editAvatar,setEditAvatar]=useState(false);
 const [deploymentReady,setDeploymentReady]=useState(false);
 const d=state.data,active=d?.status==='pending'&&Date.parse(d.expiresAt)>Date.now(),deletion=d?.kind==='project_delete',deployment=d?.kind==='deployment';
 const fixedSocial=d?.kind==='group_membership'||d?.kind==='follow_maker'||d?.kind==='bookmark_post'||d?.kind==='mark_notification_read';
 const isProfile = d?.kind === 'profile';
 const profile = useResource<Maker | null>(isProfile && active ? '/auth/me' : null, v);
 const project = d?.kind === 'project' ? d.payload : d?.kind === 'project_update' ? d.payload.project as Record<string, unknown> : undefined;
 const slug = d?.kind === 'project_update' ? String(d.payload.slug) : '';
 const galleryUnchanged = Boolean(slug && project?.images === undefined);
 const needsCurrent = active && slug && (galleryUnchanged || (editMedia && !Array.isArray(project?.aiStack)));
 const existing = useResource<Project>(needsCurrent ? `/projects/${encodeURIComponent(slug)}` : null, v);
 const previews = Array.isArray(project?.images) ? draftImages(project.images, slug) : [];
 const missingImages = Boolean(project && !(galleryUnchanged ? existing.data?.images : previews)?.some(image => image.kind !== 'icon'));
 async function act(action:'confirm'|'reject'|'save', payload?: Record<string, unknown>) {
  if(!d || (action==='confirm' && (missingImages || (deployment && !deploymentReady))))return;setBusy(true);setError('');
  try {await api(`/agent/drafts/${encodeURIComponent(id)}${action==='save'?'':`/${action}`}`,{method:action==='save'?'PATCH':'POST',body:JSON.stringify(action==='save'?{revision:d.revision,payload:payload ?? JSON.parse(edit??'{}')}:{revision:d.revision})});if(isProfile && action==='confirm')window.dispatchEvent(new CustomEvent('vhouse:session'));setEdit(null);setEditMedia(false);setEditAvatar(false);setV(x=>x+1);}catch(e){setError(e instanceof SyntaxError?t('Enter valid JSON.'):e instanceof Error?e.message:t('Please try again.'));}finally{setBusy(false);}
 }
 function saveDetails() {
  try {
    const parsed: unknown = JSON.parse(edit ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new SyntaxError();
    const fields = parsed as Record<string, unknown>;
    if (isProfile && d) {
      const next = profileDetails(fields);
      if ('avatar' in d.payload) next.avatar = d.payload.avatar;
      void act('save', next);
    } else void act('save', fields);
  } catch { setError(t('Enter valid JSON.')); }
 }
 function savePhoto(avatar: AvatarChange) {
   if (!d) return;
   const payload = profileDetails(d.payload);
   if (avatar !== undefined) payload.avatar = avatar;
   void act('save', payload);
 }
 const resultLink = useRef<HTMLAnchorElement>(null);
 const publishedProject = d?.kind === 'project' && d.status === 'published';
 useEffect(() => {
   if (publishedProject && v > 0) resultLink.current?.focus();
 }, [publishedProject, v]);
 const target=d?.result?.url,link=target?.startsWith('/')&&!target.startsWith('//')&&!target.includes('\\')?target:null;
 return (
  <Page narrow title={t(publishedProject ? 'Project published' : 'Review before confirming')} description={!publishedProject && t('Nothing is published or sent until you confirm here.')}>
   <p><Link href="/mcp/drafts">{t('Review agent drafts')}</Link></p>
   {error&&<Status error>{error}</Status>}
   {state.error ? <DraftError error={state.error} retry={()=>setV(x=>x+1)}/> : !d ? <Status>{t('Loading…')}</Status> : (
    <div className={s.stack}>
     {publishedProject && <>
      {link && <Link ref={resultLink} className="button primary" href={link}>{t('View result')}</Link>}
      <TelegramInvite projectName={typeof d.payload.name === 'string' ? d.payload.name : undefined} />
     </>}
     <section className={s.panel}>
      <h2>{t(`Agent action: ${d.kind}`)}</h2>
      <p className={s.draftAgent}><Bot size={15} aria-hidden />{t('Prepared by')} <bdi>{d.agentName ?? t('MCP client')}</bdi></p>
      <p className={s.clientNameNote}>{t('Client name is supplied by the connected app.')}</p>
      <p>{t(deployment&&d.status==='published'?'Deployment queued':`Agent status: ${d.status}`)}</p>
      <p>{t('Expires: {date}',{date:f.formatDateTime(d.expiresAt)})}</p>
      {!deployment && <Fields value={isProfile ? profileDetails(d.payload) : d.payload} skipImages={Boolean(project)} />}
      {deployment && <DeploymentReview payload={d.payload} onReady={setDeploymentReady} />}
     </section>
     {isProfile && <DraftProfileMedia key={`${d.revision}-${editAvatar}`} profile={profile.data} payload={d.payload}
       active={Boolean(active && edit===null)} busy={busy} editing={editAvatar} setEditing={setEditAvatar} onSave={savePhoto} />}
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
        ? <><ul className={s.draftImages}>{previews.map((image, index) =>
          <li key={image.key}>
           <Image src={image.url} width={160} height={100} alt={t('Image {index}', { index: f.formatNumber(index + 1) })} unoptimized />
          </li>)}
         </ul>{active && missingImages && <p role="status" className={s.draftImageNotice}>{t('At least one image is required to publish or update a project.')}</p>}</>
        : active && missingImages ? <p role="status" className={s.draftImageNotice}>{t('At least one image is required to publish or update a project.')}</p>
        : <p className={s.draftImageNotice}>{t(galleryUnchanged ? 'The current project images will stay as they are.' : 'No images were attached to this draft.')}</p>}
     </section>}
     {active ? (
      <section className={s.panel}>
       <p>{t(deployment ? 'Confirming starts builds for these services in your hosting accounts and may consume credits. Database data is not reset.' : deletion ? 'Confirming permanently deletes this project, its images, votes and analytics. Existing project updates stay but are unlinked.' : fixedSocial ? 'Confirming applies only this exact reviewed action. A new follow notifies the maker; saving or marking read affects your own account.' : 'Confirming applies this change to your account. It will be published only as shown.')}</p>
       <div className={s.actions}>
        <button className="button primary" disabled={busy||edit!==null||editMedia||editAvatar||missingImages||(deployment&&!deploymentReady)} onClick={()=>act('confirm')}>{t(deployment ? 'Confirm and deploy application' : deletion ? 'Confirm project deletion' : 'Confirm and apply')}</button>
        <button className="button" disabled={busy} onClick={()=>act('reject')}>{t('Reject draft')}</button>
        {!deletion && !deployment && !fixedSocial && !editMedia && !editAvatar && <button className="button" disabled={busy} onClick={()=>setEdit(edit===null?JSON.stringify(isProfile ? profileDetails(d.payload) : d.payload,null,2):null)}>{t(edit===null?'Edit details':'Cancel editing')}</button>}
       </div>
       {edit!==null&&<><label className={s.field}>{t('Draft details (JSON)')}<textarea dir="ltr" value={edit} onChange={e=>setEdit(e.target.value)}/></label><button className="button" disabled={busy} onClick={saveDetails}>{t('Save draft changes')}</button><p>{t('Save your changes, then review the updated draft before confirming.')}</p></>}
      </section>
     ) : <Status>{t(d.status==='pending'?'This draft has expired. Ask your assistant to prepare a new one.':d.status==='published'?'This change has already been applied.':'This draft is closed.')}</Status>}
     {!publishedProject && link&&<Link className="button primary" href={link}>{t('View result')}</Link>}
    </div>
   )}
  </Page>
 );
}

function DeploymentReview({payload,onReady}:{payload:Record<string,unknown>;onReady:(ready:boolean)=>void}) {
 const t=useTranslator();
 const state=useResource<{targets:Array<{id:string;name:string;provider:string;repository:string;branch:string}>}>("/deployments");
 const ids=Array.isArray(payload.targetIds)?payload.targetIds:[];
 const matched=state.data?.targets.filter(target=>ids.includes(target.id));
 useEffect(()=>{onReady(Boolean(matched?.length && matched.length===ids.length));},[state.data,payload,onReady]);
 return <div>{state.error?<Status error>{t('Could not load deployments.')}</Status>:!state.data?<Status>{t('Loading…')}</Status>:<>
 <p>{t('These services will be deployed together. Your hosting account provides the infrastructure.')}</p>
 <ul>{state.data.targets.filter(target=>ids.includes(target.id)).map(target=><li key={target.id}><strong>{target.name}</strong> · <bdi>{target.provider}</bdi><p dir="ltr">{target.repository} · {target.branch}</p></li>)}</ul>
 <Link href={`/deployments?project=${String(payload.projectId)}`}>{t('Review hosting settings')}</Link>
 </>}</div>;
}
