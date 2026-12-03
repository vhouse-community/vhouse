"use client";

import Link from "next/link";
import { ArrowUpLeft, Github, MessagesSquare } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { fa, type Maker, type Post, type Reply, type ReplyPage } from "../../lib/types";
import { formatDate, MakerAvatar, MakerLink, OpenSourceBadge, Status, useResource } from "./shared";
import styles from "./feature.module.css";
import { ProjectPreview } from "../home/project-preview";
import forum from "./forum.module.css";

function Replies({ post, session, returnTo, onReply, composerFirst = false }: {
  post: Post;
  session?: Maker | null;
  returnTo: string;
  onReply: () => void;
  composerFirst?: boolean;
}) {
  const path = `/posts/${encodeURIComponent(post.id)}/replies`;
  const [attempt, setAttempt] = useState(0);
  const firstPage = useResource<ReplyPage>(path, attempt);
  const [older, setOlder] = useState<ReplyPage>();
  const [published, setPublished] = useState<Reply[]>([]);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [olderError, setOlderError] = useState(false);
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState("");
  const [sendError, setSendError] = useState("");
  const cursor = (older ?? firstPage.data)?.nextCursor;
  const replies = new Map<string, Reply>();
  for (const item of [...(older?.items ?? []), ...(firstPage.data?.items ?? []), ...published]) {
    replies.set(item.id, item);
  }

  async function loadOlder(before: string) {
    setLoadingOlder(true);
    setOlderError(false);
    try {
      const page = await api<ReplyPage>(`${path}?before=${encodeURIComponent(before)}`);
      setOlder({ ...page, items: [...page.items, ...(older?.items ?? [])] });
    } catch {
      setOlderError(true);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setSending(true);
    setSendError("");
    setNotice("");
    try {
      const item = await api<Reply>(path, {
        method: "POST",
        body: JSON.stringify({ body: new FormData(form).get("body") }),
      });
      setPublished((current) => [...current, item]);
      onReply();
      form.reset();
      setNotice("پاسخت منتشر شد.");
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSendError("برای انتشار دوباره وارد حساب شو.");
      } else {
        setSendError(error instanceof ApiError ? error.message : "پاسخ منتشر نشد. دوباره امتحان کن.");
      }
    } finally {
      setSending(false);
    }
  }

  const replyDestination = returnTo.startsWith("/community/posts/") ? `${returnTo}#replies` : `${returnTo}#post-${post.id}`;
  const login = `/login?next=${encodeURIComponent(replyDestination)}`;
  const composer = session ? (
    <form method="post" className={styles.form} onSubmit={submit}>
      <label>پاسخت
        <textarea name="body" dir="auto" rows={3} minLength={2} maxLength={2000} required />
      </label>
      {sendError && <Status error>{sendError}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button className="button primary" type="submit" disabled={sending}>{sending ? "در حال ارسال…" : "ارسال پاسخ"}</button>
    </form>
  ) : session === null ? (
    <Link className={styles.textLink} href={login}>برای پاسخ وارد شو</Link>
  ) : null;
  return (
    <div className={styles.replies}>
      {composerFirst && composer}
      {firstPage.error ? (
        <div className={styles.actions}>
          <Status error>دریافت پاسخ‌ها ممکن نبود.</Status>
          <button className="button" type="button" onClick={() => setAttempt((value) => value + 1)}>دوباره امتحان کن</button>
        </div>
      ) : !firstPage.data ? <Status>در حال بارگیری پاسخ‌ها…</Status> : !replies.size ? <Status>هنوز پاسخی ثبت نشده.</Status> : null}
      {cursor && <button className="button" type="button" disabled={loadingOlder} onClick={() => void loadOlder(cursor)}>
        {loadingOlder ? "در حال بارگیری…" : "پاسخ‌های قدیمی‌تر"}
      </button>}
      {olderError && <Status error>دریافت پاسخ‌های قدیمی‌تر ممکن نبود.</Status>}
      {replies.size > 0 && <ul className={styles.replyList} aria-label="پاسخ‌ها">
        {Array.from(replies.values(), (item) => (
          <li key={item.id}>
            <div className={styles.meta}>
              <MakerAvatar maker={item.maker} className={styles.commentAvatar} />
              <MakerLink maker={item.maker} />
              <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
            </div>
            <p className={styles.longText} dir="auto">{item.body}</p>
          </li>
        ))}
      </ul>}
      {!composerFirst && composer}
    </div>
  );
}

export function PostCard({ post, session, returnTo, projectPage = false, timeline = false, detail = false }: {
  post: Post;
  session?: Maker | null;
  returnTo: string;
  projectPage?: boolean;
  timeline?: boolean;
  detail?: boolean;
}) {
  const [hasOpened, setHasOpened] = useState(false);
  const [newReplies, setNewReplies] = useState(0);
  const replyCount = (post.replyCount ?? 0) + newReplies;
  const threadHref = `/community/posts/${encodeURIComponent(post.id)}`;
  const Heading = detail ? "h1" : projectPage ? "h3" : "h2";
  const title = <Heading className={timeline ? forum.title : undefined} dir="auto">
    {detail ? post.title : <Link className={timeline ? forum.threadLink : styles.textLink} href={threadHref}>{post.title}</Link>}
  </Heading>;
  const linked = post.project;
  const href = post.projectSlug ? `/projects/${encodeURIComponent(post.projectSlug)}` : undefined;
  const project = (!projectPage && href) || linked?.githubUrl || linked?.openSource ? (
    <div className={forum.postProject}>
      {!projectPage && href && linked && <Link href={href} className={forum.projectPreview} aria-label={`تصویر ${linked.name}`}>
        <ProjectPreview project={linked} />
      </Link>}
      <div className={forum.projectResources}>
        {!projectPage && href && <Link className={forum.projectLink} href={href}>
          <ArrowUpLeft size={13} aria-hidden />دیدن پروژه
        </Link>}
        {linked?.openSource && <OpenSourceBadge />}
        {linked?.githubUrl && <a className={forum.repoLink} href={linked.githubUrl} target="_blank" rel="noopener noreferrer">
          <Github size={15} aria-hidden /><span dir="ltr">GitHub</span>
        </a>}
      </div>
    </div>
  ) : null;

  return (
    <article className={timeline ? forum.post : styles.row} data-thread-card={timeline && !detail || undefined} id={`post-${post.id}`}>
      {timeline && !detail && <MakerAvatar maker={post.maker} className={forum.avatar} />}
      <div className={timeline ? forum.postContent : undefined}>
        {!timeline && title}
        <div className={timeline ? forum.byline : styles.meta}>
          {(!timeline || detail) && <MakerAvatar maker={post.maker} className={detail ? forum.avatar : styles.commentAvatar} />}
          <MakerLink maker={post.maker} />
          {timeline && <bdi>@{post.maker.handle}</bdi>}
          <time dateTime={post.createdAt}>{formatDate(post.createdAt)}</time>
        </div>
        {timeline && title}
        <p className={timeline ? forum.body : styles.longText} dir="auto">{post.body}</p>
        {project}
        {detail ? (
          <section id="replies" className={forum.threadReplies} aria-labelledby="replies-title">
            <h2 id="replies-title"><MessagesSquare size={19} aria-hidden /> پاسخ‌ها{replyCount ? ` (${fa(replyCount)})` : ""}</h2>
            <Replies post={post} session={session} returnTo={returnTo} composerFirst onReply={() => setNewReplies((value) => value + 1)} />
          </section>
        ) : timeline ? (
          <Link href={`${threadHref}#replies`} className={forum.threadAction} aria-label={`پاسخ‌های ${post.title}`}>
            <MessagesSquare aria-hidden size={18} />{replyCount ? `${fa(replyCount)} پاسخ` : "پاسخ‌ها"}
          </Link>
        ) : (
          <details className={styles.replyDetails} onToggle={(event) => {
            if (event.currentTarget.open) setHasOpened(true);
          }}>
            <summary><MessagesSquare aria-hidden size={17} />{replyCount ? `${fa(replyCount)} پاسخ` : "پاسخ‌ها"}</summary>
            {hasOpened && <Replies post={post} session={session} returnTo={returnTo} onReply={() => setNewReplies((value) => value + 1)} />}
          </details>
        )}
      </div>
    </article>
  );
}

export function openLinkedPost() {
  const id = window.location.hash.slice(1);
  if (!id.startsWith("post-")) return;
  const article = document.getElementById(id);
  const replies = article?.querySelector("details");
  if (replies) replies.open = true;
  article?.scrollIntoView({ block: "start" });
}
