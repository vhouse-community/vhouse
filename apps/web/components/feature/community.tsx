"use client";
import { AgentHint } from "./agent-hint";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, ChartNoAxesCombined, HandHelping, Layers3, MessagesSquare, PenLine } from "lucide-react";
import { useTranslator } from "../ui/locale-provider";
import type { Maker } from "../../lib/types";
import { PostEditor } from "./forms";
import { MakerAvatar, LoadError, Status, useResource } from "./shared";
import { useActiveNavScroll } from "../ui/use-active-nav-scroll";
import { HubNav, HubFeed } from "../hub/hub";
import forum from "./forum.module.css";

const boards = {
  all: { title: "Community", description: "Share progress, learn from builders, and join the conversation." },
  discussion: { title: "What are builders building?", description: "Share your experience, ask questions, and talk about building products." },
  update: { title: "Build log", description: "See what changed and what builders learned along the way." },
  help: { title: "Ask the community", description: "Find testers, get feedback, or ask for collaborators." },
} as const;

function JoinBanner({ signedIn, returnTo, artwork }: { signedIn: boolean; returnTo: string; artwork: string }) {
  const t = useTranslator();
  return (
    <aside className={forum.joinBanner} aria-labelledby="board-invitation">
      <div>
        <h2 id="board-invitation">{t("Build your idea together")}</h2>
        <p>{t("Share your project, get feedback, and find teammates.")}</p>
        <div className={forum.joinActions}>
          {!signedIn && <Link className={`button primary ${forum.joinButton}`} href={`/register?next=${encodeURIComponent(returnTo)}`}>{t("Join the community")}</Link>}
          <Link className={signedIn ? `button primary ${forum.joinButton}` : "button"} href="/submit">{t("List a project")} <ArrowUpRight size={15} aria-hidden /></Link>
        </div>
      </div>
      <Image src={artwork} alt="" width={420} height={280} loading="eager" unoptimized />
    </aside>
  );
}

export function Community({ kind, projectSlug }: { kind: keyof typeof boards; projectSlug?: string }) {
  const t = useTranslator();
  const copy = boards[kind];
  const tabs = useActiveNavScroll(kind);
  const [attempt, setAttempt] = useState(0);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const session = useResource<Maker | null>("/auth/me", sessionAttempt);
  const editorKind = kind === "all" ? "discussion" : kind;
  const composeLabel = kind === "help" ? t("Post request") : kind === "update" ? t("Post update") : t("Start a discussion");
  const query = new URLSearchParams();
  if (kind !== "all") query.set("tab", kind === "update" ? "updates" : kind === "help" ? "help" : "discussions");
  if (projectSlug) query.set("project", projectSlug);
  const destination = `/community${query.size ? `?${query}` : ""}`;
  const composer = session.error ? <LoadError onRetry={() => setSessionAttempt(value => value + 1)}>{t("Could not load your account.")}</LoadError> :
    session.data === undefined ? <Status>{t("Checking your account…")}</Status> : session.data === null ? (
      <div className={forum.signIn}>
        <div><h2>{composeLabel}</h2><p>{t("Sign in to publish a post.")}</p></div>
        <Link href={`/login?next=${encodeURIComponent(`${destination}#compose`)}`} className="button primary">{t("Sign in")}</Link>
      </div>
    ) : <PostEditor kind={editorKind} projectSlug={projectSlug} fixedProject={editorKind === "help" && Boolean(projectSlug)} showPrompts={editorKind === "discussion" && !projectSlug}
      onPublish={() => setAttempt(value => value + 1)} />;

  return (
    <div className={`shell ${forum.page}`}>
      <AgentHint task={kind === "update" ? "update" : "post"} />
      <header className={forum.header}><div><h1>{t(copy.title)}</h1><p>{t(copy.description)}</p></div></header>
      <HubNav />
      <JoinBanner signedIn={Boolean(session.data)} returnTo={destination} artwork="/sections/community-v2.webp" />
      <nav ref={tabs} className={forum.tabs} aria-label={t("Community sections")}>
        <Link href="/community" aria-current={kind === "all" ? "page" : undefined}>{t("All")}</Link>
        <Link href="/community?tab=discussions" aria-current={kind === "discussion" ? "page" : undefined}>
          <MessagesSquare size={18} aria-hidden />{t("Discussions")}
        </Link>
        <Link href="/community?tab=updates" aria-current={kind === "update" ? "page" : undefined}>
          <ChartNoAxesCombined size={18} aria-hidden />{t("Build updates")}
        </Link>
        <Link href="/community?tab=help" aria-current={kind === "help" ? "page" : undefined}>
          <HandHelping size={18} aria-hidden />{t("Help requests")}
        </Link>
        <Link href="/setups"><Layers3 size={18} aria-hidden />{t("Setups")}</Link>
      </nav>
      <div className={forum.createRow}>
        <strong>{kind === "all" ? t("Community") : kind === "help" ? t("Requests") : kind === "update" ? t("Updates") : t("Discussions")}</strong>
        <a className="button" href="#compose"><PenLine size={16} aria-hidden />{composeLabel}</a>
      </div>
      <div id="compose" tabIndex={-1} className={forum.composer}>
        {session.data && <MakerAvatar maker={session.data} className={forum.avatar} />}
        <div className={forum.composeBody}>{composer}</div>
      </div>
      <section aria-label={kind === "all" ? t("Community feed") : kind === "update" ? t("Progress posts") : kind === "help" ? t("Requests") : t("Discussion posts")} className={forum.feed}>
        <HubFeed kind={kind === "all" ? undefined : kind} projectSlug={projectSlug} compose={false} refresh={attempt} />
      </section>
    </div>
  );
}
