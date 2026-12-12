"use client";

import { useTranslator } from "../ui/locale-provider";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, Code2, Eye, EyeOff, FileText, Lightbulb, Link2, MailCheck, Sparkles, UserRoundPlus, Wallet } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { projectOwners, postTopicLabels, stageLabels, type ProjectAiTool, type Maker, type Post, type PostTopic, type Project } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { ProjectSetupEditor } from "./ai-stack";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";
import authStyles from "./auth-form.module.css";
import estimatesStyles from "./project-estimates.module.css";
import { EstimateFields, estimateCurrencies, estimateDrafts } from "./project-estimates";
import { ProjectImages, type ImageDraft } from "./project-images";
import { ProjectOwnerPicker } from "./project-owner-picker";
import { TechnologyPicker } from "./technology-picker";
import { ProjectLinksEditor } from "./project-links";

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

export function AuthForm({ register, next, embedded, oauthError }: { register?: boolean; next: string; embedded?: boolean; oauthError?: string }) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [verificationStep, setVerificationStep] = useState(false);
  const [verificationEmail, setVerificationEmail] = useState("");
  const [draft, setDraft] = useState({ name: "", handle: "", email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  const title = register ? t("Sign up") : t("Sign in");
  const providers = useResource<{ google: boolean; github: boolean }>("/auth/providers");

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setTimeout(() => setResendSeconds((remaining) => Math.max(0, remaining - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  function finishSignIn() {
    window.dispatchEvent(new CustomEvent("vhouse:session"));
    const destination = safeDestination(next);
    if (destination.startsWith("/api/oauth/interaction/")) {
      window.location.replace(destination);
      return;
    }
    router.replace(destination);
    router.refresh();
  }

  async function resendCode() {
    if (resendSeconds > 0 || pending) return;
    setPending(true);
    setFailure("");
    try {
      await api("/auth/register/resend", {
        method: "POST",
        body: JSON.stringify({ email: verificationEmail }),
      });
      setResendSeconds(60);
    } catch (error) {
      setFailure(errorMessage(error, t("Could not send the verification code. Try again.")));
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setPending(true);
    setFailure("");
    try {
      if (register && !verificationStep) {
        const details = Object.fromEntries(values);
        await api("/auth/register", { method: "POST", body: JSON.stringify(details) });
        const saved = {
          name: String(details.name ?? ""),
          handle: String(details.handle ?? ""),
          email: String(details.email ?? ""),
          password: String(details.password ?? ""),
        };
        setDraft(saved);
        setVerificationEmail(saved.email);
        setVerificationStep(true);
        setResendSeconds(60);
      } else if (register) {
        await api("/auth/register/verify", {
          method: "POST",
          body: JSON.stringify({ email: verificationEmail, code: values.get("code") }),
        });
        finishSignIn();
      } else {
        await api("/auth/login", {
          method: "POST",
          body: JSON.stringify(Object.fromEntries(values)),
        });
        finishSignIn();
      }
    } catch (error) {
      const fallback = register
        ? verificationStep ? t("The verification code is incorrect or has expired.") : t("Could not create your account. Check your details and try again.")
        : t("Could not sign in. Check your email and password.");
      setFailure(errorMessage(error, fallback));
    } finally {
      setPending(false);
    }
  }

  function startOAuth(provider: "google" | "github") {
    const query = new URLSearchParams({ screen: register ? "register" : "login", next: safeDestination(next) });
    window.location.assign("/api/auth/oauth/" + provider + "?" + query.toString());
  }

  const oauthFailure = oauthError
    ? t(({ provider_unavailable: "Social sign-in is not configured yet.", provider_cancelled: "Sign-in was cancelled.", email_conflict: "This email belongs to an existing account. Sign in with your current method.", oauth_failed: "Could not sign in with that provider. Try again." } as Record<string, string>)[oauthError] ?? "Could not sign in with that provider. Try again.")
    : "";

  const content = (
    <>
      {!verificationStep && (
        <div className={authStyles.socialMethods}>
          <div className={authStyles.socialButtons}>
            <button
              className={authStyles.socialButton}
              type="button"
              disabled={pending || !providers.data?.google}
              onClick={() => startOAuth("google")}
              title={providers.data && !providers.data.google ? t("Google sign-in is not configured.") : undefined}
            >
              <GoogleMark />
              <span>{t("Continue with Google")}</span>
            </button>
            <button
              className={authStyles.socialButton}
              type="button"
              disabled={pending || !providers.data?.github}
              onClick={() => startOAuth("github")}
              title={providers.data && !providers.data.github ? t("GitHub sign-in is not configured.") : undefined}
            >
              <GitHubMark />
              <span>{t("Continue with GitHub")}</span>
            </button>
          </div>
          {oauthFailure && <Status error>{oauthFailure}</Status>}
          <div className={authStyles.socialDivider}><span>{t("or")}</span></div>
        </div>
      )}
      <form className={styles.form} method="post" onSubmit={submit}>
        {register && !verificationStep && (
          <>
            <label>{t("Name")}
              <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required defaultValue={register ? draft.name : undefined} />
            </label>
            <label>{t("Username")}
              <input name="handle" autoComplete="username" dir="ltr" autoCapitalize="none" spellCheck={false} pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required aria-describedby="handle-hint" defaultValue={register ? draft.handle : undefined} />
              <small id="handle-hint">{t("3–32 letters, numbers, hyphens, or underscores")}</small>
            </label>
          </>
        )}
        {register && verificationStep ? (
          <>
            <div className={authStyles.verificationHeader}>
              <span className={authStyles.verificationIcon} aria-hidden><MailCheck size={21} /></span>
              <div>
                <h2 className={authStyles.verificationTitle}>{t("Check your email")}</h2>
                <p className={authStyles.verificationCopy}>{t("Enter the 6-digit code sent to {email}.", { email: verificationEmail })}</p>
              </div>
            </div>
            <label>{t("Verification code")}
              <input
                className={authStyles.codeInput}
                name="code"
                type="text"
                dir="ltr"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                minLength={6}
                maxLength={6}
                required
                autoFocus
                aria-describedby="code-hint"
                onInput={(event) => {
                  const input = event.currentTarget;
                  const digits = input.value.replace(/\D/g, "").slice(0, 6);
                  if (input.value !== digits) input.value = digits;
                }}
              />
              <small id="code-hint" className={authStyles.codeHint}>{t("The code expires in 10 minutes. Check your spam folder if it does not arrive.")}</small>
            </label>
            <div className={authStyles.verifyActions}>
              <button className={authStyles.textButton} type="button" onClick={() => { setVerificationStep(false); setFailure(""); }}>{t("Change email")}</button>
              <button className={authStyles.textButton} type="button" onClick={resendCode} disabled={pending || resendSeconds > 0}>
                {resendSeconds > 0 ? t("Resend code in {seconds}s", { seconds: resendSeconds }) : t("Resend code")}
              </button>
            </div>
          </>
        ) : (
          <>
            <label>{t("Email")}
              <input name="email" type="email" dir="ltr" autoComplete={register ? "email" : "username"} autoCapitalize="none" spellCheck={false} required defaultValue={register ? draft.email : undefined} />
            </label>
            <div className={authStyles.field}>
              <label htmlFor="auth-password">{t("Password")}</label>
              <span className={authStyles.passwordField}>
                <input
                  id="auth-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  dir="ltr"
                  autoComplete={register ? "new-password" : "current-password"}
                  minLength={register ? 8 : undefined}
                  maxLength={128}
                  required
                  defaultValue={register ? draft.password : undefined}
                />
                <button
                  className={authStyles.passwordToggle}
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? t("Hide password") : t("Show password")}
                  aria-pressed={showPassword}
                >
                  {showPassword ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
                </button>
              </span>
              {register && <small>{t("At least 8 characters")}</small>}
            </div>
          </>
        )}
        {failure && <Status error>{failure}</Status>}
        <button className="button primary" type="submit" disabled={pending}>{pending ? t("Please wait…") : register && verificationStep ? t("Verify email") : title}</button>
      </form>
      <p>{t(register ? "Already have an account?" : "New to vhouse?")}{" "}<Link className={styles.textLink} href={`${register ? "/login" : "/register"}${suffix}`}>{register ? t("Sign in") : t("Sign up")}</Link></p>
    </>
  );

  return embedded ? content : <Page title={title}>{content}</Page>;
}

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3h3.86c2.26-2.09 3.56-5.17 3.56-8.87Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.29a7.2 7.2 0 0 1 0-4.58V6.62H1.29a12 12 0 0 0 0 10.76l3.98-3.09Z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.09C6.22 6.86 8.87 4.75 12 4.75Z" />
    </svg>
  );
}

function GitHubMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  );
}

export type SharedProject = { name?: string; tagline?: string; website?: string };

function ProjectFields({ project, shared, currentHandle, manageOwners = true }: { project?: Project; shared?: SharedProject; currentHandle: string; manageOwners?: boolean }) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [businessModel, setBusinessModel] = useState(project?.businessModel ?? "free");
  const [currency, setCurrency] = useState(project?.revenueCurrency ?? "USD");
  const [estimates, setEstimates] = useState(() => estimateDrafts(project?.monthlyEstimates));
  const [technologies, setTechnologies] = useState(project?.tags ?? []);
  const [stage, setStage] = useState(project?.stage ?? "idea");
  const needsWebsite = stage !== "idea" && stage !== "building";
  const [images, setImages] = useState<ImageDraft[]>(() => (project?.images ?? []).map((image) => ({ ...image, key: image.id })));
  const [processing, setProcessing] = useState(false);
  const [coOwners, setCoOwners] = useState<Maker[]>(() => project ? projectOwners(project).filter(({ handle }) => handle !== project.maker.handle) : []);
  const [aiStack, setAiStack] = useState<ProjectAiTool[]>(project?.aiStack ?? []);
  const [links, setLinks] = useState(project?.links ?? []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const { monthlyRevenue, ...payload } = Object.fromEntries(formValues(event));
    if (pending || processing || !images.some(({ kind }) => kind !== "icon")) return;
    if (estimates.some(({ users, revenue }) => !users && !revenue)) {
      setFailure(t("Enter estimated users or revenue for each month, or remove the empty month."));
      return;
    }
    if (estimates.some(({ month }) => !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month))) {
      setFailure(t("Enter each month in YYYY-MM format."));
      return;
    }
    if (new Set(estimates.map(({ month }) => month)).size !== estimates.length) {
      setFailure(t("Use each month once."));
      return;
    }
    const coOwnerHandles = manageOwners ? coOwners.map(({ handle }) => handle) : undefined;
    setPending(true);
    setFailure("");
    try {
      const saved = await api<Project>(project ? `/projects/${encodeURIComponent(project.slug)}` : "/projects", {
        method: project ? "PATCH" : "POST",
        body: JSON.stringify({
          ...payload, coOwnerHandles, category: project?.category ?? "other", kind: project?.kind ?? null,
          businessCategory: project?.businessCategory ?? "software", repositoryUrl: payload.repositoryUrl || null,
          monthlyRevenue: monthlyRevenue == null ? undefined : monthlyRevenue === "" ? null : Number(monthlyRevenue),
          monthlyEstimates: estimates.map(({ month, users, revenue, currency }) => ({
            month, users: users === "" ? null : Number(users), revenue: revenue === "" ? null : Number(revenue), currency,
          })),
          tags: technologies, aiStack, links,
          images: images.map((image) => "id" in image ? { id: image.id, kind: image.kind } : { data: image.data, kind: image.kind }),
        }),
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
      <div className={styles.editorColumn}>
        <fieldset className={styles.editorSection}>
          <legend><span><FileText size={17} aria-hidden />{t("Product details")}</span></legend>
          <label>{t("Product name")}
            <input name="name" dir="auto" minLength={2} maxLength={80} defaultValue={project?.name ?? shared?.name} required />
          </label>
          <label>{t("Short description")}
            <input name="tagline" dir="auto" minLength={5} maxLength={160} defaultValue={project?.tagline ?? shared?.tagline} required />
          </label>
          <label>{t("About the product")}
            <textarea name="description" dir="auto" minLength={10} maxLength={4000} defaultValue={project?.description} required />
          </label>
        </fieldset>
        <ProjectImages images={images} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={pending} />
        <fieldset className={styles.editorSection}>
          <legend><span><Link2 size={17} aria-hidden />{t("Product links")}</span></legend>
          <label>{t("Development stage")}
            <FilterSelect variant="field" label={t("Development stage")} name="stage" value={stage} onChange={(value) => setStage(value as Project["stage"])} required disabled={pending}
              options={Object.entries(stageLabels).map(([key, text]) => [key, t(text)] as const)} />
          </label>
          <label>{t("Product link")}
            <input name="website" type="url" dir="ltr" placeholder="https://example.com" defaultValue={project?.website ?? shared?.website} required={needsWebsite} aria-describedby="product-link-hint" />
            <small id="product-link-hint">{needsWebsite ? t("Add a link people can visit to try your product.") : t("Optional while you are exploring an idea or building. Add it when your product is ready to try.")}</small>
          </label>
          <label>{t("GitHub repository")} <small>{t("Optional")}</small>
            <input name="repositoryUrl" type="url" dir="ltr" placeholder="https://github.com/owner/repository"
              defaultValue={project?.repositoryUrl ?? ""} />
          </label>
          <ProjectLinksEditor initial={project?.links ?? []} onChange={setLinks} disabled={pending} />
        </fieldset>
      </div>
      <div className={styles.editorColumn}>
        <fieldset className={styles.editorSection} data-tone="technology">
          <legend><span><Code2 size={17} aria-hidden />{t("Technology stack")}</span></legend>
          <TechnologyPicker value={technologies} onChange={setTechnologies} disabled={pending} />
        </fieldset>
        <fieldset className={styles.editorSection} disabled={pending}>
          <legend><span><Sparkles size={17} aria-hidden />{t("AI setup")} · {t("Optional")}</span></legend>
          <ProjectSetupEditor value={aiStack} onChange={setAiStack} disabled={pending} />
        </fieldset>
        <fieldset className={styles.editorSection} data-tone="business" disabled={pending}>
          <legend><span><Wallet size={17} aria-hidden />{t("Business details")}</span></legend>
          <label>{t("Business model")}<FilterSelect label={t("Business model")} variant="field" name="businessModel" value={businessModel} onChange={setBusinessModel} disabled={pending}
            options={[["free",t("Free")],["advertising",t("Advertising")],["affiliate",t("Affiliate / commission")],["transactional",t("Transactional")],["subscription",t("Subscription")]]} /></label>
          <EstimateFields value={estimates} onChange={setEstimates} disabled={pending} />
          {project?.monthlyRevenue != null && <details className={estimatesStyles.legacy}>
            <summary>{t("Older revenue entry")}<ChevronDown size={17} aria-hidden /></summary>
            <div>
              <label>{t("Monthly revenue (self-reported)")}<input type="number" name="monthlyRevenue" min="0" max="2000000000" step="1" defaultValue={project.monthlyRevenue} /></label>
              <label>{t("Currency")}<FilterSelect label={t("Currency")} variant="field" name="revenueCurrency" value={currency}
                onChange={setCurrency} disabled={pending} options={estimateCurrencies} /></label>
            </div>
          </details>}
        </fieldset>
        {manageOwners && <fieldset className={styles.editorSection}>
          <legend><span><UserRoundPlus size={17} aria-hidden />{t("Project owners")}</span></legend>
          <ProjectOwnerPicker primaryHandle={project?.maker.handle ?? currentHandle} selected={coOwners} onChange={setCoOwners} disabled={pending} />
        </fieldset>}
      </div>
      {failure && <Status error>{failure}</Status>}
      <button className="button primary" type="submit" disabled={pending || processing || !images.some(({ kind }) => kind !== "icon")}>{pending ? t("Saving…") : project ? t("Save changes") : t("Publish product")}</button>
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

export function Submit({ edit, shared }: { edit: string; shared?: SharedProject }) {
  const t = useTranslator();
  const session = useResource<Maker | null>("/auth/me");
  const destination = edit ? `/submit?edit=${encodeURIComponent(edit)}` : "/submit";
  return (
    <Page wide agentTask={edit ? "project_update" : "project"} title={edit ? t("Edit product") : t("List a product")} description={edit ? undefined : t("Share an idea, show what you are building, or launch a product.")}>
      {edit && <Back href="/profile">{t("Back to profile")}</Back>}
      {session.error ? <Status error>{t("Could not load your account. Refresh the page.")}</Status> : session.data === undefined ? <Status>{t("Checking your account…")}</Status> : session.data === null ? (
        <div className={styles.actions}>
          <Link href={`/login?next=${encodeURIComponent(destination)}`} className="button primary">{t("Sign in")}</Link>
          <Link href={`/register?next=${encodeURIComponent(destination)}`} className="button">{t("Sign up")}</Link>
        </div>
      ) : edit ? <EditProject slug={edit} maker={session.data} /> : <ProjectFields shared={shared} currentHandle={session.data.handle} />}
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
  const projectComment = kind === "discussion" && fixedProject;
  const heading = kind === "help" ? t("Post request") : kind === "update" ? t("Post update") :
    projectComment ? t("Post comment") : projectSlug ? t("Post feedback") : t("Start a discussion");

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
      setNotice(projectComment ? t("Your comment is live.") :
        kind === "discussion" && projectSlug ? t("Your feedback is live.") : t("Your post is live."));
    } catch (error) {
      setFailure(errorMessage(error, t("Could not publish your post. Try again.")));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.panel} ${styles.form}`}>
      {!projectComment && <h2>{heading}</h2>}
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
      <label>{kind === "help" ? t("What help do you need?") : projectComment ? t("Your comment") : t("Body")}
        <textarea ref={bodyField} name="body" dir="auto" minLength={8} maxLength={4000} required />
      </label>
      {failure && <Status error>{failure}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button type="submit" className="button primary" disabled={pending || (kind === "update" && chooseProject && !dashboard.data?.length)}>{pending ? t("Publishing…") : heading}</button>
    </form>
  );
}
