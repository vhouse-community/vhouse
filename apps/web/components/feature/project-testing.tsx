"use client";

import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { CaretDownIcon, CodeIcon, FlaskIcon, ShareNetworkIcon } from "@phosphor-icons/react";
import { ProjectBadge } from "./project-badge";
import { api, ApiError } from "../../lib/api";
import { shareUrl } from "../../lib/discovery";
import { localePath } from "../../lib/locale-path";
import { track } from "../../lib/product-events";
import type { Maker, Post, Project } from "../../lib/types";
import Link from "../ui/locale-link";
import { useFormats, useLocale, useTranslator } from "../ui/locale-provider";
import { LoadError, Status, useResource } from "./shared";
import styles from "./project-testing.module.css";

const endpoint = (id: string) => `/posts/${encodeURIComponent(id)}`;
const threadPath = (id: string) => `/community/posts/${encodeURIComponent(id)}`;
const json = (method: string, data: unknown) => ({ method, body: JSON.stringify(data) });

export function LaunchKit({ project, request, surface, showImage = true }: {
  project: Pick<Project, "name" | "slug">; request?: Post; surface: string; showImage?: boolean;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const [channel, setChannel] = useState("x");
  const [invite, setInvite] = useState(Boolean(request));
  const [custom, setCustom] = useState<string>();
  const [status, setStatus] = useState("");
  const [copyFallback, setCopyFallback] = useState("");
  const message = custom ?? (invite && request
    ? t("Help test {project} on vhouse: {task}", { project: project.name, task: request.title })
    : t("I launched {project} on vhouse.", { project: project.name }));
  const image = localePath(`/projects/${encodeURIComponent(project.slug)}/opengraph-image`, locale);

  return <div className={styles.form}>
    <div className={styles.actions}>
      <label>{t("Channel")}<select value={channel} onChange={(event) => { setChannel(event.target.value); setStatus(""); setCopyFallback(""); }}>
        <option value="x">X</option><option value="telegram">Telegram</option><option value="linkedin">LinkedIn</option>
      </select></label>
      {request && <label>{t("Share link")}<select value={invite ? "test" : "project"} onChange={(event) => {
        setInvite(event.target.value === "test"); setCustom(undefined); setStatus(""); setCopyFallback("");
      }}>
        <option value="test">{t("Invite testers")}</option><option value="project">{t("Share a project")}</option>
      </select></label>}
    </div>
    <label>{t("Share message")}<textarea dir="auto" rows={3} value={message} onChange={(event) => setCustom(event.target.value)} /></label>
    <div className={styles.actions}>
      <button className="button" type="button" onClick={async () => {
        const url = shareUrl(location.origin, project.slug, locale, channel, surface, invite ? request?.id : undefined);
        const text = `${message}\n${url}`;
        setCopyFallback("");
        try {
          await navigator.clipboard.writeText(text);
          track("launch_kit_copy", { project_id: project.slug, method: channel, surface: invite ? "test_request" : surface });
          setStatus(t("Link copied"));
        } catch { setStatus(""); setCopyFallback(text); }
      }}>{t("Copy message and link")}</button>
      {showImage && <a className="button" href={image} download={`${project.slug}.png`}>{t("Download project image")}</a>}
    </div>
    {status && <p role="status" dir="auto">{status}</p>}
    {copyFallback && <label>{t("Copy message and link")}<textarea readOnly value={copyFallback} dir="auto" rows={4} onFocus={(event) => event.target.select()} /></label>}
  </div>;
}

function TestEditor({ project, post, onSaved, onCancel }: { onCancel: () => void; project: Pick<Project, "slug" | "website">; post?: Post; onSaved: (post: Post) => void }) {
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const test = post?.testRequest;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const payload = {
        projectSlug: project.slug, title: values.get("title"), body: values.get("body"),
        audience: values.get("audience"), demoUrl: values.get("demoUrl"),
        minutes: Number(values.get("minutes")), target: Number(values.get("target")),
      };
      const saved = await api<Post>(post ? `${endpoint(post.id)}/test-request` : "/posts/test-requests", json(post ? "PATCH" : "POST", payload));
      if (!post) track("test_request_created", { project_id: project.slug });
      onSaved(saved);
    } catch (failure) { setError(failure instanceof ApiError ? failure.message : t("Could not save this test request.")); }
    finally { setPending(false); }
  }
  return <form className={styles.editor} onSubmit={submit}
    onReset={() => { setError(""); onCancel(); }}
    onKeyDown={(event) => {
      if (event.key === "Escape" && !event.nativeEvent.isComposing && !pending) event.currentTarget.reset();
    }}>
    <label>{t("Test title")}<input name="title" dir="auto" defaultValue={post?.title} required minLength={4} maxLength={140}
      placeholder={t("Try publishing a short note")} /></label>
    <label>{t("Task and question")}<textarea name="body" dir="auto" rows={3} defaultValue={post?.body} required minLength={8} maxLength={4000}
      placeholder={t("What should testers try? What would you like to know?")} /></label>
    <div className={styles.pair}>
      <label>{t("Who should test?")}<input name="audience" dir="auto" defaultValue={test?.audience} required minLength={2} maxLength={180}
        placeholder={t("First-time writers")} /></label>
      <label>{t("Demo link")}<input name="demoUrl" dir="ltr" type="url" defaultValue={test?.demoUrl ?? project.website} required maxLength={2048} placeholder="https://" /></label>
    </div>
    <div className={styles.pair}>
      <label>{t("Minutes to test")}<input name="minutes" type="number" defaultValue={test?.minutes ?? 5} required min={1} max={30} /></label>
      <label>{t("Response goal")}<input name="target" type="number" defaultValue={test?.target ?? 10} required min={1} max={100} /></label>
    </div>
    <div className={styles.actions}>
      <button className="button primary" disabled={pending}>{t(post ? "Save changes" : "Publish test request")}</button>
      <button type="reset" className="button" disabled={pending}>{t("Cancel")}</button>
    </div>
    {error && <Status error>{error}</Status>}
  </form>;
}

