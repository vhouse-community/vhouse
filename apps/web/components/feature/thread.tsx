"use client";
import { AgentHint } from "./agent-hint";

import { useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import { useState } from "react";
import type { Maker, Post } from "../../lib/types";
import { LoadError, Back, useResource } from "./shared";
import { PostCard } from "./post-card";
import forum from "./forum.module.css";

export function Thread({ id, initialPost }: { id: string; initialPost: Post | null }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const state = useResource<Post>(initialPost ? null : `/posts/${encodeURIComponent(id)}`, attempt);
  const session = useResource<Maker | null>("/auth/me");
  const post = state.data ?? initialPost;
  const parent = (post?.kind === "help" || post?.topic === "help") ? "/community?tab=help" : post?.kind === "update" ? "/community?tab=updates" : "/community";

  return (
    <div className={`shell ${forum.page} ${forum.threadPage}`}>
      <AgentHint task="reply" />
      <Back href={parent}>{(post?.kind === "help" || post?.topic === "help") ? t("Help requests") : post?.kind === "update" ? t("Build updates") : t("Community discussions")}</Back>
      {post ? <PostCard post={post} session={session.data} returnTo={`/community/posts/${encodeURIComponent(id)}`} timeline detail /> :
        state.error ? <LoadError onRetry={() => setAttempt((value) => value + 1)}>{t("Could not load this post.")}</LoadError> : <LoadingIndicator label={t("Loading post…")} />}
    </div>
  );
}
