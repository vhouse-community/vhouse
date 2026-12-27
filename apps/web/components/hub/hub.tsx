"use client";
import { ArticleBody, PlainArticle } from './article-reader';
import { DeviceNotifications } from './device-notifications';
import Link from "../ui/locale-link";
import { usePathname } from "../../lib/locale-navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api } from '../../lib/api';
import { textDirection } from '../../lib/text-direction';
import { useFormats, useLocale, useTranslator } from '../ui/locale-provider';
import type { Locale } from '../../lib/locale';
import { FilterSelect } from '../ui/select';
import { Page, Status, LoadError, isApiStatus, useResource } from '../feature/shared';
import type { Maker } from '../../lib/types';
import { ProjectWatchlist } from "../feature/project-retention";
import { PostEditor } from '../feature/forms';
import s from './hub.module.css';

type Member = Maker & { id?: string; editor?: boolean; subscription?: {status: string; expiresAt: string} | null };
type FeedPost = { id: string; title: string; body: string; kind: string; createdAt: string; maker: Maker; votes: number; voted: boolean; saved: boolean; featured: boolean; hidden?: boolean; replyCount: number; group?: {name:string;slug:string} | null; project?: {name:string;slug:string} | null };
type FeedData = { items: FeedPost[]; date: string; closesAt: string | null; timezone: string };
type Group = { id:string;slug:string;name:string;description:string;kind:string;capacity:number;joined:boolean;owner:Maker;members?:Maker[];_count?:{members:number;posts:number} };
export type Article = { id:string;slug:string;title:string;summary:string;body?:string;kind:string;premium:boolean;featured:boolean;published?:boolean;audioUrl?:string;projectSlug:string;author?:Maker;locked?:boolean };
const enc = encodeURIComponent;
const fail = (e:unknown) => e instanceof Error ? e.message : 'Something went wrong. Try again.';
function DateText({value,time=false}:{value:string;time?:boolean}) { const f=useFormats();return <>{time?f.formatDateTime(value):f.formatDate(value)}</>; }
function FetchFeedback({error,loading,onRetry}:{error?:unknown;loading?:boolean;onRetry:()=>void}) {
 const t=useTranslator();return error?<LoadError onRetry={onRetry}>{fail(error)}</LoadError>:loading?<Status>{t('Loading…')}</Status>:null;
}


// The extended community navigation is temporarily hidden for the initial launch.
export function HubNav() {
 return null;
}

function Select({label,value,onChange,options,name}:{label:string;value:string;onChange:(v:string)=>void;options:readonly (readonly [string,string])[];name?:string}) { const t=useTranslator();return <FilterSelect label={t(label)} value={value} onChange={onChange} name={name} options={options.map(([k,v])=>[k,t(v)])}/>; }
function Form({children,onSubmit,label='Save'}:{children:ReactNode;onSubmit:(data:Record<string,string>)=>Promise<unknown>;label?:string}) {
 const t=useTranslator();const [pending,setPending]=useState(false),[error,setError]=useState(''),[ok,setOk]=useState(false);
 async function submit(e:FormEvent<HTMLFormElement>) {e.preventDefault();if(pending)return;setPending(true);setError('');setOk(false);try {await onSubmit(Object.fromEntries(new FormData(e.currentTarget)) as Record<string,string>);setOk(true);}catch(e){setError(fail(e));}finally{setPending(false);}}
 return <form className={s.form} onSubmit={submit} onChange={()=>setOk(false)}>{children}{error&&<Status error>{error}</Status>}{ok&&<Status>{t('Saved successfully.')}</Status>}<button className="button primary" disabled={pending}>{t(pending?'Please wait…':label)}</button></form>;
}
function Field({name,label,type='text',required=true,value,max=160}:{name:string;label:string;type?:string;required?:boolean;value?:string|number;max?:number}) {const t=useTranslator();return <label>{t(label)}{type==='textarea'?<textarea name={name} defaultValue={value} required={required} minLength={2} maxLength={max} dir="auto"/>:<input name={name} type={type} defaultValue={value} required={required} maxLength={max} min={type==='number'?0:undefined} dir="auto"/>}</label>;}
function Gate({children,returnTo}:{children:ReactNode;returnTo?:string}) {const t=useTranslator();const path=usePathname();const [v,setV]=useState(0);const u=useResource<Member|null>('/hub/me',v);return u.error?<LoadError onRetry={()=>setV(x=>x+1)}>{fail(u.error)}</LoadError>:u.data===undefined?<Status>{t('Loading…')}</Status>:u.data===null?<Link href={`/login?next=${enc(returnTo??path)}`} className="button">{t('Sign in to continue')}</Link>:<>{children}</>;}

function Action({label,run,pressed,disabled}:{label:string;run:()=>Promise<unknown>;pressed?:boolean;disabled?:boolean}) {const t=useTranslator();const [busy,setBusy]=useState(false),[error,setError]=useState('');return <><button type="button" className="button" aria-pressed={pressed} disabled={busy||disabled} onClick={async()=>{if(busy||disabled)return;setBusy(true);setError('');try{await run();}catch(e){setError(fail(e));}finally{setBusy(false);}}}>{t(label)}</button>{error&&<Status error>{error}</Status>}</>;}

