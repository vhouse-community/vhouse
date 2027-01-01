"use client";

import { useFormats, useTranslator } from "../ui/locale-provider";
import Link from "../ui/locale-link";
import { ArrowUpRight, ChartNoAxesCombined, Github, HandHelping, Lightbulb, Link2, MessagesSquare } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { textDirection } from "../../lib/text-direction";
import { postTopicLabels, type Maker, type Post, type Reply, type ReplyPage } from "../../lib/types";
import { MakerAvatar, MakerLink, OpenSourceBadge, Status, useResource } from "./shared";
import styles from "./feature.module.css";
import { ProjectPreview } from "../home/project-preview";
import { TestRequestPanel } from "./project-testing";
import { track } from "../../lib/product-events";
import { PostActions, ThreadReplies } from "../hub/hub";
import { DeleteProjectComment } from "./delete-project-comment";
import forum from "./forum.module.css";

function Replies({ post, session, onReply }: { post: Post; session?: Maker | null; onReply: () => void }) {
  return <ThreadReplies id={post.id} onReply={(parentId) => {
    if (parentId && session && post.testRequest?.ownerHandles.includes(session.handle)) {
      track("owner_reply_posted", { project_id: post.projectSlug ?? undefined });
    }
    onReply();
  }} />;
}

export function PostCard({ post, session, projectPage = false, timeline = false, detail = false, onCommentDeleted }: {
  post: Post;
  session?: Maker | null;
  returnTo: string;
  projectPage?: boolean;
  timeline?: boolean;
  detail?: boolean;
  onCommentDeleted?: (id: string) => void;
}) {
  const { formatDate, formatNumber } = useFormats();
  const t = useTranslator();
  const [hasOpened, setHasOpened] = useState(false);
  const [newReplies, setNewReplies] = useState(0);
  const [testVersion, setTestVersion] = useState(0);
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
        <p className={timeline ? forum.body : styles.longText} dir={textDirection(post.body)}>{post.body}</p>
        {detail && post.testRequest && <TestRequestPanel post={post} session={session} onSaved={() => setTestVersion((value) => value + 1)} />}
        {project}
        <PostActions id={post.id}/>
        {onCommentDeleted && <DeleteProjectComment post={post} session={session} onDeleted={onCommentDeleted} />}
        {detail ? (
          <section id="replies" className={forum.threadReplies} aria-labelledby="replies-title">
            <h2 id="replies-title"><MessagesSquare size={19} aria-hidden /> {t("Replies")}{replyCount ? ` (${formatNumber(replyCount)})` : ""}</h2>
            <Replies key={testVersion} post={post} session={session} onReply={() => setNewReplies((value) => value + 1)} />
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
            {hasOpened && <Replies post={post} session={session} onReply={() => setNewReplies((value) => value + 1)} />}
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
