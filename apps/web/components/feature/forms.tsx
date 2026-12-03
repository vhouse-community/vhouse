"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Lightbulb, UserRoundPlus } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { categoryLabels, postTopicLabels, projectKindLabels, stageLabels, type Maker, type Post, type PostTopic, type Project } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";
import { ProjectImages, type ImageDraft } from "./project-images";

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function safeDestination(value: string) {
  // Forward only to destinations within this app.
  return /^\/(?![\/\\])/.test(value) && !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : "/dashboard";
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function AuthForm({ register, next, embedded }: { register?: boolean; next: string; embedded?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  const title = register ? "Sign up" : "Sign in";

  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setPending(true);
    setFailure("");
    try {
      await api(register ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values)),
      });
      window.dispatchEvent(new CustomEvent("vhouse:session"));
      router.replace(safeDestination(next));
      router.refresh();
    } catch (error) {
      setFailure(errorMessage(error, register ? "Could not create your account. Check your details and try again." : "Could not sign in. Check your email and password."));
    } finally {
      setPending(false);
    }
  }

  const content = (
    <>
      <form className={styles.form} method="post" onSubmit={submit}>
        {register && (
          <>
            <label>Name
              <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required />
            </label>
            <label>Username
              <input name="handle" autoComplete="username" dir="ltr" pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required aria-describedby="handle-hint" />
              <small id="handle-hint">3–32 letters, numbers, hyphens, or underscores</small>
            </label>
          </>
        )}
        <label>Email
          <input name="email" type="email" dir="ltr" autoComplete={register ? "email" : "username"} required />
        </label>
        <label>Password
          <input name="password" type="password" dir="ltr" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} maxLength={128} required />
          {register && <small>At least 8 characters</small>}
        </label>
        {failure && <Status error>{failure}</Status>}
        <button className="button primary" type="submit" disabled={pending}>{pending ? "Please wait…" : title}</button>
      </form>
      <p>{register ? "Already have an account? " : "New to vhouse? "}<Link className={styles.textLink} href={`${register ? "/login" : "/register"}${suffix}`}>{register ? "Sign in" : "Sign up"}</Link></p>
    </>
  );

  return embedded ? content : <Page title={title}>{content}</Page>;
}