export function PostActions({id}:{id:string}) {
 const t=useTranslator(); const [version,setVersion]=useState(0);const state=useResource<{votes:number;voted:boolean;saved:boolean}>(`/hub/posts/${enc(id)}/state`,version);const [report,setReport]=useState(false);
 const write=async(path:string,payload:unknown)=>{await api(`/hub/posts/${enc(id)}/${path}`,{method:'PUT',body:JSON.stringify(payload)});setVersion(v=>v+1);};
 return <div><div className={s.actions}>
 <Action label={`${t('Upvote')} · ${state.data?.votes??0}`} pressed={state.data?.voted} run={()=>write('vote',{active:!state.data?.voted})}/>
 <Action label={state.data?.saved?'Unsave':'Save post'} pressed={state.data?.saved} run={()=>write('bookmark',{active:!state.data?.saved})}/>
 <button className="button" type="button" onClick={()=>setReport(!report)}>{t('Report')}</button>
 </div>{report&&<Form label="Send report" onSubmit={async d=>{await api('/hub/reports',{method:'POST',body:JSON.stringify({postId:id,reason:d.reason})});setReport(false);}}><Field name="reason" label="Reason" max={1000}/></Form>}</div>;
}

export function ThreadReplies({id,onReply}:{id:string;onReply?:(parentId:string|null)=>void}) {
 const t=useTranslator();const [version,setVersion]=useState(0),[target,setTarget]=useState<string|null>(null);
 type Reply={id:string;parentId:string|null;body:string;maker:Maker;createdAt:string;votes:number;voted:boolean};
 const state=useResource<Reply[]>(`/hub/posts/${enc(id)}/thread`,version);const u=useResource<Member|null>('/hub/me');
 const parent=(state.data??[]).find(r=>r.id===target);
 function branch(parentId:string|null,depth=0):ReactNode {return <ul className={s.thread}>{(state.data??[]).filter(r=>r.parentId===parentId).map(r=><li key={r.id} id={`reply-${r.id}`}><div className={s.meta}><Link href={`/builders/${enc(r.maker.handle)}`}>{r.maker.name}</Link><time dateTime={r.createdAt}><DateText value={r.createdAt} time/></time></div><p className={s.body} dir={textDirection(r.body)}>{r.body}</p><div className={s.actions}><Action label={`${t('Upvote')} · ${r.votes}`} pressed={r.voted} run={async()=>{await api(`/hub/replies/${enc(r.id)}/vote`,{method:'PUT',body:JSON.stringify({active:!r.voted})});setVersion(v=>v+1);}}/><button className="button" onClick={()=>{setTarget(r.id);document.getElementById(`reply-form-${id}`)?.scrollIntoView({block:'center'});}}>{t('Reply')}</button></div>{depth<30&&branch(r.id,depth+1)}</li>)}</ul>;}
 return <section>{state.error?<LoadError onRetry={()=>setVersion(x=>x+1)}>{fail(state.error)}</LoadError>:!state.data?<Status>{t('Loading…')}</Status>:!state.data.length?<Status>{t('No replies yet.')}</Status>:branch(null)}<div id={`reply-form-${id}`}>{parent&&<p>{t('Replying to')} {parent.maker.name} <button type="button" className="button" onClick={()=>setTarget(null)}>{t('Cancel')}</button></p>}{u.data?<Form key={`${version}:${target}`} label="Post reply" onSubmit={async d=>{await api(`/hub/posts/${enc(id)}/thread`,{method:'POST',body:JSON.stringify({body:d.body,parentId:target})});setVersion(v=>v+1);setTarget(null);onReply?.(target);}}><Field name="body" label="Your reply" type="textarea" max={2000}/></Form>:<Link href="/login">{t('Sign in to reply')}</Link>}</div></section>;
}

