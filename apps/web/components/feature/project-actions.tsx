"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Bookmark, Check, Copy, Eye, MessageCircle, Share2, UserPlus, X } from "lucide-react";
import { FaTelegram, FaXTwitter } from "react-icons/fa6";
import { api, ApiError } from "../../lib/api";
import { readSlugs, savedKey, shareUrl } from "../../lib/discovery";
import { track } from "../../lib/product-events";
import type { Maker, Post, Project } from "../../lib/types";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import Link from "../ui/locale-link";
import { DeleteProjectComment } from "./delete-project-comment";
import { PostEditor } from "./forms";
import { ProjectGallery } from "./project-gallery";
import { useResource } from "./shared";
import styles from "./project-actions.module.css";

type Panel = "Share" | "Comments" | "Quick preview";
type Surface = "card" | "explore" | "detail";

const listeners = new Set<() => void>();
let snapshot: string[] = [];
const empty: string[] = [];

function syncSaved() {
  snapshot = readSlugs(savedKey);
  listeners.forEach(notify => notify());
}

function subscribe(notify: () => void) {
  if (!listeners.size) {
    snapshot = readSlugs(savedKey);
    window.addEventListener("storage", syncSaved);
  }
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) window.removeEventListener("storage", syncSaved);
  };
}

function useSaved() {
  return useSyncExternalStore(subscribe, () => snapshot, () => empty);
}

function writeSaved(items: string[]) {
  localStorage.setItem(savedKey, JSON.stringify(items));
  syncSaved();
}

function ShareLinks({ project, surface }: { project: Project; surface: Surface }) {
  const locale = useLocale();
  const t = useTranslator();
  const [message, setMessage] = useState("");
  const url = (source: string) => shareUrl(location.origin, project.slug, locale, source, surface);
  const text = project.name + " — " + project.tagline + "\n" + t("Built by {name}", { name: project.maker.name });
  const shared = (method: string) => track("project_share", { project_id: project.slug, method, surface });
  return <>
    <p dir="auto">{text}</p>
    <div className={styles.links}>
      <a className="button" rel="noopener noreferrer" target="_blank" onClick={() => shared("x")}
        href={"https://twitter.com/intent/tweet?" + new URLSearchParams({ text, url: url("x") })}><FaXTwitter /> X</a>
      <a className="button" rel="noopener noreferrer" target="_blank" onClick={() => shared("telegram")}
        href={"https://t.me/share/url?" + new URLSearchParams({ text, url: url("telegram") })}><FaTelegram /> Telegram</a>
      <button className="button" onClick={async () => {
        try { await navigator.clipboard.writeText(url("copy")); shared("copy"); setMessage(t("Link copied")); }
        catch { setMessage(url("copy")); }
      }}><Copy size={17} />{t("Copy link")}</button>
      {typeof navigator.share === "function" && <button className="button" onClick={async () => {
        try { await navigator.share({ title: project.name, text, url: url("native") }); shared("native"); }
        catch (error) { if ((error as Error).name !== "AbortError") setMessage(url("native")); }
      }}>{t("More")}</button>}
    </div>
    <p role="status" dir="auto">{message}</p>
  </>;
}

function Comments({ slug }: { slug: string }) {
  const t = useTranslator();
  const session = useResource<Maker | null>("/auth/me");
  const posts = useResource<Post[]>(`/posts?projectSlug=${encodeURIComponent(slug)}&locale=${useLocale()}`);
  const [added, setAdded] = useState<Post[]>([]);
  const [deleted, setDeleted] = useState<string[]>([]);
  const comments = [...added, ...(posts.data ?? []).filter(p => p.kind === "discussion" && p.topic !== "help" && !added.some(a => a.id === p.id))]
    .filter(p => !deleted.includes(p.id));
  return <>
    {session.data && <PostEditor kind="discussion" projectSlug={slug} fixedProject onPublish={p => setAdded(old => [p, ...old])} />}
    {session.data === null && <Link className="button primary" href={`/login?next=${encodeURIComponent("/projects/" + slug + "#comments")}`}>{t("Sign in to comment")}</Link>}
    {posts.error || session.error ? <p role="alert">{t("Could not load comments.")}</p> : !posts.data ? <p>{t("Loading comments…")}</p> :
      !comments.length && <p>{t("No comments yet.")}</p>}
    {comments.map(p => <article key={p.id} className={styles.comment}>
      <small>{p.maker.name}</small><h3 dir="auto">{p.title}</h3><p dir="auto">{p.body}</p>
      <DeleteProjectComment post={p} session={session.data} onDeleted={id => setDeleted(current => [...current, id])} />
    </article>)}
  </>;
}

