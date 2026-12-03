"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { Lightbulb, UserRoundPlus } from "lucide-react";
import { api } from "../../lib/api";
import { categoryLabels, projectKindLabels, stageLabels, type Maker, type Post, type Project } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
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
  return error instanceof Error && /[\u0600-\u06ff]/.test(error.message) ? error.message : fallback;
}

export function AuthForm({ register, next, embedded }: { register?: boolean; next: string; embedded?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const suffix = next ? `?next=${encodeURIComponent(next)}` : "";
  const title = register ? "ثبت‌نام" : "ورود";

  async function submit(event: FormEvent<HTMLFormElement>) {
    const values = formValues(event);
    setPending(true);
    setFailure("");
    try {
      await api(register ? "/auth/register" : "/auth/login", {
        method: "POST",
        body: JSON.stringify(Object.fromEntries(values)),
      });
      window.dispatchEvent(new CustomEvent("shipir:session"));
      router.replace(safeDestination(next));
      router.refresh();
    } catch (error) {
      setFailure(errorMessage(error, register ? "حساب ساخته نشد. اطلاعات رو بررسی کن و دوباره امتحان کن." : "ورود انجام نشد. ایمیل و رمز رو بررسی کن."));
    } finally {
      setPending(false);
    }
  }

  const content = (
    <>
      <form className={styles.form} method="post" onSubmit={submit}>
        {register && (
          <>
            <label>نام
              <input name="name" autoComplete="name" dir="auto" minLength={2} maxLength={80} required />
            </label>
            <label>نام کاربری
              <input name="handle" autoComplete="username" dir="ltr" pattern="[a-zA-Z0-9_\-]{3,32}" minLength={3} maxLength={32} required aria-describedby="handle-hint" />
              <small id="handle-hint">۳ تا ۳۲ کاراکتر از حروف انگلیسی، عدد، خط تیره یا زیرخط</small>
            </label>
          </>
        )}
        <label>ایمیل
          <input name="email" type="email" dir="ltr" autoComplete={register ? "email" : "username"} required />
        </label>
        <label>رمز عبور
          <input name="password" type="password" dir="ltr" autoComplete={register ? "new-password" : "current-password"} minLength={register ? 8 : undefined} maxLength={128} required />
          {register && <small>حداقل ۸ کاراکتر</small>}
        </label>
        {failure && <Status error>{failure}</Status>}
        <button className="button primary" type="submit" disabled={pending}>{pending ? "لطفاً صبر کن…" : title}</button>
      </form>
      <p>{register ? "حساب داری؟ " : "حساب نداری؟ "}<Link className={styles.textLink} href={`${register ? "/login" : "/register"}${suffix}`}>{register ? "وارد شو" : "ثبت‌نام کن"}</Link></p>
    </>
  );

  return embedded ? content : <Page title={title}>{content}</Page>;
}

function ProjectFields({ project }: { project?: Project }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const [images, setImages] = useState<ImageDraft[]>(() => (project?.images ?? []).map((image) => ({ ...image, key: image.id })));
  const [processing, setProcessing] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    const { tags, ...payload } = Object.fromEntries(formValues(event));
    if (pending || processing) return;
    const tagList = [...new Set(String(tags ?? "").split(/[,،]/).map((tag) => tag.trim()).filter(Boolean))];
    if (tagList.length > 8 || tagList.some((tag) => tag.length > 32)) {
      setFailure("حداکثر ۸ فناوری بنویس و نام هر کدوم رو تا ۳۲ کاراکتر نگه دار.");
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
      setFailure(errorMessage(error, "پروژه ذخیره نشد. اطلاعات رو بررسی کن و دوباره امتحان کن."));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.form} ${styles.projectEditor}`}>
      <fieldset className={styles.editorSection}>
        <legend>معرفی محصول</legend>
        <label>نام محصول
          <input name="name" dir="auto" minLength={2} maxLength={80} defaultValue={project?.name} required />
        </label>
        <label>معرفی کوتاه
          <input name="tagline" dir="auto" minLength={5} maxLength={160} defaultValue={project?.tagline} required />
        </label>
        <label>درباره محصول
          <textarea name="description" dir="auto" minLength={10} maxLength={4000} defaultValue={project?.description} required />
        </label>
      </fieldset>
      <ProjectImages images={images} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={pending} />
      <fieldset className={styles.editorSection}>
        <legend>دسته‌بندی و فناوری</legend>
        <div className={styles.pair}>
          <label>دسته‌بندی
            <select name="category" defaultValue={project?.category ?? ""} required>
              <option value="" disabled>انتخاب دسته</option>
              {Object.entries(categoryLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label>مرحله توسعه
            <select name="stage" defaultValue={project?.stage ?? "idea"} required>
              {Object.entries(stageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
        <label>نوع پروژه
          <select name="kind" defaultValue={project?.kind ?? ""}>
            <option value="">مشخص نشده</option>
            {Object.entries(projectKindLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <label>فناوری‌ها
          <input name="tags" dir="auto" placeholder="React, TypeScript" defaultValue={project?.tags.join(", ")} aria-describedby="tags-hint" />
          <small id="tags-hint">تا ۸ فناوری بنویس و با ویرگول از هم جدا کن.</small>
        </label>
      </fieldset>
      <fieldset className={styles.editorSection}>
        <legend>پیوندهای محصول</legend>
        <label>لینک محصول
          <input name="website" type="url" dir="ltr" placeholder="https://example.com" defaultValue={project?.website} required />
        </label>
        <label>مخزن GitHub <small>اختیاری</small>
          <input name="repositoryUrl" type="url" dir="ltr" placeholder="https://github.com/owner/repository"
            defaultValue={project?.repositoryUrl ?? ""} />
        </label>
      </fieldset>
      {failure && <Status error>{failure}</Status>}
      <button className="button primary" type="submit" disabled={pending || processing}>{pending ? "در حال ذخیره…" : project ? "ذخیره تغییرات" : "انتشار محصول"}</button>
    </form>
  );
}

function EditProject({ slug, maker }: { slug: string; maker: Maker }) {
  const project = useResource<Project>(`/projects/${encodeURIComponent(slug)}`);
  if (project.error) return <Status error>این پروژه در دسترس نیست.</Status>;
  if (!project.data) return <Status>در حال بارگیری پروژه…</Status>;
  if (project.data.maker.handle !== maker.handle) return <Status error>فقط سازندهٔ پروژه می‌تونه اون رو ویرایش کنه.</Status>;
  return <ProjectFields key={slug} project={project.data} />;
}

export function Submit({ edit }: { edit: string }) {
  const session = useResource<Maker | null>("/auth/me");
  const destination = edit ? `/submit?edit=${encodeURIComponent(edit)}` : "/submit";
  return (
    <Page title={edit ? "ویرایش محصول" : "معرفی محصول"} description={edit ? undefined : "به بقیه بگو چی ساختی و لینک محصولت رو به اشتراک بذار."}>
      {edit && <Back href="/dashboard">پنل سازنده</Back>}
      {session.error ? <Status error>دریافت حساب ممکن نبود. صفحه رو تازه کن.</Status> : session.data === undefined ? <Status>در حال بررسی حساب…</Status> : session.data === null ? (
        <div className={styles.actions}>
          <Link href={`/login?next=${encodeURIComponent(destination)}`} className="button primary">ورود</Link>
          <Link href={`/register?next=${encodeURIComponent(destination)}`} className="button">ثبت‌نام</Link>
        </div>
      ) : edit ? <EditProject slug={edit} maker={session.data} /> : <ProjectFields />}
    </Page>
  );
}

const prompts = [
  { icon: UserRoundPlus, question: "کی هستی و چی می‌سازی؟", title: "سلام، من تازه عضو شدم", body: "من کی‌ام و روی چی کار می‌کنم؟\nدنبال آشنایی با چه آدم‌هایی هستم؟" },
  { icon: Lightbulb, question: "برای ایده‌ات چه بازخوردی می‌خوای؟", title: "برای ایده‌ام بازخورد می‌خوام", body: "ایده‌ام برای چه کسی چه مشکلی رو حل می‌کنه؟\nدوست دارم درباره کدوم بخش نظر بگیرم؟" },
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

  function applyPrompt(prompt: (typeof prompts)[number]) {
    const title = titleField.current;
    const body = bodyField.current;
    if (!title || !body) return;
    if (!title.value.trim() || title.value === lastPrompt.current?.title) title.value = prompt.title;
    if (!body.value.trim() || body.value === lastPrompt.current?.body) body.value = prompt.body;
    lastPrompt.current = prompt;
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
  const heading = kind === "help" ? "ثبت درخواست" : kind === "update" ? "ثبت پیشرفت" : projectSlug ? "ثبت بازخورد" : "شروع گفتگو";

  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const payload = Object.fromEntries(formValues(event));
    if (!payload.projectSlug) delete payload.projectSlug;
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
      onPublish(post);
      setNotice(kind === "discussion" && projectSlug ? "بازخوردت منتشر شد." : "نوشته‌ات منتشر شد.");
    } catch (error) {
      setFailure(errorMessage(error, "نوشته منتشر نشد. دوباره امتحان کن."));
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={submit} className={`${styles.panel} ${styles.form}`}>
      <h2>{heading}</h2>
      {showPrompts && <div className={styles.discussionPrompts} role="group" aria-label="پیشنهاد برای شروع گفتگو">
        {prompts.map((prompt) => <button key={prompt.question} type="button" onClick={() => applyPrompt(prompt)}>
          <prompt.icon size={20} aria-hidden /><span>{prompt.question}</span>
        </button>)}
      </div>}
      {chooseProject && (
        <label>پروژه
          <select name="projectSlug" value={selectedProject} onChange={(event) => setSelected(event.target.value)} required={kind === "update"}>
            <option value="" disabled={kind === "update"}>{kind === "update" ? "انتخاب پروژه" : "بدون پروژه"}</option>
            {dashboard.data?.map((project) => <option key={project.slug} value={project.slug}>{project.name}</option>)}
          </select>
          {dashboard.error ? <small>دریافت پروژه‌ها ممکن نبود.</small> : !dashboard.data ? <small>در حال بارگیری پروژه‌ها…</small> : !dashboard.data.length && <small><Link className={styles.textLink} href="/submit">اول یک پروژه معرفی کن.</Link></small>}
        </label>
      )}
      <label>عنوان
        <input ref={titleField} name="title" dir="auto" minLength={4} maxLength={140} required />
      </label>
      <label>{kind === "help" ? "چه کمکی لازم داری؟" : "متن"}
        <textarea ref={bodyField} name="body" dir="auto" minLength={8} maxLength={4000} required />
      </label>
      {failure && <Status error>{failure}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button type="submit" className="button primary" disabled={pending || (kind === "update" && chooseProject && !dashboard.data?.length)}>{pending ? "در حال انتشار…" : heading}</button>
    </form>
  );
}
