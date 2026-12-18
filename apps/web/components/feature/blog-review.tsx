"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { textDirection } from "../../lib/text-direction";
import { ArticleBody } from "../hub/article-reader";
import Link from "../ui/locale-link";
import { useTranslator } from "../ui/locale-provider";
import { isApiStatus, Status } from "./shared";
import { PrivateResource, SignIn, StartRevision, SubmissionInfo, type Submission } from "./blog-dashboard";
import styles from "./blogs.module.css";

export type BlogContent = {
  title: string;
  summary: string;
  projectSlug: string;
  body: string;
  author?: { name: string };
  audioUrl?: string | null;
};
export type Draft = Submission & BlogContent;

export const draftPath = (id: string) => "/me/blogs/" + encodeURIComponent(id);

export function changeReview(item: Draft, action: "submit" | "withdraw") {
  return api<Draft>(draftPath(item.id) + "/" + action, {
    method: "POST", body: JSON.stringify({ revision: item.revision }),
  });
}

function BlogText({ content }: { content: BlogContent }) {
  const t = useTranslator();
  return <div className={styles.reading}>
    <h2 dir={textDirection(content.title) ?? "auto"}>{content.title || t("Untitled draft")}</h2>
    <p dir={textDirection(content.summary) ?? "auto"}>{content.summary}</p>
    {content.author && <span dir="auto">{content.author.name}</span>}
    {content.audioUrl && <audio controls preload="none" src={content.audioUrl} aria-label={content.title} />}
    {/* Loading the reader must never suspend the editor or reset its undo history. */}
    <Suspense fallback={<Status>{t("Loading preview…")}</Status>}>
      <ArticleBody body={content.body} />
    </Suspense>
    {content.projectSlug && <Link className={styles.link} href={"/projects/" + encodeURIComponent(content.projectSlug)} target="_blank" rel="noopener">
      {t("Related product")} · <bdi>{content.projectSlug}</bdi>
    </Link>}
  </div>;
}

export function BlogPreview({ content, onClose }: { content: BlogContent; onClose: () => void }) {
  const t = useTranslator();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog className={styles.preview} aria-label={t("Preview")} ref={dialog} onClose={onClose}>
    <header>
      <strong>{t("Preview")}</strong>
      <button className="button" type="button" onClick={() => dialog.current?.close()}>{t("Close")}</button>
    </header>
    <BlogText content={content} />
  </dialog>;
}

export function ReviewSnapshot({ item, onChange }: { item: Draft; onChange: (draft: Draft) => void }) {
  const t = useTranslator();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  async function withdraw() {
    setBusy(true);
    setError(undefined);
    try {
      onChange(await changeReview(item, "withdraw"));
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  }
  return <section className={styles.card}>
    <SubmissionInfo item={item} />
    {item.status === "rejected" && <StartRevision source={{ rejectedSubmissionId: item.id }} />}
    {item.status === "pending" && <div>
      {isApiStatus(error, 409) ? <PrivateResource<Draft> path={draftPath(item.id)}>
        {latest => <button type="button" className="button" onClick={() => onChange(latest)}>{t("Show latest version")}</button>}
      </PrivateResource> : <>
        <button className="button" type="button" disabled={busy} onClick={withdraw}>{t("Withdraw for editing")}</button>
        {isApiStatus(error, 401) ? <SignIn newTab /> : error != null && <Status error>{t("Could not withdraw. Try again.")}</Status>}
      </>}
    </div>}
    <BlogText content={item} />
  </section>;
}

export function DraftConflict({ draft, onKeep, onReload }: {
  draft: Draft; onKeep: (item: Draft) => void; onReload: (item: Draft) => void;
}) {
  const t = useTranslator();
  return <section className={styles.list}>
    <Status error>{t("This draft changed. Compare your edits with the saved version below.")}</Status>
    <PrivateResource<Draft> path={draftPath(draft.id)}>{latest => <>
      <SubmissionInfo item={latest} />
      <div className={styles.actions}>
        {latest.status === "draft" &&
          <button type="button" className="button" onClick={() => onKeep(latest)}>{t("Keep my edits")}</button>}
        {(latest.status !== "draft" || latest.revision !== draft.revision) &&
          <button type="button" className="button" onClick={() => {
            if (window.confirm(t("Discard unsaved changes?"))) onReload(latest);
          }}>{t("Show latest version")}</button>}
      </div>
      <BlogText content={latest} />
    </>}</PrivateResource>
  </section>;
}