export function ProjectActions({ project, surface }: { project: Project; surface: Surface }) {
  const t = useTranslator();
  const { formatDate, formatNumber } = useFormats();
  const { slug, maker } = project;
  const saved = useSaved().includes(slug);
  const [panel, setPanel] = useState<Panel>();
  const dialog = useRef<HTMLDialogElement>(null);
  const [notice, setNotice] = useState("");
  const [pending, setPending] = useState(false);
  const [followed, setFollowed] = useState(false);
  const [login, setLogin] = useState(false);
  const detail = "/projects/" + encodeURIComponent(slug);
  useEffect(() => {
    if (!panel) return;
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, [panel]);

  function save() {
    const items = readSlugs(savedKey);
    const next = !items.includes(slug);
    try {
      writeSaved(next ? [slug, ...items] : items.filter(s => s !== slug));
      if (next) track("project_save", { project_id: slug, surface });
      setNotice("");
    } catch { setNotice(t("Storage unavailable")); }
  }

  async function follow() {
    setPending(true);
    setNotice("");
    try {
      const endpoint = "/hub/makers/" + encodeURIComponent(maker.handle);
      const state = await api<{ self: boolean; followed: boolean }>(endpoint + "/social");
      if (state.self) { setNotice(t("This is your project")); return; }
      if (!state.followed) {
        await api(endpoint + "/follow", { method: "PUT", body: JSON.stringify({ active: true }) });
        track("builder_follow", { project_id: slug, surface });
      }
      setFollowed(true);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) setLogin(true);
      else setNotice(t("Could not update your follow status."));
    } finally { setPending(false); }
  }

  const action = (name: Panel, icon: React.ReactNode) => <button type="button" aria-label={t(name)} title={t(name)} onClick={() => {
    if (name === "Quick preview") track("project_preview", { project_id: slug, surface });
    setPanel(name);
  }}>{icon}{surface === "detail" && t(name)}</button>;
  return <div className={styles.wrap} data-surface={surface}>
    {surface === "card" && <div className={styles.stats}>
      {project.viewCount != null && <span title={t("Views")}><Eye size={14} />{formatNumber(project.viewCount)}</span>}
      {project.commentCount != null && <span title={t("Comments")}><MessageCircle size={14} />{formatNumber(project.commentCount)}</span>}
      <time dateTime={project.updatedAt || project.createdAt}>{t("Updated")} {formatDate(project.updatedAt || project.createdAt)}</time>
    </div>}
    <div className={styles.bar}>
      {surface === "card" && action("Quick preview", <Eye size={18} />)}
      {surface === "explore" && action("Comments", <MessageCircle size={19} />)}
      <button type="button" aria-label={t("Save project")} title={t("Save project")} aria-pressed={saved} onClick={save}><Bookmark size={18} fill={saved ? "currentColor" : "none"} /></button>
      {action("Share", <Share2 size={17} />)}
      {login ? <Link href={"/login?next=" + encodeURIComponent(detail)}>{t("Sign in")}</Link> :
        <button type="button" disabled={pending || followed} title={t("Follow {name}", { name: maker.name })} aria-label={followed ? t("Following") : t("Follow {name}", { name: maker.name })} onClick={follow}>
          {followed ? <Check size={18} /> : <UserPlus size={18} />}
          {(followed || surface !== "explore" || saved || project.voted) && <span className={styles.followLabel}>{t(followed ? "Following" : surface === "detail" ? "Follow maker" : "Follow")}</span>}
        </button>}
    </div>
    {notice && <small role="status">{notice}</small>}
    {panel && createPortal(<dialog className={styles.sheet} ref={dialog} aria-label={t(panel)}
      onCancel={() => setPanel(undefined)} onClick={e => { if (e.target === e.currentTarget) setPanel(undefined); }}>
      <div>
        <header><h2>{t(panel)} · <bdi>{project.name}</bdi></h2>
          <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => setPanel(undefined)}><X size={20} /></button>
        </header>
        {panel === "Share" ? <ShareLinks project={project} surface={surface} /> : panel === "Comments" ? <Comments slug={slug} /> :
          <><ProjectGallery project={project} /><p dir="auto">{project.description || project.tagline}</p>
            <Link href={detail} className="button primary">{t("View project")}</Link></>}
      </div>
    </dialog>, document.body)}
  </div>;
}

export function SavedProjects() {
  const t = useTranslator();
  const locale = useLocale();
  const saved = useSaved();
  const [failed, setFailed] = useState(false);
  const { data, error } = useResource<Project[]>(saved.length ? `/projects?locale=${locale}` : null);
  if (!saved.length) return null;
  return <section className={`shell ${styles.saved}`}><h2>{t("Saved on this device")}</h2>
    {failed && <p role="alert">{t("Storage unavailable")}</p>}
    {error ? <p>{t("Could not load projects.")}</p> : !data ? <p>{t("Loading projects…")}</p> : saved.map(slug => {
      const project = data?.find(item => item.slug === slug);
      return <div key={slug}>{project ? <Link href={"/projects/" + encodeURIComponent(slug)}>{project.name}</Link> : t("Project not found.")}
        <button className="button" onClick={() => {
          try { writeSaved(readSlugs(savedKey).filter(s => s !== slug)); setFailed(false); }
          catch { setFailed(true); }
        }}>{t("Remove")}</button></div>;
    })}
  </section>;
}
