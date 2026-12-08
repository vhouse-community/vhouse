"use client";

import { useTranslator } from "../ui/locale-provider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Lightbulb, UserRoundPlus } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { projectOwners, postTopicLabels, stageLabels, type AiTool, type Maker, type Post, type PostTopic, type Project } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { AiStackPicker } from "./ai-stack";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";
import { ProjectImages, type ImageDraft } from "./project-images";
import { ProjectOwnerPicker } from "./project-owner-picker";

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function safeDestination(value: string) {
  // Forward only to destinations within this app.
  return /^\/(?![\/\\])/.test(value) && !value.includes("\\") && !/[\u0000-\u001f\u007f]/.test(value)
    ? value
    : "/profile";
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export function AuthForm({ register, next, embedded }: { register?: boolean; next: string; embedded?: boolean }) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  const title = register ? t("Sign up") : t("Sign in");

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
      setFailure(errorMessage(error, register ? t("Could not create your account. Check your details and try again.") : t("Could not sign in. Check your email and password.")));
    } finally {
      setPending(false);
    }
  }

  const content = (
    <>
      <form className={styles.form} method="post" onSubmit={submit}>
        {register && (
          <>
            <label>{t("Name")}
              <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required />
            </label>
            <label>{t("Username")}
              <input name="handle" autoComplete="username" dir="ltr" pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required aria-describedby="handle-hint" />
              <small id="handle-hint">{t("3–32 letters, numbers, hyphens, or underscores")}</small>
            </label>
          </>
        )}
        <label>{t("Email")}
          <input name="email" type="email" dir="ltr" autoComplete={register ? "email" : "username"} required />
        </label>
        <label>{t("Password")}
          <input name="password" type="password" dir="ltr" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} maxLength={128} required />
          {register && <small>{t("At least 8 characters")}</small>}
        </label>
        {failure && <Status error>{failure}</Status>}
        <button className="button primary" type="submit" disabled={pending}>{pending ? t("Please wait…") : title}</button>
      </form>
      <p>{t(register ? "Already have an account?" : "New to vhouse?")}{" "}<Link className={styles.textLink} href={`${register ? "/login" : "/register"}${suffix}`}>{register ? t("Sign in") : t("Sign up")}</Link></p>
    </>
  );

  return embedded ? content : <Page title={title}>{content}</Page>;
}

