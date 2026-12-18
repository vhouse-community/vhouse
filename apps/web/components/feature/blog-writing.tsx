"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../../lib/api";
import { localePath } from "../../lib/locale-path";
import { textDirection } from "../../lib/text-direction";
import { useLocale, useTranslator } from "../ui/locale-provider";
import Link from "../ui/locale-link";
import { isApiStatus, Page, Status } from "./shared";
import { editPath, missingProject, PrivateResource, SignIn, SubmissionInfo } from "./blog-dashboard";
import styles from "./blogs.module.css";
import type { BlogEditor, BlogSession } from "./blog-editor";
import { BlogPreview, changeReview, DraftConflict, draftPath, ReviewSnapshot, type BlogContent, type Draft } from "./blog-review";

function readContent(form: HTMLFormElement) {
  const data = new FormData(form);
  return {
    title: String(data.get("title")).trim(),
    summary: String(data.get("summary")).trim(),
    projectSlug: String(data.get("projectSlug")).trim(),
    body: String(data.get("body")),
  };
}

async function saveDraft(fields: BlogContent, draft?: Draft) {
  if (!draft) return api<Draft>("/me/blogs", { method: "POST", body: JSON.stringify(fields) });
  const { title, summary, projectSlug, body } = fields;
  // Crepe may add a final newline. The API trims new input but preserves untouched legacy source.
  const unchanged = body === draft.body || body.trim() === draft.body;
  if (title === draft.title && summary === draft.summary && projectSlug === draft.projectSlug && unchanged) return draft;
  return api<Draft>(draftPath(draft.id), {
    method: "PATCH",
    body: JSON.stringify({ title, summary, projectSlug, revision: draft.revision, body: unchanged ? undefined : body }),
  });
}

function updateDirection(field: HTMLInputElement | HTMLTextAreaElement) {
  field.dir = textDirection(field.value) ?? "auto";
}

export function BlogWriting({ id }: { id?: string }) {
  const t = useTranslator();
  return <Page title={t(id ? "Blog post" : "Write a blog")} action={<Link className="button" href="/dashboard/blogs">{t("My blogs")}</Link>}>
    {id ? <PrivateResource<Draft> path={draftPath(id)}>{item =>
      <OwnedBlog key={item.id} initial={item} />
    }</PrivateResource> : <PrivateResource<{ handle: string; name: string }> path="/auth/me">{maker =>
      <OwnedBlog maker={maker} />
    }</PrivateResource>}
  </Page>;
}

function OwnedBlog({ initial, maker }: { initial?: Draft; maker?: { handle: string; name: string } }) {
  const [item, setItem] = useState(initial);
  return item && item.status !== "draft"
    ? <ReviewSnapshot key={item.status} item={item} onChange={setItem} />
    : <DraftForm key={item?.revision} documentKey={item?.id ?? "new:" + maker?.handle}
        authorName={maker?.name} initial={item} onReload={setItem} />;
}

