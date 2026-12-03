"use client";

import type { Maker, Post } from "../../lib/types";
import { Back, Status, useResource } from "./shared";
import { PostCard } from "./post-card";
import forum from "./forum.module.css";

export function Thread({ id, initialPost }: { id: string; initialPost: Post | null }) {
  const state = useResource<Post>(initialPost ? null : `/posts/${encodeURIComponent(id)}`);
  const session = useResource<Maker | null>("/auth/me");
  const post = state.data ?? initialPost;
  const parent = (post?.kind === "help" || post?.topic === "help") ? "/help" : post?.kind === "update" ? "/community?tab=updates" : "/community";

  return (
    <div className={`shell ${forum.page} ${forum.threadPage}`}>
      <Back href={parent}>{(post?.kind === "help" || post?.topic === "help") ? "Help requests" : post?.kind === "update" ? "Build updates" : "Community discussions"}</Back>
      {post ? <PostCard post={post} session={session.data} returnTo={`/community/posts/${encodeURIComponent(id)}`} timeline detail /> :
        state.error ? <Status error>Could not load this post.</Status> : <Status>Loading post…</Status>}
    </div>
  );
}
