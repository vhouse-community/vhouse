"use client";

import { useState, type ReactNode } from "react";
import { api, ApiError } from "../../lib/api";
import { usePathname, useRouter } from "../../lib/locale-navigation";
import { textDirection } from "../../lib/text-direction";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { isApiStatus, LoadError, Page, Status, useResource } from "./shared";
import styles from "./blogs.module.css";

const states = { draft: "Draft", pending: "Pending review", approved: "Approved", rejected: "Rejected" };

export type Submission = {
  id: string;
  revision: number;
  title: string;
  summary: string;
  status: keyof typeof states;
  decisionReason: string | null;
  updatedAt: string;
  liveSlug: string | null;
};

type Library = {
  items: Submission[];
  articles: { id: string; title: string; slug: string; published: boolean; updatedAt: string }[];
};

export const editPath = (id: string) => `/dashboard/blogs/${encodeURIComponent(id)}/edit`;

export function SignIn({ newTab = false }: { newTab?: boolean }) {
  const path = usePathname();
  const t = useTranslator();
  return <Link className="button primary" target={newTab ? "_blank" : undefined} rel="noopener" href={`/login?next=${encodeURIComponent(path)}`}>{t("Sign in to continue")}</Link>;
}

export function missingProject(error: unknown) {
  return error instanceof ApiError && error.status === 400 &&
    (error.payload as { message?: string } | null)?.message === "Linked product not found.";
}

export function PrivateResource<T>({ path, children }: { path: string; children: (value: T) => ReactNode }) {
  const t = useTranslator();
  const [attempt, setAttempt] = useState(0);
  const { data, error } = useResource<T>(path, attempt);
  if (isApiStatus(error, 401) || data === null) return <SignIn />;
  if (isApiStatus(error, 404)) return <Status>{t("Blog draft not found.")}</Status>;
  if (error) return <LoadError onRetry={() => setAttempt(n => n + 1)}>{t("Could not load your writing.")}</LoadError>;
  if (data === undefined) return <Status>{t("Loading…")}</Status>;
  return children(data);
}

function LiveLink({ slug }: { slug: string }) {
  const t = useTranslator();
  return <Link className={styles.link} href={`/blog/${encodeURIComponent(slug)}`}>{t("View live blog")}</Link>;
}

export function SubmissionInfo({ item }: { item: Submission }) {
  const t = useTranslator();
  const { formatDate, formatNumber } = useFormats();
  return <>
    <div className={styles.meta}>
      <strong>{t(states[item.status])}</strong>
      <span>{t("Revision {number}", { number: formatNumber(item.revision) })}</span>
      <time dateTime={item.updatedAt}>{formatDate(item.updatedAt)}</time>
      {item.liveSlug && <LiveLink slug={item.liveSlug} />}
    </div>
    {item.decisionReason && <div className={styles.feedback}>
      <strong>{t("Private feedback")}</strong>
      <p dir={textDirection(item.decisionReason) ?? "auto"}>{item.decisionReason}</p>
    </div>}
  </>;
}

export function StartRevision({ source }: { source: { articleId: string } | { rejectedSubmissionId: string } }) {
  const t = useTranslator();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [replaceLegacyVersion, setReplaceLegacyVersion] = useState<number>();
  async function start(clearProject = false, version = replaceLegacyVersion) {
    setBusy(true);
    setReplaceLegacyVersion(version);
    setError(undefined);
    try {
      const draft = await api<Submission>("/me/blogs", {
        method: "POST", body: JSON.stringify({ ...source, replaceLegacyVersion: version, ...(clearProject && { projectSlug: "" }) }),
      });
      router.push(editPath(draft.id));
    } catch (cause) {
      setError(cause);
      setBusy(false);
    }
  }
  if (isApiStatus(error, 401)) return <SignIn />;
  if ("articleId" in source && error instanceof ApiError && error.status === 400 &&
    (error.payload as { message?: string })?.message === "Unsupported legacy blog body.") {
    return <PrivateResource<{ body: string; contentVersion: number }> path={`/me/blogs/articles/${encodeURIComponent(source.articleId)}/legacy`}>
      {legacy => <div>
        <Status error>{t("Unsupported formatting. Replacing it starts with a blank body.")}</Status>
        <div className={styles.source} dir="auto">{legacy.body}</div>
        <button type="button" className="button" onClick={() => start(false, legacy.contentVersion)}>{t("Replace unsupported text")}</button>
      </div>}
    </PrivateResource>;
  }
  if (missingProject(error)) return <div>
    <Status error>{t("Linked project not found.")}</Status>
    <button type="button" className="button" onClick={() => start(true)}>{t("Continue without the project")}</button>
  </div>;
  return <div>
    <button type="button" className="button" disabled={busy} onClick={() => start()}>{t("Start a revision")}</button>
    {error != null && <Status error>{t(isApiStatus(error, 409) ? "Check your latest drafts and pending reviews." : "Could not start a revision. Try again.")}</Status>}
  </div>;
}

export function BlogDashboard() {
  const t = useTranslator();
  const { formatDate } = useFormats();
  return <Page title={t("My blogs")} action={<Link className="button primary" href="/dashboard/blogs/new">{t("Write a blog")}</Link>}>
    <PrivateResource<Library> path="/me/blogs">{({ items, articles }) => <>
      {!items.length && !articles.length && <Status>{t("No blogs yet.")}</Status>}
      {items.length > 0 && <section className={styles.list}>
        <h2>{t("Drafts and reviews")}</h2>
        {items.map(item => <article className={styles.card} key={item.id}>
          <h3><Link href={editPath(item.id)}><bdi dir={textDirection(item.title) ?? "auto"}>{item.title || t("Untitled draft")}</bdi></Link></h3>
          <SubmissionInfo item={item} />
        </article>)}
      </section>}
      {articles.length > 0 && <section className={styles.list}>
        <h2>{t("Blog posts")}</h2>
        {articles.map(article => <article className={styles.card} key={article.id}>
          <h3 dir={textDirection(article.title) ?? "auto"}>{article.title}</h3>
          <div className={styles.meta}>
            <strong>{t(article.published ? "Published" : "Unpublished")}</strong>
            <time dateTime={article.updatedAt}>{formatDate(article.updatedAt)}</time>
            {article.published && <LiveLink slug={article.slug} />}
          </div>
          <StartRevision source={{ articleId: article.id }} />
        </article>)}
      </section>}
    </>}</PrivateResource>
  </Page>;
}
