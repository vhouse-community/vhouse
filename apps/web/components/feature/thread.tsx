"use client";

import type { Maker, Post } from "../../lib/types";
import { Back, Status, useResource } from "./shared";
import { PostCard } from "./post-card";
import forum from "./forum.module.css";

export function Thread({ id, initialPost }: { id: string; initialPost: Post | null }) {
  const state = useResource<Post>(initialPost ? null : `/posts/${encodeURIComponent(id)}`);
  const session = useResource<Maker | null>("/auth/me");
  const post = state.data ?? initialPost;
  const parent = post?.kind === "help" ? "/help" : post?.kind === "update" ? "/community?tab=updates" : "/community";

  return (
    <div className={`shell ${forum.page} ${forum.threadPage}`}>
      <Back href={parent}>{post?.kind === "help" ? "درخواست‌های کمک" : post?.kind === "update" ? "گزارش‌های پیشرفت" : "گفتگوهای جامعه"}</Back>
      {post ? <PostCard post={post} session={session.data} returnTo={`/community/posts/${encodeURIComponent(id)}`} timeline detail /> :
        state.error ? <Status error>بارگیری نوشته ممکن نبود.</Status> : <Status>در حال بارگیری نوشته…</Status>}
    </div>
  );
}
