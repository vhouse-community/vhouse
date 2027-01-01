"use client";

import { useState } from "react";
import { api } from "../../lib/api";
import type { Maker, Post } from "../../lib/types";
import { useTranslator } from "../ui/locale-provider";

export function DeleteProjectComment({ post, session, onDeleted }: {
  post: Post;
  session?: Maker | null;
  onDeleted: (id: string) => void;
}) {
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);

  if (!post.projectSlug || post.kind !== "discussion" || post.topic === "help" ||
      post.testRequest || session?.handle !== post.maker.handle) return null;

  async function remove() {
    if (!window.confirm(t("Delete this comment and its replies?"))) return;
    setPending(true);
    setFailed(false);
    try {
      await api(`/posts/${encodeURIComponent(post.id)}/comment`, { method: "DELETE" });
      onDeleted(post.id);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  }

  return <>
    <button type="button" className="button" disabled={pending} onClick={remove}>{t("Delete comment")}</button>
    {failed && <p role="alert">{t("Could not delete the comment. Try again.")}</p>}
  </>;
}