function ProjectFields({ project, currentHandle, manageOwners = true }: { project?: Project; currentHandle: string; manageOwners?: boolean }) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [businessModel, setBusinessModel] = useState(project?.businessModel ?? "free");
  const [currency, setCurrency] = useState(project?.revenueCurrency ?? "USD");
  const [stage, setStage] = useState(project?.stage ?? "idea");
  const needsWebsite = stage !== "idea" && stage !== "building";
  const [images, setImages] = useState<ImageDraft[]>(() => (project?.images ?? []).map((image) => ({ ...image, key: image.id })));
  const [processing, setProcessing] = useState(false);
  const [coOwners, setCoOwners] = useState<Maker[]>(() => project ? projectOwners(project).filter(({ handle }) => handle !== project.maker.handle) : []);
  const [aiStack, setAiStack] = useState<AiTool[]>(project?.aiStack ?? []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const { tags, ...payload } = Object.fromEntries(formValues(event));
    if (pending || processing) return;
    const tagList = [...new Set(String(tags ?? "").split(/[,،]/).map((tag) => tag.trim()).filter(Boolean))];
    if (tagList.length > 8 || tagList.some((tag) => tag.length > 32)) {
      setFailure(t("Add up to eight technologies, each up to 32 characters."));
      return;
    }
    const coOwnerHandles = manageOwners ? coOwners.map(({ handle }) => handle) : undefined;
    setPending(true);
    setFailure("");
    try {
      const saved = await api<Project>(project ? `/projects/${encodeURIComponent(project.slug)}` : "/projects", {
        method: project ? "PATCH" : "POST",
        body: JSON.stringify({ ...payload, coOwnerHandles, monthlyRevenue: payload.monthlyRevenue === "" ? null : Number(payload.monthlyRevenue), category: project?.category ?? "other", kind: project?.kind ?? null, businessCategory: project?.businessCategory ?? "software", repositoryUrl: payload.repositoryUrl || null, tags: tagList, aiStack,
          images: images.map((image) => "id" in image ? { id: image.id } : { data: image.data }) }),
      });
      router.push(`/projects/${encodeURIComponent(saved.slug)}`);
    } catch (error) {
      setFailure(errorMessage(error, t("Could not save the project. Check your details and try again.")));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.form} ${styles.projectEditor}`}>
      <fieldset className={styles.editorSection}>
        <legend>{t("List a product")}</legend>
        <label>{t("Product name")}
          <input name="name" dir="auto" minLength={2} maxLength={80} defaultValue={project?.name} required />
        </label>
        <label>{t("Short description")}
          <input name="tagline" dir="auto" minLength={5} maxLength={160} defaultValue={project?.tagline} required />
        </label>
        <label>{t("About the product")}
          <textarea name="description" dir="auto" minLength={10} maxLength={4000} defaultValue={project?.description} required />
        </label>
      </fieldset>
      {manageOwners && <fieldset className={styles.editorSection}>
        <legend>{t("Project owners")}</legend>
        <ProjectOwnerPicker primaryHandle={project?.maker.handle ?? currentHandle} selected={coOwners} onChange={setCoOwners} disabled={pending} />
      </fieldset>}
      <fieldset className={styles.editorSection}>
        <legend>{t("Business details")}</legend>
        <label>{t("Business model")}<FilterSelect label={t("Business model")} variant="field" name="businessModel" value={businessModel} onChange={setBusinessModel} options={[["free",t("Free")],["advertising",t("Advertising")],["affiliate",t("Affiliate / commission")],["transactional",t("Transactional")],["subscription",t("Subscription")]]}/></label>
        <label>{t("Monthly revenue (self-reported)")}<input type="number" name="monthlyRevenue" min="0" max="2000000000" step="1" defaultValue={project?.monthlyRevenue ?? ""}/></label>
        <label>{t("Currency")}<FilterSelect label={t("Currency")} name="revenueCurrency" value={currency} onChange={setCurrency} options={[["USD","USD"],["IRR","IRR"],["EUR","EUR"]]}/></label>
        <small>{t("Revenue is self-reported and has not been independently verified. Leave blank if you prefer not to share.")}</small>
      </fieldset>
      <ProjectImages images={images} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={pending} />
      <fieldset className={styles.editorSection}>
        <legend>{t("Development and technologies")}</legend>
        <div>
          <label>{t("Development stage")}
            <FilterSelect variant="field" label={t("Development stage")} name="stage" value={stage} onChange={(value) => setStage(value as Project["stage"])} required disabled={pending}
              options={Object.entries(stageLabels).map(([key, text]) => [key, t(text)] as const)} />
          </label>
        </div>
        <label>{t("Technologies")}
          <input name="tags" dir="auto" placeholder="React, TypeScript" defaultValue={project?.tags.join(", ")} aria-describedby="tags-hint" />
          <small id="tags-hint">{t("Add up to eight technologies, separated by commas.")}</small>
        </label>
        <div className={styles.stackField}>
          <span id="project-ai-stack-label">{t("Built with")}</span>
          <AiStackPicker value={aiStack} onChange={setAiStack} describedBy="project-ai-stack-hint" disabled={pending} label={t("Built with")} />
          <small id="project-ai-stack-hint">{t("Models and agent harnesses that helped build this project. Pick from the catalog or add your own.")}</small>
        </div>
      </fieldset>
      <fieldset className={styles.editorSection}>
        <legend>{t("Product links")}</legend>
        <label>{t("Product link")}
          <input name="website" type="url" dir="ltr" placeholder="https://example.com" defaultValue={project?.website} required={needsWebsite} aria-describedby="product-link-hint" />
          <small id="product-link-hint">{needsWebsite ? t("Add a link people can visit to try your product.") : t("Optional while you are exploring an idea or building. Add it when your product is ready to try.")}</small>
        </label>
        <label>{t("GitHub repository")} <small>{t("Optional")}</small>
          <input name="repositoryUrl" type="url" dir="ltr" placeholder="https://github.com/owner/repository"
            defaultValue={project?.repositoryUrl ?? ""} />
        </label>
      </fieldset>
      {failure && <Status error>{failure}</Status>}
      <button className="button primary" type="submit" disabled={pending || processing}>{pending ? t("Saving…") : project ? t("Save changes") : t("Publish product")}</button>
    </form>
  );
}

function EditProject({ slug, maker }: { slug: string; maker: Maker }) {
  const t = useTranslator();
  const project = useResource<Project>(`/projects/${encodeURIComponent(slug)}`);
  if (project.error) return <Status error>{t("This project is unavailable.")}</Status>;
  if (!project.data) return <Status>{t("Loading project…")}</Status>;
  if (!projectOwners(project.data).some(({ handle }) => handle === maker.handle)) return <Status error>{t("Only project owners can edit this project.")}</Status>;
  return <ProjectFields key={slug} project={project.data} currentHandle={maker.handle} manageOwners={project.data.maker.handle === maker.handle} />;
}

export function Submit({ edit }: { edit: string }) {
  const t = useTranslator();
  const session = useResource<Maker | null>("/auth/me");
  const destination = edit ? `/submit?edit=${encodeURIComponent(edit)}` : "/submit";
  return (
    <Page narrow agentTask={edit ? "project_update" : "project"} title={edit ? t("Edit product") : t("List a product")} description={edit ? undefined : t("Share an idea, show what you are building, or launch a product.")}>
      {edit && <Back href="/profile">{t("Back to profile")}</Back>}
      {session.error ? <Status error>{t("Could not load your account. Refresh the page.")}</Status> : session.data === undefined ? <Status>{t("Checking your account…")}</Status> : session.data === null ? (
        <div className={styles.actions}>
          <Link href={`/login?next=${encodeURIComponent(destination)}`} className="button primary">{t("Sign in")}</Link>
          <Link href={`/register?next=${encodeURIComponent(destination)}`} className="button">{t("Sign up")}</Link>
        </div>
      ) : edit ? <EditProject slug={edit} maker={session.data} /> : <ProjectFields currentHandle={session.data.handle} />}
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
  const t = useTranslator();
  const titleField = useRef<HTMLInputElement>(null);
  const bodyField = useRef<HTMLTextAreaElement>(null);
  const lastPrompt = useRef<{ title: string; body: string }>(undefined);
  const [topic, setTopic] = useState<PostTopic | "">("");

  function applyPrompt(prompt: (typeof prompts)[number]) {
    const title = titleField.current;
    const body = bodyField.current;
    if (!title || !body) return;
    const translated = { title: t(prompt.title), body: t(prompt.body) };
    if (!title.value.trim() || title.value === lastPrompt.current?.title) title.value = translated.title;
    if (!body.value.trim() || body.value === lastPrompt.current?.body) body.value = translated.body;
    lastPrompt.current = translated;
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
  const heading = kind === "help" ? t("Post request") : kind === "update" ? t("Post update") : projectSlug ? t("Post feedback") : t("Start a discussion");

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
      setNotice(kind === "discussion" && projectSlug ? t("Your feedback is live.") : t("Your post is live."));
    } catch (error) {
      setFailure(errorMessage(error, t("Could not publish your post. Try again.")));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.panel} ${styles.form}`}>
      <h2>{heading}</h2>
      {showPrompts && <div className={styles.discussionPrompts} role="group" aria-label={t("Discussion prompts")}>
        {prompts.map((prompt) => <button key={prompt.question} type="button" onClick={() => applyPrompt(prompt)}>
          <prompt.icon size={20} aria-hidden /><span>{t(prompt.question)}</span>
        </button>)}
      </div>}
      {showPrompts && <label>{t("Post type")}
        <FilterSelect variant="field" label={t("Post type")} name="topic" value={topic} onChange={(value) => setTopic(value as PostTopic | "")} disabled={pending}
          options={[["", t("General discussion")], ...Object.entries(postTopicLabels).map(([key, text]) => [key, t(text)] as const)]} />
      </label>}
      {chooseProject && (
        <label>{showPrompts ? t("Related project (optional)") : t("Project")}
          <FilterSelect variant="field" label={showPrompts ? t("Related project (optional)") : t("Project")} name="projectSlug" value={selectedProject} onChange={setSelected}
            required={kind === "update"} disabled={pending || !dashboard.data || !dashboard.data.length}
            options={[["", kind === "update" ? t("Select a project") : t("No project")], ...(dashboard.data ?? []).map((project) => [project.slug, project.name] as const)]} />
          {dashboard.error ? <small>{t("Could not load projects.")}</small> : !dashboard.data ? <small>{t("Loading projects…")}</small> : !dashboard.data.length && <small><Link className={styles.textLink} href="/submit">{t("Publish a project first.")}</Link></small>}
        </label>
      )}
      <label>{t("Title")}
        <input ref={titleField} name="title" dir="auto" minLength={4} maxLength={140} required />
      </label>
      <label>{kind === "help" ? t("What help do you need?") : t("Body")}
        <textarea ref={bodyField} name="body" dir="auto" minLength={8} maxLength={4000} required />
      </label>
      {failure && <Status error>{failure}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button type="submit" className="button primary" disabled={pending || (kind === "update" && chooseProject && !dashboard.data?.length)}>{pending ? t("Publishing…") : heading}</button>
    </form>
  );
}