export function HubFeed({mode='all',group,compact=false,kind,projectSlug,compose=true,refresh=0}:{mode?:string;group?:string;compact?:boolean;kind?:'discussion'|'help'|'update';projectSlug?:string;compose?:boolean;refresh?:number}) {
 const t=useTranslator();const [period,setPeriod]=useState('all'),[sort,setSort]=useState('top'),[date,setDate]=useState(''),[version,setVersion]=useState(0),[query,setQuery]=useState('');
 const locale=useLocale(),q=new URLSearchParams({mode,period,sort,locale,...(group?{group}:{}),...(kind?{kind}:{}),...(projectSlug?{project:projectSlug}:{}),...(date?{date}:{}),...(mode==='featured'?{featured:'true'}:{})});
 const feed=useResource<FeedData>(`/hub/feed?${q}`,version + refresh);const user=useResource<Member|null>('/hub/me');const [now,setNow]=useState(Date.now());
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
 useEffect(()=>{if(feed.data && window.location.hash.startsWith("#post-"))document.getElementById(window.location.hash.slice(1))?.scrollIntoView({block:"start"});},[feed.data]);
 const remaining=feed.data?.closesAt?Math.max(0,Date.parse(feed.data.closesAt)-now):0;
 const items=(feed.data?.items??[]).filter(p=>(p.title+' '+p.body).toLowerCase().includes(query.toLowerCase())).slice(0,compact?4:200);
 return <><div className={s.filters}>{!compact&&<label>{t('Search posts')}<input value={query} onChange={e=>setQuery(e.target.value)} type="search"/></label>}{mode==='board'?<><label>{t('Board date')}<input type="date" value={date||feed.data?.date||''} onChange={e=>setDate(e.target.value)}/></label><p>{t('Voting ends at midnight Tehran time')} · {remaining?`${Math.floor(remaining/3600000)}:${String(Math.floor(remaining/60000)%60).padStart(2,'0')}:${String(Math.floor(remaining/1000)%60).padStart(2,'0')}`:t('Voting closed')}</p></>:<><Select label="Sort posts" value={sort} onChange={setSort} options={[["top","Top posts"],["new","Newest"]]}/><Select label="Period" value={period} onChange={setPeriod} options={[["all","All time"],["today","Today"],["week","This week"],["month","This month"]]}/></>}</div>
 <div className={s.stack}>{feed.error?<><Status error>{fail(feed.error)}</Status><button className="button" onClick={()=>setVersion(v=>v+1)}>{t('Try again')}</button></>:!feed.data?<Status>{t('Loading…')}</Status>:!items.length?<div><Status>{t('No posts match these filters.')}</Status>{(query||period!=='all'||date)&&<button className="button" type="button" onClick={()=>{setQuery('');setPeriod('all');setDate('');}}>{t('Clear filters')}</button>}</div>:items.map((p,i)=><article key={p.id} id={`post-${p.id}`} className={s.card}><div className={s.meta}>{mode==='board'&&<strong>#{i+1}</strong>}<Link href={`/builders/${enc(p.maker.handle)}`}>{p.maker.name}</Link><time dateTime={p.createdAt}><DateText value={p.createdAt}/></time>{p.featured&&<span className={s.badge}>{t('Featured')}</span>}{p.group&&<Link href={`/groups/${enc(p.group.slug)}`}>{p.group.name}</Link>}</div><h2><Link href={`/community/posts/${enc(p.id)}`}>{p.title}</Link></h2><p dir={textDirection(p.body)}>{p.body.slice(0,280)}</p>{p.project&&<Link href={`/projects/${enc(p.project.slug)}`}>{p.project.name}</Link>}<PostActions id={p.id}/><Link href={`/community/posts/${enc(p.id)}#replies`}>{t('Replies')} · {p.replyCount}</Link></article>)}</div>
 {compose&&!compact&&mode==='all'&&!group&&user.data&&<section><h2>{t('Start a discussion')}</h2><PostEditor kind="discussion" onPublish={()=>setVersion(v=>v+1)}/></section>}
 {!compact&&mode==='board'&&<Link className="button primary" href="/community?tab=updates#compose">{t('Post update')}</Link>}</>;
}
function FollowingFeed() {
  const [version, setVersion] = useState(0);
  return <>
    <ProjectWatchlist onChange={() => setVersion((value) => value + 1)} />
    <HubFeed mode="following" refresh={version} />
  </>;
}

export function FeedPage({mode='all'}:{mode?:string}) {const t=useTranslator();const title=mode==='board'?'Build Board':mode==='saved'?'Saved posts':mode==='following'?'Following':'Community feed';return <Page wide title={t(title)} description={t('Share progress, learn from builders, and join the conversation.')}><HubNav/>{mode==='following'?<Gate><FollowingFeed/></Gate>:mode==='saved'?<Gate><HubFeed mode={mode}/></Gate>:<HubFeed mode={mode}/>}</Page>;}

export function GroupsPage({peer=false}:{peer?:boolean}) {
 const t=useTranslator();const [v,setV]=useState(0),[kind,setKind]=useState(peer?'peer':'topic');const groups=useResource<Group[]>(`/hub/groups${peer?'?kind=peer':''}`,v);
 return <Page wide title={t(peer?'Peer groups':'Groups')} description={t('Find a focused community and build together.')}><HubNav/><div className={s.grid}>{groups.error?<LoadError onRetry={()=>setV(x=>x+1)}>{fail(groups.error)}</LoadError>:!groups.data?<Status>{t('Loading…')}</Status>:groups.data.map(g=><article className={s.card} key={g.id}><span className={s.badge}>{t(g.kind==='peer'?'Peer group':'Topic group')}</span><h2><Link href={`/groups/${enc(g.slug)}`}>{g.name}</Link></h2><p dir="auto">{g.description}</p><p>{g._count?.members}/{g.capacity} {t('members')} · {g._count?.posts} {t('posts')}</p></article>)}</div>{groups.data?.length===0&&<Status>{t('No groups yet. Create the first one.')}</Status>}<h2>{t('Create a group')}</h2><Gate><Form label="Create group" onSubmit={async d=>{await api('/hub/groups',{method:'POST',body:JSON.stringify({...d,kind,capacity:Number(d.capacity)})});setV(x=>x+1);}}><Field name="name" label="Group name"/><Field name="slug" label="Group address (lowercase letters and hyphens)"/><Field name="description" label="Description" type="textarea" max={1000}/><Select label="Group type" value={kind} onChange={setKind} options={[["topic","Topic group"],["peer","Peer group"]]}/><Field name="capacity" label="Maximum members (2–200)" type="number" value={peer?8:50}/></Form></Gate></Page>;
}
export function GroupPage({slug}:{slug:string}) {
 const t=useTranslator();const [v,setV]=useState(0);const state=useResource<Group>(`/hub/groups/${enc(slug)}`,v);const g=state.data;
 return <Page wide title={g?.name??t('Group')} description={g?.description}><HubNav/>{state.error?isApiStatus(state.error,404)?<div><Status>{t('Group not found.')}</Status><Link className="button" href="/groups">{t('Groups')}</Link></div>:<LoadError onRetry={()=>setV(x=>x+1)}>{fail(state.error)}</LoadError>:!g?<Status>{t('Loading…')}</Status>:<><p>{t('Facilitator')}: {g.owner.name} · {g.members?.length}/{g.capacity} {t('members')}</p><Action label={g.joined?'Leave group':'Join group'} pressed={g.joined} run={async()=>{await api(`/hub/groups/${enc(slug)}/membership`,{method:'PUT',body:JSON.stringify({active:!g.joined})});setV(x=>x+1);}}/><div className={s.actions}>{g.members?.map(m=><Link key={m.handle} href={`/builders/${enc(m.handle)}`}>{m.name}</Link>)}</div>{g.joined&&<Form label="Publish to group" onSubmit={async d=>{await api(`/hub/groups/${enc(slug)}/posts`,{method:'POST',body:JSON.stringify(d)});setV(x=>x+1);}}><Field name="title" label="Title"/><Field name="body" label="Body" type="textarea" max={12000}/></Form>}<HubFeed key={v} group={slug}/></>}</Page>;
}

export function ArticlesPage({kind='story',writing=false,initial}:{initial?:Article[];kind?:string;writing?:boolean}) {
 const t=useTranslator();const [q,setQ]=useState('');const [v,setV]=useState(0);const state=useResource<Article[]>(`/hub/articles?kind=${kind}`,v,initial);const matches=state.data?.filter(a=>(a.title+' '+a.summary).toLowerCase().includes(q.toLowerCase()))??[];
 const actions = writing && kind === 'blog' && <div className={s.actions}>
   <Link className="button" href="/dashboard/blogs">{t('My blogs')}</Link>
   <Link className="button primary" href="/dashboard/blogs/new">{t('Write a blog')}</Link>
 </div>;
 return <Page wide action={actions} title={t(kind==='blog'?'Blog':kind==='idea'?'Ideas database':kind==='podcast'?'Podcast':kind==='guide'?'Starting up':'Founder stories')} description={t('Practical lessons from independent builders.')}><HubNav/><div className={s.filters}><label>{t('Search')}<input value={q} type="search" onChange={e=>setQ(e.target.value)}/></label></div><div className={s.grid}>{state.error?<LoadError onRetry={()=>setV(x=>x+1)}>{fail(state.error)}</LoadError>:!state.data?<Status>{t('Loading…')}</Status>:matches.map(a=><ArticleCard key={a.id} article={a}/>)}</div>{state.data&&matches.length===0&&<div><Status>{t(q?'No articles match this search.':'No articles yet.')}</Status>{q&&<button type="button" className="button" onClick={()=>setQ('')}>{t('Clear filters')}</button>}</div>}</Page>;
}
function ArticleCard({article:a}:{article:Article}) {const t=useTranslator();return <article className={s.card}><div className={s.meta}>{a.premium&&<span className={s.badge}>{t("Plus")}</span>}{a.featured&&<span className={s.badge}>{t('Featured')}</span>}<bdi>{a.author?.name}</bdi></div><h2 dir="auto"><Link href={`/${a.kind==='blog'?'blog':'stories'}/${enc(a.slug)}`}>{a.title}</Link></h2><p dir="auto">{a.summary}</p></article>;}
export function ArticlePage({slug}:{slug:string}) {
  const t = useTranslator();
  const [v, setV] = useState(0);
  const {data: article, error} = useResource<Article>(`/hub/articles/${enc(slug)}`, v);
  const blog = article?.kind === 'blog';
  return (
    <Page title={article?.title ?? t('Article')} description={article?.summary ? <span dir="auto" style={{display:"block"}}>{article.summary}</span> : undefined}>
      <HubNav/>
      {error ? isApiStatus(error, 404) ? (
        <><Status>{t('Article not found.')}</Status><Link className="button" href="/blog">{t('Blog')}</Link></>
      ) : <LoadError onRetry={() => setV(x => x + 1)}>{fail(error)}</LoadError>
        : !article ? <Status>{t('Loading…')}</Status>
        : article.locked ? (
          <div className={s.note}>
            <p>{t('This article is available to Plus members.')}</p>
            <Link className="button primary" href="/plus">{t('View membership')}</Link>
          </div>
        ) : (
          <>
            <p dir="auto">{article.author?.name}</p>
            {article.audioUrl && <audio controls preload="metadata" src={article.audioUrl} aria-label={article.title}/>}
            {blog ? <ArticleBody body={article.body ?? ''}/> : <PlainArticle body={article.body ?? ''}/>}
            {article.projectSlug && <Link className="button" href={`/projects/${enc(article.projectSlug)}`}>{t('Related product')}</Link>}
          </>
        )}
    </Page>
  );
}

function NotificationLanguage({accountId,refresh,onSaved}:{accountId:string;refresh:number;onSaved:()=>void}) {
 const t=useTranslator(),locale=useLocale();
 const settings=useResource<{locale:Locale|null}>('/hub/notification-settings?accountId='+enc(accountId),refresh);
 const [selection,setSelection]=useState<Locale|null>(null);
 if(settings.error)return <LoadError onRetry={onSaved}>{fail(settings.error)}</LoadError>;
 if(!settings.data)return <Status>{t('Loading…')}</Status>;
 const choice=selection??settings.data.locale??locale;
 return <section className={s.card}>
  <h2>{t('Notification language')}</h2>
  <p>{t('Choose the language for notifications on all your devices and in MCP. Your display language can be different.')}</p>
  <div className={s.actions}>
   <FilterSelect label={t('Notification language')} value={choice} onChange={value=>setSelection(value as Locale)} options={[["en","English"],["fa","فارسی"],["ru","Русский"]]}/>
   <Action label="Save" run={async()=>{await api('/hub/notification-settings',{method:'PATCH',body:JSON.stringify({locale:choice,accountId})});setSelection(null);onSaved();}}/>
  </div>
 </section>;
}
type InboxNotice = {id:string;text:string;href:string|null;read:boolean;createdAt:string;locale:Locale|null;title:string|null};
type InboxPage = {items:InboxNotice[];nextCursor:string|null;unreadCount:number};
function NotificationInbox({accountId}:{accountId:string}) {
 const t=useTranslator(),locale=useLocale(),formats=useFormats();
 const [v,setV]=useState(0),[older,setOlder]=useState<InboxPage|null>(null);
 const generation=useRef(0);
 const [readIds,setReadIds]=useState<Set<string>>(()=>new Set());
 const [count,setCount]=useState<number|null>(null);
 const [busy,setBusy]=useState(false),pending=useRef(false);
 const endpoint='/hub/notifications/page?locale='+locale+'&accountId='+enc(accountId);
 const state=useResource<InboxPage>(endpoint,v);
 const prior=older;
 const rows=[...(state.data?.items??[]),...(prior?.items??[])];
 const items=[...new Map(rows.map(n=>[n.id,{...n,read:n.read||readIds.has(n.id)}] as const)).values()];
 const cursor=prior?prior.nextCursor:state.data?.nextCursor;
 const focused=useRef<string|null>(null);
 useEffect(()=>{
  function focusNotice(){
   const target=window.location.hash.slice(1);
   if(!/^notification-[A-Za-z0-9_-]{1,120}$/.test(target)||focused.current===target)return;
   const notice=document.getElementById(target);
   if(notice){focused.current=target;notice.scrollIntoView({block:'center'});}
  }
  focusNotice();
  window.addEventListener('hashchange',focusNotice);
  return ()=>window.removeEventListener('hashchange',focusNotice);
 },[state.data,older]);

 const unread=count??state.data?.unreadCount??0;
 useEffect(()=>{
  const controller=new AbortController();
  let request=0;
  function incoming(){
   if(document.hidden||pending.current)return;
   if(!prior){refresh();return;}
   // Preserve the loaded older page but update its authoritative unread
   // count when new activity arrives. Account/generation guards still apply.
   const requested=generation.current, latest=++request;
   void api<{unreadCount:number}>('/hub/notifications/unread-count?accountId='+enc(accountId),{signal:controller.signal})
    .then(result=>{if(!controller.signal.aborted&&latest===request&&requested===generation.current&&!pending.current)setCount(result.unreadCount);})
    .catch(()=>undefined);
  }
  window.addEventListener('vhouse:notification-incoming',incoming);
  return ()=>{controller.abort();window.removeEventListener('vhouse:notification-incoming',incoming);};
 },[prior,accountId]);

 function refresh(){generation.current++;setOlder(null);setReadIds(new Set());setCount(null);setV(x=>x+1);}
 async function loadOlder(){
  if(!cursor)return;
  const requested=generation.current;
  const page=await api<InboxPage>(endpoint+'&before='+enc(cursor));
  if(requested!==generation.current)return;
  setOlder(previous=>({...page,items:[...(previous?.items??[]),...page.items]}));setCount(page.unreadCount);
 }
 async function markRead(id:string){
  if(pending.current)return;
  pending.current=true;setBusy(true);
  try {
   const result=await api<{unreadCount:number}>('/hub/notifications/'+enc(id),{method:'PATCH',body:JSON.stringify({accountId})});
   if(id==='all')refresh();
   else {generation.current++;setReadIds(previous=>new Set([...previous,id]));setCount(result.unreadCount);}
   window.dispatchEvent(new Event('vhouse:notifications-changed'));
  } finally {pending.current=false;setBusy(false);}
 }
 return <>
  <div className={s.stack}>
   <NotificationLanguage accountId={accountId} refresh={v} onSaved={refresh}/>
   <DeviceNotifications accountId={accountId} refresh={v}/>
  </div>
  {state.data&&<div className={s.actions}><strong>{t('Unread notifications: {count}',{count:formats.formatNumber(unread)})}</strong>
   {unread>0&&<Action label="Mark all as read" disabled={busy} run={()=>markRead('all')}/>}
   <Action label="Refresh notifications" disabled={busy} run={async()=>refresh()}/>
  </div>}
  <div className={s.stack}>{state.error?<LoadError onRetry={refresh}>{fail(state.error)}</LoadError>:!state.data?<Status>{t('Loading…')}</Status>:items.map(n=><article id={'notification-'+n.id} className={s.card+(n.read?'':' '+s.unread)} key={n.id}>
   <div lang={n.locale??undefined} dir={n.locale==='fa'?'rtl':n.locale?'ltr':'auto'}>{n.title&&<strong>{n.title}</strong>}<p>{n.href?<Link href={n.href}>{n.text}</Link>:n.text}</p></div>
   <div className={s.actions}><DateText value={n.createdAt} time/>{!n.read&&<Action label="Mark as read" disabled={busy} run={()=>markRead(n.id)}/>}</div>
  </article>)}</div>{state.data&&items.length===0&&<Status>{t('No notifications yet.')}</Status>}
  {cursor&&<Action label="Load older notifications" disabled={busy} run={loadOlder}/>}
 </>;
}
export function NotificationsPage() {
 const t=useTranslator(),[session,setSession]=useState(0);
 const me=useResource<(Member&{id:string})|null>('/hub/me',session);
 const revalidate=()=>setSession(x=>x+1);
 useEffect(()=>{
  const refresh=()=>setSession(x=>x+1);
  const visible=()=>{if(document.visibilityState==='visible')refresh();};
  // Hide old rows while revalidating a session after another tab changes it.
  window.addEventListener('vhouse:session',refresh);
  window.addEventListener('focus',refresh);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',visible);
  return ()=>{window.removeEventListener('vhouse:session',refresh);window.removeEventListener('focus',refresh);window.removeEventListener('pageshow',refresh);document.removeEventListener('visibilitychange',visible);};
 },[]);
 return <Page title={t('Notifications')}><HubNav/>{me.error?<LoadError onRetry={revalidate}>{fail(me.error)}</LoadError>:me.data===undefined?<Status>{t('Loading…')}</Status>:me.data===null?<Link className="button" href="/login?next=%2Fnotifications">{t('Sign in to continue')}</Link>:<NotificationInbox key={me.data.id} accountId={me.data.id}/>}</Page>;
}
export function MessagesPage({to=''}:{to?:string}) {const t=useTranslator();const [v,setV]=useState(0);type M={id:string;body:string;sender:Maker;recipient:Maker;createdAt:string;read:boolean};const state=useResource<M[]>('/hub/messages',v);const me=useResource<Member|null>('/hub/me');return <Page title={t('Messages')}><HubNav/><Gate returnTo={`/messages${to?`?to=${enc(to)}`:""}`}><Form key={to} label="Send message" onSubmit={async d=>{await api('/hub/messages',{method:'POST',body:JSON.stringify(d)});setV(x=>x+1);}}><Field name="handle" label="Recipient username" value={to}/><Field name="body" label="Message" type="textarea" max={4000}/></Form><div className={s.stack}>{state.error?<LoadError onRetry={()=>setV(x=>x+1)}>{fail(state.error)}</LoadError>:!state.data?<Status>{t('Loading…')}</Status>:state.data.map(m=><article className={s.card} key={m.id}><div className={s.meta}><Link href={`/builders/${m.sender.handle}`}>{m.sender.name}</Link> → <Link href={`/builders/${m.recipient.handle}`}>{m.recipient.name}</Link><time dateTime={m.createdAt}><DateText value={m.createdAt} time/></time></div><p className={s.body} dir={textDirection(m.body)}>{m.body}</p>{m.recipient.handle===me.data?.handle&&!m.read&&<Action label="Mark as read" run={async()=>{await api(`/hub/messages/${m.id}`,{method:'PATCH'});setV(x=>x+1);}}/>}<Link href={`/messages?to=${enc(m.sender.handle===me.data?.handle?m.recipient.handle:m.sender.handle)}`}>{t('Reply')}</Link></article>)}</div>{state.data?.length===0&&<Status>{t('No messages yet.')}</Status>}</Gate></Page>;}

export function NewsletterPage({token}:{token?:string}) {const t=useTranslator();const [v,setV]=useState(0);const issues=useResource<{id:string;subject:string;body:string}[]>('/hub/newsletter/issues',v);return <Page title={t('Newsletter')} description={t('Get the community’s best discussions and stories.')}><HubNav/>{token?<Form label="Unsubscribe" onSubmit={()=>api('/hub/newsletter/unsubscribe',{method:'POST',body:JSON.stringify({token})})}><p>{t('Confirm that you want to stop receiving the newsletter.')}</p></Form>:<Form label="Subscribe" onSubmit={d=>api('/hub/newsletter/subscribe',{method:'POST',body:JSON.stringify(d)})}><Field name="email" label="Email" type="email" max={254}/></Form>}<h2>{t('Past issues')}</h2><FetchFeedback error={issues.error} loading={!issues.data&&!issues.error} onRetry={()=>setV(x=>x+1)}/>{issues.data?.length===0&&<Status>{t('No newsletter issues yet.')}</Status>}{issues.data?.map(i=><article className={s.card} key={i.id}><h3>{i.subject}</h3><p className={s.body}>{i.body}</p></article>)}<p className={s.note}>{t('Local preview: emails are stored in the editor outbox. External email delivery is not configured.')}</p></Page>;}
export function AdvertisingPage() {const t=useTranslator();return <Page title={t('Advertise on vhouse')} description={t('Reach independent builders. Tell us about your product and campaign.')}><HubNav/><Form label="Send advertising request" onSubmit={d=>api('/hub/advertising',{method:'POST',body:JSON.stringify(d)})}><Field name="name" label="Name"/><Field name="email" label="Email" type="email" max={254}/><Field name="website" label="Website" type="url" max={2048}/><Field name="message" label="Campaign details" type="textarea" max={4000}/></Form></Page>;}
export function PlusPage() {const t=useTranslator();const [v,setV]=useState(0);const me=useResource<Member|null>('/hub/me',v);const sub=me.data?.subscription;return <Page title={t('vhouse Plus')} description={t('In-depth founder stories and idea research.')}><HubNav/><div className={s.note}>{t('Local trial checkout: 30 days of access, no payment or bank information required. Production billing is not connected.')}</div><Gate>{sub?<><p>{t('Subscription status')}: {t(sub.status)} · <DateText value={sub.expiresAt}/></p>{sub.status==='trial'&&<Action label="Cancel membership" run={async()=>{await api('/hub/subscription/cancel',{method:'POST'});setV(x=>x+1);}}/>}</>:<Action label="Start local 30-day trial" run={async()=>{await api('/hub/subscription/trial',{method:'POST'});setV(x=>x+1);}}/>}</Gate></Page>;}

export function HomeCommunity() {const t=useTranslator();const articles=useResource<Article[]>('/hub/articles');return <section className="shell" style={{paddingBlock:32}}><h2>{t('From the community')}</h2><HubNav/><div className={s.grid}>{articles.data?.filter(a=>a.featured).slice(0,3).map(a=><ArticleCard article={a} key={a.id}/>)}</div><HubFeed compact/><Link className="button" href="/community">{t('Explore all discussions')}</Link></section>;}

export function EditorPage() {
 const t=useTranslator();const [v,setV]=useState(0);const me=useResource<Member|null>('/hub/me',v);const articles=useResource<Article[]>(me.data?.editor?'/hub/admin/articles':null,v);const feed=useResource<FeedData>(me.data?.editor?'/hub/admin/posts':null,v);
 type Issue={id:string;subject:string;body:string;sentAt:string|null};type Delivery={id:string;email:string;body:string};type News={subscribers:number;issues:Issue[];outbox:Delivery[]};
 const schedule=useResource<{enabled:boolean;nextRunAt:string;lastRunAt:string|null}|null>(me.data?.editor?'/hub/admin/newsletter/schedule':null,v);
 const news=useResource<News>(me.data?.editor?'/hub/admin/newsletter':null,v);
 type Ad={id:string;name:string;email:string;website:string;message:string;status:string}; const ads=useResource<Ad[]>(me.data?.editor?'/hub/admin/advertising':null,v);
 type Report={id:string;postId:string;reason:string;resolved:boolean};const reports=useResource<Report[]>(me.data?.editor?'/hub/admin/reports':null,v);
 const [edit,setEdit]=useState<Article|null>(null),[kind,setKind]=useState('story');const refresh=()=>setV(x=>x+1);
 function download(name:string,content:string){const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();URL.revokeObjectURL(url);}
 return <Page wide title={t('Community editor')}><HubNav/>{me.data?.editor?<>
 <h2>{t('Publish a blog post, story, idea report, guide or podcast')}</h2>
 <Form key={edit?.id??'new'} label="Save article" onSubmit={async d=>{await api('/hub/admin/articles',{method:'POST',body:JSON.stringify({...d,kind,published:d.published==='on',premium:d.premium==='on',featured:d.featured==='on'})});refresh();}}>
 <Field name="title" label="Title" value={edit?.title}/><Field name="slug" label="Article address (lowercase letters and hyphens)" value={edit?.slug}/><Select label="Content type" value={kind} onChange={setKind} options={[["blog","Blog post"],["story","Story"],["idea","Idea report"],["guide","Guide"],["podcast","Podcast"]]}/><Field name="summary" label="Summary" type="textarea" max={600} value={edit?.summary}/><Field name="body" label="Body / transcript" type="textarea" max={12000} value={edit?.body}/><Field name="audioUrl" label="Audio URL (HTTP or HTTPS)" type="url" required={false} value={edit?.audioUrl} max={2048}/><Field name="projectSlug" label="Related product address" required={false} value={edit?.projectSlug}/>
 <label><input name="published" type="checkbox" defaultChecked={edit?.published}/>{t('Published')}</label><label><input name="featured" type="checkbox" defaultChecked={edit?.featured}/>{t('Featured')}</label><label><input name="premium" type="checkbox" defaultChecked={edit?.premium}/>{t('Plus members only')}</label></Form>
 <div className={s.actions}><button className="button" onClick={()=>{setEdit(null);setKind('story');}}>{t('New article')}</button>{articles.data?.map(a=><button className="button" key={a.id} onClick={()=>{setEdit(a);setKind(a.kind);window.scrollTo({top:0,behavior:'smooth'});}}>{a.title} · {a.published?t('Published'):t('Draft')}</button>)}</div>
 <FetchFeedback error={articles.error} loading={!articles.data&&!articles.error} onRetry={refresh}/><h2>{t('Featured discussions and moderation')}</h2><FetchFeedback error={feed.error} loading={!feed.data&&!feed.error} onRetry={refresh}/><div className={s.stack}>{feed.data?.items.map(p=><article className={s.card} key={p.id}><Link href={`/community/posts/${p.id}`}>{p.title}</Link><div className={s.actions}><Action label={p.featured?'Remove feature':'Feature post'} run={async()=>{await api(`/hub/admin/posts/${p.id}`,{method:'PATCH',body:JSON.stringify({featured:!p.featured})});refresh();}}/><Action label={p.hidden?"Restore post":"Hide post"} run={async()=>{await api(`/hub/admin/posts/${p.id}`,{method:'PATCH',body:JSON.stringify({hidden:!p.hidden})});refresh();}}/></div></article>)}</div>
 <h2>{t('Abuse reports')}</h2><FetchFeedback error={reports.error} loading={!reports.data&&!reports.error} onRetry={refresh}/>{reports.data?.map(r=><article className={s.card} key={r.id}><p>{r.reason}</p><Link href={`/community/posts/${r.postId}`}>{t('View post')}</Link>{!r.resolved&&<Action label="Resolve report" run={async()=>{await api(`/hub/admin/reports/${r.id}`,{method:'PATCH'});refresh();}}/>}</article>)}
 <h2>{t('Weekly newsletter schedule')}</h2><Form key={`schedule:${v}`} label="Save schedule" onSubmit={async d=>{await api('/hub/admin/newsletter/schedule',{method:'PUT',body:JSON.stringify({enabled:d.enabled==='on',nextRunAt:new Date(d.nextRunAt).toISOString()})});refresh();}}><label><input type="checkbox" name="enabled" defaultChecked={schedule.data?.enabled}/>{t('Enable weekly digest')}</label><Field name="nextRunAt" label="Next run" type="datetime-local" value={schedule.data?new Date(Date.parse(schedule.data.nextRunAt)-new Date(schedule.data.nextRunAt).getTimezoneOffset()*60000).toISOString().slice(0,16):''}/></Form>
 <h2>{t('Newsletter drafts and outbox')}</h2><FetchFeedback error={news.error} loading={!news.data&&!news.error} onRetry={refresh}/><p>{news.data?.subscribers} {t('subscribers')}</p><Action label="Generate weekly digest" run={async()=>{await api('/hub/admin/newsletter',{method:'POST'});refresh();}}/>{news.data?.issues.map(i=><article className={s.card} key={i.id}>{!i.sentAt?<><Form key={`${i.id}:${v}`} label="Save draft" onSubmit={async d=>{await api(`/hub/admin/newsletter/${i.id}`,{method:'PATCH',body:JSON.stringify(d)});refresh();}}><Field name="subject" label="Subject" value={i.subject}/><Field name="body" label="Body" type="textarea" value={i.body} max={12000}/></Form><Action label="Send to local outbox" run={async()=>{await api(`/hub/admin/newsletter/${i.id}/send`,{method:'POST'});refresh();}}/></>:<><h3>{i.subject}</h3><p className={s.body}>{i.body}</p></>}</article>)}<p className={s.note}>{t('Local preview: emails are stored in the editor outbox. External email delivery is not configured.')}</p>{news.data?.outbox.map(d=><article className={s.card} key={d.id}><strong>{d.email}</strong><p className={s.body}>{d.body}</p><button className="button" onClick={()=>download(`vhouse-email-${d.id}.txt`,d.body)}>{t('Download email')}</button></article>)}
 <h2>{t('Advertising requests')}</h2><FetchFeedback error={ads.error} loading={!ads.data&&!ads.error} onRetry={refresh}/>{ads.data?.map(a=><article className={s.card} key={a.id}><h3>{a.name}</h3><p>{a.email} · {a.website}</p><p>{a.message}</p><p>{a.status}</p><div className={s.actions}>{['contacted','accepted','declined'].map(status=><Action key={status} label={status} run={async()=>{await api(`/hub/admin/advertising/${a.id}`,{method:'PATCH',body:JSON.stringify({status})});refresh();}}/>)}</div></article>)}
 </>:me.error?<LoadError onRetry={refresh}>{fail(me.error)}</LoadError>:me.data===undefined?<Status>{t('Loading…')}</Status>:<><Status>{t('Sign in with a community editor account to continue.')}</Status>{me.data===null&&<Link className="button primary" href="/login?next=%2Feditor">{t('Sign in')}</Link>}</>}</Page>;
}