function DraftForm({ documentKey, initial, authorName, onReload }: {
  documentKey: string; initial?: Draft; authorName?: string; onReload: (item: Draft) => void;
}) {
  const t = useTranslator();
  const locale = useLocale();
  const [draft, setDraft] = useState(initial);
  const [preview, setPreview] = useState<BlogContent>();
  const previewButton = useRef<HTMLButtonElement>(null);
  const [incomplete, setIncomplete] = useState(false);
  const [imagesPending, setImagesPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const [saved, setSaved] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const dirty = useRef(false);
  const [storageError, setStorageError] = useState(false);
  const body = useRef<HTMLInputElement>(null);
  const activeField = useRef<HTMLInputElement | HTMLTextAreaElement | "body" | null>(null);
  const session = useRef<BlogSession | undefined>(undefined);
  const snapshot = useRef<(dirty: boolean, focused: boolean) => BlogSession>(null);
  const [VisualEditor, setVisualEditor] = useState<typeof BlogEditor>();
  const [editorState, setEditorState] = useState<"loading" | "ready" | "legacy" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);

  // Carry incomplete input across the full-page locale change, only in this tab.
  useEffect(() => {
    // Initialize once. React reapplies a hidden input's defaultValue on rerender.
    if (body.current && !dirty.current) body.current.value = initial?.body ?? "";
    const key = "vhouse:blog-language";
    try {
      const stored = sessionStorage.getItem(key);
      if (!stored) return;
      sessionStorage.removeItem(key);
      const copy = JSON.parse(stored);
      if (copy.key !== documentKey || copy.revision !== initial?.revision) return;
      session.current = copy.editor;
      for (const name of ["title", "summary", "projectSlug", "body"]) {
        const field = form.current?.elements.namedItem(name);
        if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
          if (copy.fields) field.value = copy.fields[name];
          if (name === "body" || name === "projectSlug") continue;
          updateDirection(field);
          if (copy.range?.name === name) {
            field.focus();
            field.setSelectionRange(copy.range.start, copy.range.end, copy.range.direction);
          }
        }
      }
      dirty.current = !!copy.fields;
    } catch {
      // Storage can be disabled. Keep normal editing available.
    }
  }, [documentKey, initial]);

  useEffect(() => {
    let active = true;
    import("./blog-editor").then(module => {
      if (!active) return;
      if (!module.supported(body.current!.value)) setEditorState("legacy");
      else setVisualEditor(() => module.BlogEditor);
    }).catch(() => { if (active) setEditorState("failed"); });
    return () => { active = false; };
  }, [attempt]);

  function retryEditor() {
    setVisualEditor(undefined);
    setEditorState("loading");
    setAttempt(n => n + 1);
  }

  function changeBody(value: string) {
    if (!body.current) return;
    body.current.value = value;
    dirty.current = true;
    setSaved(false);
    setIncomplete(false);
  }

  useEffect(() => {
    function changeLanguage(event: Event) {
      if (busy || imagesPending) return event.preventDefault();
      const active = activeField.current;
      if (!form.current || (!dirty.current && !active)) return;
      try {
        const fields = dirty.current ? Object.fromEntries(new FormData(form.current)) : undefined;
        const range = active && active !== "body" ? {
          name: active.name, start: active.selectionStart, end: active.selectionEnd, direction: active.selectionDirection,
        } : undefined;
        sessionStorage.setItem("vhouse:blog-language", JSON.stringify({
          key: draft?.id ?? documentKey, revision: draft?.revision, fields, range, editor: snapshot.current?.(dirty.current, active === "body"),
        }));
        dirty.current = false;
      } catch {
        if (dirty.current) {
          event.preventDefault();
          setStorageError(true);
        }
      }
    }
    function warn(event: BeforeUnloadEvent) {
      if (dirty.current) event.preventDefault();
    }
    function confirmExit(event: MouseEvent) {
      if (!dirty.current || event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0) return;
      const link = event.target instanceof Element && event.target.closest("a[href]");
      if (!link || link.getAttribute("target") === "_blank" || link.getAttribute("href")?.startsWith("#")) return;
      if (busy || !window.confirm(t("Discard unsaved changes?"))) event.preventDefault();
      else dirty.current = false;
    }
    document.addEventListener("click", confirmExit, true);
    window.addEventListener("vhouse:before-language-change", changeLanguage);
    window.addEventListener("beforeunload", warn);
    return () => {
      document.removeEventListener("click", confirmExit, true);
      window.removeEventListener("vhouse:before-language-change", changeLanguage);
      window.removeEventListener("beforeunload", warn);
    };
  }, [busy, imagesPending, documentKey, draft, t]);

  const blocked = busy || imagesPending || editorState !== "ready";
  const conflict = !!draft && isApiStatus(error, 409);

  function openPreview() {
    if (!form.current || blocked) return;
    setPreview({
      ...readContent(form.current), author: draft?.author ?? (authorName ? { name: authorName } : undefined),
      audioUrl: draft?.audioUrl,
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked || conflict) return;
    const submit = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "submit";
    const fields = readContent(event.currentTarget);
    setError(undefined);
    if (submit && (!fields.title || !fields.summary || !fields.body.trim())) {
      setIncomplete(true);
      return;
    }
    setIncomplete(false);
    setBusy(true);
    try {
      const result = await saveDraft(fields, draft);
      setDraft(result);
      dirty.current = false;
      setSaved(true);
      setStorageError(false);
      // Keep this editor mounted, even if submission fails after the first save.
      if (!draft) window.history.replaceState(null, "", localePath(editPath(result.id), locale));
      if (submit) onReload(await changeReview(result, "submit"));
    } catch (cause) {
      setError(cause);
    }
    setBusy(false);
  }

  return <form ref={form} className={styles.card} onSubmit={save} onChange={() => {
    dirty.current = true;
    setSaved(false);
    setIncomplete(false);
  }}>
    {draft && <SubmissionInfo item={draft} />}
    <label>{t("Title")}<input name="title" dir={textDirection(initial?.title) ?? "auto"} onInput={e => updateDirection(e.currentTarget)}
      onFocus={e => { activeField.current = e.currentTarget; }}
      defaultValue={initial?.title} maxLength={160} disabled={busy} /></label>
    <label>{t("Summary")}<textarea name="summary" dir={textDirection(initial?.summary) ?? "auto"} onInput={e => updateDirection(e.currentTarget)}
      onFocus={e => { activeField.current = e.currentTarget; }}
      defaultValue={initial?.summary} maxLength={600} disabled={busy} /></label>
    <label>{t("Related project (optional)")}<input name="projectSlug" dir="ltr" placeholder="hamnevesht"
      onFocus={e => { activeField.current = e.currentTarget; }}
      defaultValue={initial?.projectSlug} maxLength={120} disabled={busy} /></label>
    {/* A textarea would normalize CRLF even when only the title changes. */}
    <input type="hidden" ref={body} name="body" />
    <div>{t("Body")}</div>
    {editorState === "loading" && <Status>{t("Loading…")}</Status>}
    {editorState === "failed" || editorState === "legacy" ? <div>
      <Status error>{t(editorState === "legacy" ? "Unsupported formatting. Replacing it starts with a blank body." : "Could not open the editor.")}</Status>
      <div className={styles.source} dir="auto">{body.current?.value}</div>
      <button type="button" className="button" onClick={() => {
        if (editorState === "legacy") changeBody("");
        retryEditor();
      }}>{t(editorState === "legacy" ? "Replace unsupported text" : "Try again")}</button>
    </div> : VisualEditor && <div className={styles.editor} inert={busy} onFocus={() => { activeField.current = "body"; }}>
      <VisualEditor source={body.current?.value ?? ""} session={session.current} onChange={changeBody}
        onImagesPending={setImagesPending}
        onReady={read => { snapshot.current = read; session.current = undefined; setEditorState("ready"); }}
        onFailure={() => { snapshot.current = null; setEditorState("failed"); }} />
    </div>}
    <div className={styles.actions}>
      <button type="button" className="button" ref={previewButton} disabled={blocked} onClick={openPreview}>{t("Preview")}</button>
      <button type="submit" className="button" disabled={blocked || conflict}>{t("Save draft")}</button>
      <button type="submit" value="submit" className="button primary" disabled={blocked || conflict}>{t("Submit for review")}</button>
    </div>
    {preview && <BlogPreview content={preview} onClose={() => {
      setPreview(undefined);
      previewButton.current?.focus();
    }} />}
    {saved && <Status>{t("Draft saved.")}</Status>}
    {incomplete && <Status error>{t("Add a title, summary and body before submitting.")}</Status>}
    {storageError && <Status error>{t("Save your draft before changing language.")}</Status>}
    {isApiStatus(error, 401) ? <SignIn newTab /> : missingProject(error) ? <>
      <Status error>{t("Linked project not found.")}</Status>
      <button type="button" className="button" onClick={() => {
        const project = form.current?.elements.namedItem("projectSlug");
        if (project instanceof HTMLInputElement) project.value = "";
        form.current?.requestSubmit();
      }}>{t("Continue without the project")}</button>
    </> : conflict && draft ? <DraftConflict draft={draft} onKeep={latest => {
      setDraft(latest);
      setError(undefined);
      setSaved(false);
      dirty.current = true;
    }} onReload={latest => {
      dirty.current = false;
      onReload(latest);
    }} /> : error != null && <Status error>{t(isApiStatus(error, 503) && saved ? "Submissions are temporarily unavailable. Try again later." :
      isApiStatus(error, 400) ? "Use at least 2 characters for the title and body and 8 for the summary, or leave them blank. Check Markdown and links." :
      saved ? "Could not submit. Try again." : "Changes could not be saved. Try again.")}</Status>}
  </form>;
}