export function ProjectTesting({ project, owned, badgeOrigin }: { project: Project; owned: boolean; badgeOrigin?: string }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<Post[]>(`/posts/test-requests?projectSlug=${encodeURIComponent(project.slug)}&locale=${useLocale()}`, attempt);
  const request = state.data?.[0];
  const [saved, setSaved] = useState<Post>();
  const active = saved ? saved.testRequest?.open ? saved : undefined : request;
  const [tool, setTool] = useState<"editor" | "kit" | "badge" | null>(null);
  const editorButton = useRef<HTMLButtonElement>(null);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState("");

  const openLinkedTool = useEffectEvent(() => {
    const hash = location.hash;
    if (hash === "#launch-kit") setTool("kit");
    else if (hash === "#embed-badge") setTool("badge");
    else if (hash === "#project-testing") setTool(active ? null : "editor");
    else return;
    document.getElementById("project-testing")?.scrollIntoView();
  });

  useEffect(() => {
    if (!owned || (!state.data && !state.error)) return;
    const onHashChange = () => openLinkedTool();
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [owned, state.data, state.error]);

  if (!owned && !active) return null;
  return <section className={owned ? styles.tools : styles.panel} id="project-testing" aria-label={t("Test this project")}>
    {!owned && <h2>{t("Test this project")}</h2>}
    {Boolean(state.error) && !saved && <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load test requests.")}</LoadError>}
    {active && <div className={styles.actions}>
      <Link className="button primary" href={threadPath(active.id)}><bdi>{active.title}</bdi></Link>
      {owned && <button type="button" className="button" disabled={closing || tool === "editor"} onClick={async () => {
        setClosing(true); setError("");
        try { setSaved(await api<Post>(`${endpoint(active.id)}/test-request`, json("PATCH", { closed: true }))); }
        catch { setError(t("Could not save this test request.")); }
        finally { setClosing(false); }
      }}>{t("Close test request")}</button>}
    </div>}
    {error && <Status error>{error}</Status>}
    {owned && <>
      <div className={styles.toolbar}>
        {(state.data || saved) && <button type="button" ref={editorButton} disabled={closing} aria-expanded={tool === "editor"}
          aria-controls="test-editor" onClick={() => setTool(tool === "editor" ? null : "editor")}>
          <FlaskIcon size={19} aria-hidden />{t(active ? "Edit test request" : "Create test request")}<CaretDownIcon size={15} aria-hidden />
        </button>}
        <button type="button" aria-expanded={tool === "kit"} aria-controls="launch-kit" onClick={() => setTool(tool === "kit" ? null : "kit")}>
          <ShareNetworkIcon size={19} aria-hidden />{t("Launch kit")}<CaretDownIcon size={15} aria-hidden />
        </button>
        <button type="button" aria-expanded={tool === "badge"} aria-controls="project-badge" onClick={() => setTool(tool === "badge" ? null : "badge")}>
          <CodeIcon size={19} aria-hidden />{t("Embeddable badge")}<CaretDownIcon size={15} aria-hidden />
        </button>
      </div>
      <div id="test-editor" hidden={tool !== "editor"}>
        {(state.data || saved) && <TestEditor key={active?.id ?? "new"} post={active} project={project}
          onCancel={() => { setTool(null); editorButton.current?.focus(); }}
          onSaved={(post) => { setSaved(post); setTool(null); editorButton.current?.focus(); }} />}
      </div>
      <div id="launch-kit" hidden={tool !== "kit"}>
        <LaunchKit key={active?.id ?? project.slug} project={project} request={active} surface="project" />
      </div>
      <div id="project-badge" hidden={tool !== "badge"}>
        {tool === "badge" && <ProjectBadge slug={project.slug} canonicalOrigin={badgeOrigin} />}
      </div>
    </>}
  </section>;
}

export function TestRequestPanel({ post, session, onSaved }: { post: Post; session?: Maker | null; onSaved: () => void }) {
  const t = useTranslator();
  const { formatNumber } = useFormats();
  const test = post.testRequest!;
  const slug = post.projectSlug ?? undefined;
  const [count, setCount] = useState(test.count);
  const [attempt, setAttempt] = useState(0);
  const [body, setBody] = useState("");
  const [editing, setEditing] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [destination, setDestination] = useState(threadPath(post.id) + "#test-feedback");
  const owner = Boolean(session && test.ownerHandles.includes(session.handle));
  const resultState = useResource<{ result: { replyId: string; reply: { body: string } } | null }>(
    session && !owner ? `${endpoint(post.id)}/my-test-result` : null, attempt);
  const result = resultState.data?.result;
  const draftKey = `vhouse:test-draft:${post.id}`;
  const viewed = useRef(false);

  useEffect(() => {
    if (!viewed.current) {
      track("test_request_view", { project_id: slug });
      viewed.current = true;
    }
    setDestination(location.pathname + location.search + "#test-feedback");
    try { setBody(sessionStorage.getItem(draftKey) ?? ""); } catch { /* Storage is optional. */ }
  }, [draftKey, slug]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError("");
    setPending(true);
    try {
      const response = await api<{ id: string; created: boolean }>(`${endpoint(post.id)}/test-results`, json("POST", { body, edit: editing }));
      if (response.created) {
        track("test_feedback_submitted", { project_id: slug });
        setCount((value) => value + 1);
      }
      try { sessionStorage.removeItem(draftKey); } catch { /* Storage is optional. */ }
      setBody("");
      setEditing(false);
      setAttempt((value) => value + 1);
      onSaved();
    } catch (failure) { setError(failure instanceof ApiError ? failure.message : t("Could not save your test feedback.")); }
    finally { setPending(false); }
  }

  return <section className={styles.panel} id="test-feedback" aria-labelledby="test-feedback-title">
    <h2 id="test-feedback-title">{t("Test this project")}</h2>
    <p>{t("For")} <bdi>{test.audience}</bdi> · {t("{minutes} min", { minutes: formatNumber(test.minutes) })}</p>
    <p>{t("{count} of {target} responses", { count: formatNumber(count), target: formatNumber(test.target) })}</p>
    {test.open ? <a className="button primary" href={test.demoUrl} target="_blank" rel="noopener noreferrer"
      onClick={() => track("test_demo_opened", { project_id: slug })}>{t("Open demo")}</a> : <Status>{t("This test request is closed.")}</Status>}
    {owner && slug && <Link className="button" href={`/projects/${encodeURIComponent(slug)}#project-testing`}>{t("Manage test request")}</Link>}
    {Boolean(resultState.error) && <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load your test feedback.")}</LoadError>}
    {result && !editing && <div className={styles.actions}>
      <a className="button" href={`#reply-${result.replyId}`}>{t("View your feedback")}</a>
      {test.open && <button className="button" type="button" onClick={() => { setBody(result!.reply.body); setEditing(true); }}>{t("Edit feedback")}</button>}
    </div>}
    {test.open && (session === null || (session && !owner && (result === null || editing))) && <form className={styles.form} onSubmit={submit}>
      <label>{t("What happened in your test?")}<textarea dir="auto" rows={4} required minLength={2} maxLength={2000}
        value={body} onChange={(event) => {
          const value = event.target.value;
          setBody(value);
          try { if (!editing) sessionStorage.setItem(draftKey, value); } catch { /* Storage is optional. */ }
        }} /></label>
      {session ? <button className="button primary" disabled={pending}>{t("Submit test feedback")}</button>
        : <Link className="button" href={`/login?next=${encodeURIComponent(destination)}`}>{t("Sign in to submit feedback")}</Link>}
      {error && <Status error>{error}</Status>}
    </form>}
  </section>;
}

type InboxItem = {
  requestId: string; title: string; reviewed: boolean; helpful: boolean;
  project: { slug: string; name: string };
  reply: { id: string; body: string; maker: Maker };
};
type InboxPage = { items: InboxItem[]; nextCursor: string | null };

function InboxFeedback({ item }: { item: InboxItem }) {
  const t = useTranslator();
  const [review, setReview] = useState({ reviewed: item.reviewed, helpful: item.helpful });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);

  async function save(next: typeof review) {
    if (pending) return;
    setPending(true);
    setError(false);
    try {
      setReview(await api<typeof review>(`${endpoint(item.requestId)}/test-results/${encodeURIComponent(item.reply.id)}`, json("PATCH", next)));
      if (next.helpful && !review.helpful) track("test_feedback_marked_helpful", { project_id: item.project.slug });
    } catch { setError(true); }
    finally { setPending(false); }
  }

  return <article className={styles.feedback}>
    <h3 dir="auto">{item.title}</h3>
    <p><bdi>{item.project.name}</bdi> · <bdi>{item.reply.maker.name}</bdi></p>
    <p dir="auto">{item.reply.body}</p>
    <div className={styles.actions}>
      <Link className="button primary" href={`${threadPath(item.requestId)}#reply-${item.reply.id}`}>{t("Open feedback thread")}</Link>
      <button type="button" className="button" aria-pressed={review.reviewed} disabled={pending}
        onClick={() => void save({ reviewed: !review.reviewed, helpful: review.reviewed ? false : review.helpful })}>{t("Reviewed")}</button>
      <button type="button" className="button" aria-pressed={review.helpful} disabled={pending}
        onClick={() => void save({ reviewed: true, helpful: !review.helpful })}>{t("Helpful feedback")}</button>
    </div>
    {error && <Status error>{t("Could not update this feedback.")}</Status>}
  </article>;
}

export function FeedbackInbox() {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<InboxPage>("/posts/test-inbox", attempt);
  const [pages, setPages] = useState<InboxPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const cursor = (pages.length ? pages.at(-1) : state.data)?.nextCursor;
  const items = [...(state.data?.items ?? []), ...pages.flatMap((page) => page.items)];

  return <section id="feedback-inbox" className={styles.panel} aria-labelledby="feedback-inbox-title">
    <h2 id="feedback-inbox-title">{t("Feedback inbox")}</h2>
    {state.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load test feedback.")}</LoadError>
      : !state.data ? <Status>{t("Loading…")}</Status>
      : !items.length ? <Status>{t("Test feedback for your projects will appear here.")}</Status>
      : items.map((item) => <InboxFeedback key={item.reply.id} item={item} />)}
    {cursor && <button type="button" className="button" disabled={loading} onClick={async () => {
      setLoading(true); setError(false);
      try {
        const page = await api<InboxPage>(`/posts/test-inbox?before=${encodeURIComponent(cursor)}`);
        setPages((current) => [...current, page]);
      } catch { setError(true); }
      finally { setLoading(false); }
    }}>{t("Load older")}</button>}
    {error && <Status error>{t("Could not load test feedback.")}</Status>}
  </section>;
}