function ProjectFields({ project }: { project?: Project }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [category, setCategory] = useState(project?.category ?? "");
  const [kind, setKind] = useState(project?.kind ?? "");
  const [stage, setStage] = useState(project?.stage ?? "idea");
  const needsWebsite = stage !== "idea" && stage !== "building";
  const [images, setImages] = useState<ImageDraft[]>(() => (project?.images ?? []).map((image) => ({ ...image, key: image.id })));
  const [processing, setProcessing] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const { tags, ...payload } = Object.fromEntries(formValues(event));
    if (pending || processing) return;
    const tagList = [...new Set(String(tags ?? "").split(/[,،]/).map((tag) => tag.trim()).filter(Boolean))];
    if (tagList.length > 8 || tagList.some((tag) => tag.length > 32)) {
      setFailure("Add up to eight technologies, each up to 32 characters.");
      return;
    }
    setPending(true);
    setFailure("");
    try {
      const saved = await api<Project>(project ? `/projects/${encodeURIComponent(project.slug)}` : "/projects", {
        method: project ? "PATCH" : "POST",
        body: JSON.stringify({ ...payload, kind: payload.kind || null, repositoryUrl: payload.repositoryUrl || null, tags: tagList,
          images: images.map((image) => "id" in image ? { id: image.id } : { data: image.data }) }),
      });
      router.push(`/projects/${encodeURIComponent(saved.slug)}`);
    } catch (error) {
      setFailure(errorMessage(error, "Could not save the project. Check your details and try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.form} ${styles.projectEditor}`}>
      <fieldset className={styles.editorSection}>
        <legend>List a product</legend>
        <label>Product name
          <input name="name" dir="auto" minLength={2} maxLength={80} defaultValue={project?.name} required />
        </label>
        <label>Short description
          <input name="tagline" dir="auto" minLength={5} maxLength={160} defaultValue={project?.tagline} required />
        </label>
        <label>About the product
          <textarea name="description" dir="auto" minLength={10} maxLength={4000} defaultValue={project?.description} required />
        </label>
      </fieldset>
      <ProjectImages images={images} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={pending} />
      <fieldset className={styles.editorSection}>
        <legend>Category and technologies</legend>
        <div className={styles.pair}>
          <label>Category
            <FilterSelect variant="field" label="Category" name="category" value={category} onChange={setCategory} required disabled={pending}
              options={[["", "Select a category"], ...Object.entries(categoryLabels)]} />
          </label>
          <label>Development stage
            <FilterSelect variant="field" label="Development stage" name="stage" value={stage} onChange={(value) => setStage(value as Project["stage"])} required disabled={pending}
              options={Object.entries(stageLabels)} />
          </label>
        </div>
        <label>Project type
          <FilterSelect variant="field" label="Project type" name="kind" value={kind} onChange={setKind} disabled={pending}
            options={[["", "Unspecified"], ...Object.entries(projectKindLabels)]} />
        </label>
        <label>Technologies
          <input name="tags" dir="auto" placeholder="React, TypeScript" defaultValue={project?.tags.join(", ")} aria-describedby="tags-hint" />
          <small id="tags-hint">Add up to eight technologies, separated by commas.</small>
        </label>
      </fieldset>
      <fieldset className={styles.editorSection}>
        <legend>Product links</legend>
        <label>Product link
          <input name="website" type="url" dir="ltr" placeholder="https://example.com" defaultValue={project?.website} required={needsWebsite} aria-describedby="product-link-hint" />
          <small id="product-link-hint">{needsWebsite ? "Add a link people can visit to try your product." : "Optional while you are exploring an idea or building. Add it when your product is ready to try."}</small>
        </label>
        <label>GitHub repository <small>Optional</small>
          <input name="repositoryUrl" type="url" dir="ltr" placeholder="https://github.com/owner/repository"
            defaultValue={project?.repositoryUrl ?? ""} />
        </label>
      </fieldset>
      {failure && <Status error>{failure}</Status>}
      <button className="button primary" type="submit" disabled={pending || processing}>{pending ? "Saving…" : project ? "Save changes" : "Publish product"}</button>
    </form>
  );
}

function EditProject({ slug, maker }: { slug: string; maker: Maker }) {
  const project = useResource<Project>(`/projects/${encodeURIComponent(slug)}`);
  if (project.error) return <Status error>This project is unavailable.</Status>;
  if (!project.data) return <Status>Loading project…</Status>;
  if (project.data.maker.handle !== maker.handle) return <Status error>Only the project owner can edit it.</Status>;
  return <ProjectFields key={slug} project={project.data} />;
}

export function Submit({ edit }: { edit: string }) {
  const session = useResource<Maker | null>("/auth/me");
  const destination = edit ? `/submit?edit=${encodeURIComponent(edit)}` : "/submit";
  return (
    <Page title={edit ? "Edit product" : "List a product"} description={edit ? undefined : "Share an idea, show what you are building, or launch a product."}>
      {edit && <Back href="/dashboard">Maker dashboard</Back>}
      {session.error ? <Status error>Could not load your account. Refresh the page.</Status> : session.data === undefined ? <Status>Checking your account…</Status> : session.data === null ? (
        <div className={styles.actions}>
          <Link href={`/login?next=${encodeURIComponent(destination)}`} className="button primary">Sign in</Link>
          <Link href={`/register?next=${encodeURIComponent(destination)}`} className="button">Sign up</Link>
        </div>
      ) : edit ? <EditProject slug={edit} maker={session.data} /> : <ProjectFields />}
    </Page>
  );
}

const prompts = [
  { icon: UserRoundPlus, question: "Who are you, and what are you building?", title: "Hi, I'm new here", body: "Who am I, and what am I working on?\nWho would I like to meet?" },
  { topic: "feedback", icon: Lightbulb, question: "What feedback would help your idea?", title: "I'd like feedback on my idea", body: "Who is this for, and what problem does it solve?\nWhat would I like feedback on?" },
] as const;

export function PostEditor({ kind, projectSlug, fixedProject = false, showPrompts = false, onPublish }: {
  kind: "discussion" | "help" | "update";
  projectSlug?: string;
  fixedProject?: boolean;
  showPrompts?: boolean;
  onPublish: (post: Post) => void;
}) {
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const lastPrompt = useRef<(typeof prompts)[number]>(undefined);
  const [topic, setTopic] = useState<PostTopic | "">("");

  function applyPrompt(prompt: (typeof prompts)[number]) {
    const title = titleField.current;
    const body = bodyField.current;
    if (!title || !body) return;
    if (!title.value.trim() || title.value === lastPrompt.current?.title) title.value = prompt.title;
    if (!body.value.trim() || body.value === lastPrompt.current?.body) body.value = prompt.body;
    lastPrompt.current = prompt;
    setTopic("topic" in prompt ? prompt.topic : "");
    body.focus();
    body.setSelectionRange(body.value.length, body.value.length);
  }

  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [notice, setNotice] = useState("");
  const chooseProject = !fixedProject && (kind === "update" || !projectSlug);
  const dashboard = useResource<Project[]>(chooseProject ? (kind === "update" ? "/dashboard" : "/projects") : null);
  const [selected, setSelected] = useState(projectSlug ?? "");
  const selectedProject = dashboard.data?.some((project) => project.slug === selected) ? selected : "";
  const heading = kind === "help" ? "Post request" : kind === "update" ? "Post update" : projectSlug ? "Post feedback" : "Start a discussion";

  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const payload = Object.fromEntries(formValues(event));
    if (!payload.projectSlug) delete payload.projectSlug;
    if (!payload.topic) delete payload.topic;
    setPending(true);
    setFailure("");
    setNotice("");
    try {
      const post = await api<Post>("/posts", {
        method: "POST",
        body: JSON.stringify({ kind, ...payload, ...(projectSlug && (fixedProject || kind === "discussion") ? { projectSlug } : {}) }),
      });
      form.reset();
      setSelected(projectSlug ?? "");
      setTopic("");
      onPublish(post);
      setNotice(kind === "discussion" && projectSlug ? "Your feedback is live." : "Your post is live.");
    } catch (error) {
      setFailure(errorMessage(error, "Could not publish your post. Try again."));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.panel} ${styles.form}`}>
      <h2>{heading}</h2>
      {showPrompts && <div className={styles.discussionPrompts} role="group" aria-label="Discussion prompts">
        {prompts.map((prompt) => <button key={prompt.question} type="button" onClick={() => applyPrompt(prompt)}>
          <prompt.icon size={20} aria-hidden /><span>{prompt.question}</span>
        </button>)}
      </div>}
      {showPrompts && <label>Post type
        <FilterSelect variant="field" label="Post type" name="topic" value={topic} onChange={(value) => setTopic(value as PostTopic | "")} disabled={pending}
          options={[["", "General discussion"], ...Object.entries(postTopicLabels)]} />
      </label>}
      {chooseProject && (
        <label>{showPrompts ? "Related project (optional)" : "Project"}
          <FilterSelect variant="field" label={showPrompts ? "Related project (optional)" : "Project"} name="projectSlug" value={selectedProject} onChange={setSelected}
            required={kind === "update"} disabled={pending || !dashboard.data || !dashboard.data.length}
            options={[["", kind === "update" ? "Select a project" : "No project"], ...(dashboard.data ?? []).map((project) => [project.slug, project.name] as const)]} />
          {dashboard.error ? <small>Could not load projects.</small> : !dashboard.data ? <small>Loading projects…</small> : !dashboard.data.length && <small><Link className={styles.textLink} href="/submit">Publish a project first.</Link></small>}
        </label>
      )}
      <label>Title
        <input ref={titleField} name="title" dir="auto" minLength={4} maxLength={140} required />
      </label>
      <label>{kind === "help" ? "What help do you need?" : "Body"}
        <textarea ref={bodyField} name="body" dir="auto" minLength={8} maxLength={4000} required />
      </label>
      {failure && <Status error>{failure}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button type="submit" className="button primary" disabled={pending || (kind === "update" && chooseProject && !dashboard.data?.length)}>{pending ? "Publishing…" : heading}</button>
    </form>
  );
}
