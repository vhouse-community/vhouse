"use client";

import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, HandHelping, Layers3, MessagesSquare, PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import type { Maker, Post } from "../../lib/types";
import { PostEditor } from "./forms";
import { openLinkedPost, PostCard } from "./post-card";
import { LoadError, MakerAvatar, Page, Status, useResource } from "./shared";
import styles from "./feature.module.css";
import forum from "./forum.module.css";

const boards = {
  discussion: { title: "What are makers building?", description: "Share your experience, ask questions, and talk about building products.", empty: "No discussions yet." },
  update: { title: "Build log", description: "See what changed and what makers learned along the way.", empty: "No updates yet." },
  help: { title: "Ask the community", description: "Find testers, get feedback, or ask for collaborators.", empty: "No requests yet." },
} as const;

function JoinBanner({ signedIn, returnTo, artwork }: { signedIn: boolean; returnTo: string; artwork: string }) {
  return (
    <aside className={forum.joinBanner} aria-labelledby="board-invitation">
      <div>
        <h2 id="board-invitation">Build your idea together</h2>
        <p>Share your project, get feedback, and find teammates.</p>
        <div className={forum.joinActions}>
          {!signedIn && <Link className={`button primary ${forum.joinButton}`} href={`/register?next=${encodeURIComponent(returnTo)}`}>Join the community</Link>}
          <Link className={signedIn ? `button primary ${forum.joinButton}` : "button"} href="/submit">List a project <ArrowUpRight size={15} aria-hidden /></Link>
        </div>
      </div>
      <Image src={artwork} alt="" width={420} height={280} loading="eager" unoptimized />
    </aside>
  );
}

export function Community({ kind, projectSlug }: { kind: keyof typeof boards; projectSlug?: string }) {
  const board = boards[kind];
  const timeline = kind !== "help";
  const composeLabel = kind === "help" ? "Post request" : kind === "update" ? "Post update" : "Start a discussion";
  const [attempt, setAttempt] = useState(0);
  const posts = useResource<Post[]>(`/posts?kind=${kind}`, attempt);
  const session = useResource<Maker | null>("/auth/me");
  const [published, setPublished] = useState<Post[]>([]);
  const destination = kind === "help" ? "/help" : kind === "update"
    ? `/community?tab=updates${projectSlug ? `&project=${encodeURIComponent(projectSlug)}` : ""}`
    : "/community";

  useEffect(() => {
    if (posts.data) openLinkedPost();
  }, [posts.data]);

  const allPosts = [...published, ...(posts.data ?? []).filter((post) => !published.some((item) => item.id === post.id))];

  const composer = session.error ? <Status error>Could not load your account.</Status> :
    session.data === undefined ? <Status>Checking your account…</Status> : session.data === null ? (
      <div className={timeline ? forum.signIn : styles.panel}>
        <div>
          <h2>{composeLabel}</h2>
          <p>Sign in to publish a post.</p>
        </div>
        <Link href={`/login?next=${encodeURIComponent(`${destination}#compose`)}`} className="button primary">Sign in</Link>
      </div>
    ) : <PostEditor kind={kind} projectSlug={projectSlug} showPrompts={kind === "discussion" && !projectSlug} onPublish={(post) => setPublished((previous) => [post, ...previous])} />;

  const createRow = <div className={forum.createRow}>
    <strong>{kind === "help" ? "Requests" : kind === "update" ? "Updates" : "Discussions"}</strong>
    <a className="button" href="#compose"><PenLine size={16} aria-hidden />{composeLabel}</a>
  </div>;

  const feed = (
    <>
      {allPosts.map((post) => <PostCard key={post.id} post={post} session={session.data} returnTo={destination} timeline={timeline} />)}
      {posts.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>Could not load posts.</LoadError> : !posts.data ? <Status>Loading posts…</Status> : !allPosts.length && <Status>{board.empty}</Status>}
    </>
  );

  if (timeline) {
    return (
      <div className={`shell ${forum.page}`}>
        <header className={forum.header}>
          <div>
            <h1>{board.title}</h1>
            <p>{board.description}</p>
          </div>

        </header>
        <JoinBanner signedIn={Boolean(session.data)} returnTo={destination} artwork="/sections/community.webp" />
        <nav className={forum.tabs} aria-label="Community sections">
          <Link href="/community" aria-current={kind === "discussion" ? "page" : undefined}>
            <MessagesSquare size={18} aria-hidden />Discussions
          </Link>
          <Link href="/community?tab=updates" aria-current={kind === "update" ? "page" : undefined}>
            <ChartNoAxesCombined size={18} aria-hidden />Build updates
          </Link>
          <Link href="/help"><HandHelping size={18} aria-hidden />Help requests</Link>
          <Link href="/setups"><Layers3 size={18} aria-hidden />Setups</Link>
        </nav>
        {createRow}
        <div id="compose" tabIndex={-1} className={forum.composer}>
          {session.data && <MakerAvatar maker={session.data} className={forum.avatar} />}
          <div className={forum.composeBody}>{composer}</div>
        </div>
        <section aria-label={kind === "update" ? "Progress posts" : "Discussion posts"} className={forum.feed}>
          {feed}
        </section>
      </div>
    );
  }

  return (
    <Page title={board.title} description={board.description}>
      <JoinBanner signedIn={Boolean(session.data)} returnTo={destination} artwork="/auth/community-studio.webp" />
      <div className={styles.columns}>
        <section className={styles.stack} aria-label="Requests">{createRow}{feed}</section>
        <div id="compose" tabIndex={-1}>{composer}</div>
      </div>
    </Page>
  );
}
