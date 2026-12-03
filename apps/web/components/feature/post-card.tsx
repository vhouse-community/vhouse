"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, Github, HandHelping, Lightbulb, Link2, MessagesSquare } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { postTopicLabels, type Maker, type Post, type Reply, type ReplyPage } from "../../lib/types";
import { MakerAvatar, MakerLink, OpenSourceBadge, Status, useResource } from "./shared";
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
  const { formatDate } = useFormats();
  const t = useTranslator();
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
      setNotice(t("Your reply is live."));
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setSendError(t("Sign in again to publish."));
      } else {
        setSendError(error instanceof ApiError ? error.message : t("Could not post your reply. Try again."));
      }
    } finally {
      setSending(false);
    }
  }

  const replyDestination = returnTo.startsWith("/community/posts/") ? `${returnTo}#replies` : `${returnTo}#post-${post.id}`;
  const login = `/login?next=${encodeURIComponent(replyDestination)}`;
  const composer = session ? (
    <form method="post" className={styles.form} onSubmit={submit}>
      <label>{t("Your reply")}
        <textarea name="body" dir="auto" rows={3} minLength={2} maxLength={2000} required />
      </label>
      {sendError && <Status error>{sendError}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button className="button primary" type="submit" disabled={sending}>{sending ? t("Sending…") : t("Post reply")}</button>
    </form>
  ) : session === null ? (
    <Link className={styles.textLink} href={login}>{t("Sign in to reply")}</Link>
  ) : null;
  return (
    <div className={styles.replies}>
      {composerFirst && composer}
      {firstPage.error ? (
        <div className={styles.actions}>
          <Status error>{t("Could not load replies.")}</Status>
          <button className="button" type="button" onClick={() => setAttempt((value) => value + 1)}>{t("Try again")}</button>
        </div>
      ) : !firstPage.data ? <Status>{t("Loading replies…")}</Status> : !replies.size ? <Status>{t("No replies yet.")}</Status> : null}
      {cursor && <button className="button" type="button" disabled={loadingOlder} onClick={() => void loadOlder(cursor)}>
        {loadingOlder ? t("Loading…") : t("Older replies")}
      </button>}
      {olderError && <Status error>{t("Could not load older replies.")}</Status>}
      {replies.size > 0 && <ul className={styles.replyList} aria-label={t("Replies")}>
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
  const { formatDate, formatNumber } = useFormats();
  const t = useTranslator();
  const [hasOpened, setHasOpened] = useState(false);
  const [newReplies, setNewReplies] = useState(0);
  const replyCount = (post.replyCount ?? 0) + newReplies;
  const threadHref = `/community/posts/${encodeURIComponent(post.id)}`;
  const Heading = detail ? "h1" : projectPage ? "h3" : "h2";
  const title = <Heading className={timeline ? forum.title : undefined} dir="auto">
    {detail ? post.title : <Link className={timeline ? forum.threadLink : styles.textLink} href={threadHref}>{post.title}</Link>}
  </Heading>;
  const topic = post.topic ?? (post.kind === "help" ? "help" : null);
  const label = topic ? t(postTopicLabels[topic]) : post.kind === "update" ? t("Build update") : t("Discussion");
  const TopicIcon = topic === "help" ? HandHelping : topic === "idea" ? Lightbulb : post.kind === "update" ? ChartNoAxesCombined : MessagesSquare;
  const linked = post.project;
  const href = post.projectSlug ? `/projects/${encodeURIComponent(post.projectSlug)}` : undefined;
  const project = (!projectPage && href) || linked?.githubUrl || linked?.openSource ? (
    <div className={forum.postProject} role={href && !projectPage ? "group" : undefined}
      aria-label={href && !projectPage ? t("Related project") : undefined}>
      {!projectPage && href && <strong className={forum.relatedLabel}><Link2 aria-hidden size={14} />{t("Related project")}</strong>}
      {!projectPage && href && linked && <Link href={href} className={forum.projectPreview} aria-label={t("Image {name}", { name: linked.name })}>
        <ProjectPreview project={linked} />
      </Link>}
      <div className={forum.projectResources}>
        {!projectPage && href && <Link className={forum.projectLink} href={href}>
          <bdi>{linked?.name ?? t("View project")}</bdi><ArrowUpRight size={13} aria-hidden />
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
        <div className={forum.postTopic} data-topic={topic ?? post.kind}>
          <TopicIcon aria-hidden size={14} />{label}
        </div>
        {timeline && title}
        <p className={timeline ? forum.body : styles.longText} dir="auto">{post.body}</p>
        {project}
        {detail ? (
          <section id="replies" className={forum.threadReplies} aria-labelledby="replies-title">
            <h2 id="replies-title"><MessagesSquare size={19} aria-hidden /> {t("Replies")}{replyCount ? ` (${formatNumber(replyCount)})` : ""}</h2>
            <Replies post={post} session={session} returnTo={returnTo} composerFirst onReply={() => setNewReplies((value) => value + 1)} />
          </section>
        ) : timeline ? (
          <Link href={`${threadHref}#replies`} className={forum.threadAction} aria-label={t("Replies to {name}", { name: post.title })}>
            <MessagesSquare aria-hidden size={18} />{replyCount ? t("{count} replies", { count: formatNumber(replyCount) }) : t("Replies")}
          </Link>
        ) : (
          <details className={styles.replyDetails} onToggle={(event) => {
            if (event.currentTarget.open) setHasOpened(true);
          }}>
            <summary><MessagesSquare aria-hidden size={17} />{replyCount ? t("{count} replies", { count: formatNumber(replyCount) }) : t("Replies")}</summary>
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
