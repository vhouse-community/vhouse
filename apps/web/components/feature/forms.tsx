"use client";

import { track } from "../../lib/product-events";

import { useLocale, useTranslator } from "../ui/locale-provider";
import { languageNames, type Locale } from "../../lib/locale";
import { detectProjectLanguage, projectLocales } from "../../lib/project-languages";
import Link from "../ui/locale-link";
import { useRouter } from "../../lib/locale-navigation";
import { Fragment, useEffect, useEffectEvent, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ChevronDown, Code2, FileText, Languages, Lightbulb, Link2, Sparkles, UserRoundPlus, Wallet } from "lucide-react";
import { api, ApiError } from "../../lib/api";
import { categoryLabels, projectKindLabels, projectOwners, postTopicLabels, stageLabels, type ProjectAiTool, type Maker, type Post, type PostTopic, type Project, type ProjectTranslation } from "../../lib/types";
import { Back, Page, Status, useResource } from "./shared";
import { ProjectSetupEditor } from "./ai-stack";
import { FilterSelect } from "../ui/select";
import styles from "./feature.module.css";
import estimatesStyles from "./project-estimates.module.css";
import { EstimateFields, estimateCurrencies, estimateDrafts } from "./project-estimates";
import { ProjectImages, type ImageDraft } from "./project-images";
import { ProjectOwnerPicker } from "./project-owner-picker";
import { TechnologyPicker } from "./technology-picker";
import { suggestDeployment } from "../../lib/deployment-suggestion";
import { ProjectLinksEditor } from "./project-links";
import { AgentHint } from "./agent-hint";
import { LaunchImport, type LaunchSuggestion } from "./launch-import";
import { clearProjectDraft, loadProjectDraft, saveDraftFields, saveDraftImages, type ProjectDraftFields, type StoredProject } from "./project-draft";

function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof ApiError ? error.message : fallback;
}

export type SharedProject = { name?: string; tagline?: string; website?: string };

type TranslationDraft = { name: string; tagline: string; description: string; tags: string; links: Record<string, string>; skills: Record<string, { name: string; notes: string }> };

const translationDraft = (text?: ProjectTranslation): TranslationDraft => ({
  name: text?.name ?? "", tagline: text?.tagline ?? "", description: text?.description ?? "", tags: text?.tags?.join(", ") ?? "",
  links: Object.fromEntries((text?.links ?? []).map(({ url, label }) => [url, label])),
  skills: Object.fromEntries((text?.skills ?? []).map(({ id, name = "", notes = "" }) => [id, { name, notes }])),
});

type KeptProject = StoredProject<ProjectDraftFields & { translations: Record<Locale, TranslationDraft>; estimates: ReturnType<typeof estimateDrafts>; cupAgreed?: boolean }>;

/** An empty field is sent as null, which leaves it to the automatic translator. */
function translationPayload(draft: TranslationDraft, links: { url: string }[], skills: ProjectAiTool[]): ProjectTranslation {
  const tags = draft.tags.split(/[,،]/).map((tag) => tag.trim()).filter(Boolean);
  const labels = links.flatMap(({ url }) => draft.links[url]?.trim() ? [{ url, label: draft.links[url].trim() }] : []);
  const skillTexts = skills.flatMap(({ id }) => {
    const name = draft.skills[id]?.name.trim(), notes = draft.skills[id]?.notes.trim();
    return name || notes ? [{ id, ...(name && { name }), ...(notes && { notes }) }] : [];
  });
  return {
    name: draft.name.trim() || null, tagline: draft.tagline.trim() || null, description: draft.description.trim() || null,
    tags: tags.length ? tags : null, links: labels.length ? labels : null,
    skills: skillTexts.length ? skillTexts : null,
  };
}

/** New projects start with the essentials. Everything else waits behind one optional section. */
function MoreDetails({ always, open, children }: { always: boolean; open: boolean; children: ReactNode }) {
  const t = useTranslator();
  const section = useRef<HTMLDetailsElement>(null);
  if (always) return <>{children}</>;
  return <details ref={section} className={styles.moreDetails} open={open || undefined}
    onInvalidCapture={() => { if (section.current) section.current.open = true; }}>
    <summary><span>{t("More details")} <small>{t("Optional")}</small></span><ChevronDown size={18} aria-hidden /></summary>
    <div>{children}</div>
  </details>;
}

function ProjectFields({ cup, project, shared, share = "", kept, loginHref = "/login", currentHandle, manageOwners = true, onClear }: {
  cup?: boolean;
  project?: Project;
  shared?: SharedProject;
  /** The shared values as a query string, to recognise the draft they started. */
  share?: string;
  /** A project kept on this device, usually from before signing in. */
  kept?: KeptProject | null;
  loginHref?: string;
  /** Empty for visitors. They can fill in everything and sign in to publish. */
  currentHandle?: string;
  manageOwners?: boolean;
  onClear?: () => void;
}) {
  const t = useTranslator();
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState("");
  const guest = !currentHandle;
  const draft = kept?.fields;
  const started = useRef(Boolean(draft));
  const [category, setCategory] = useState(draft?.category ?? project?.category ?? "other");
  const [kind, setKind] = useState<string>(draft?.kind ?? project?.kind ?? "");
  const [businessModel, setBusinessModel] = useState<string>(draft?.businessModel ?? project?.businessModel ?? "free");
  const [currency, setCurrency] = useState(project?.revenueCurrency ?? "USD");
  const [estimates, setEstimates] = useState(() => draft?.estimates.map((estimate, id) => ({ ...estimate, id })) ?? estimateDrafts(project?.monthlyEstimates));
  const [technologies, setTechnologies] = useState(draft?.technologies ?? project?.tags ?? []);
  const [stage, setStage] = useState(draft?.stage ?? project?.stage ?? "idea");
  const [name, setName] = useState(draft?.name ?? project?.name ?? shared?.name ?? "");
  const [website, setWebsite] = useState(draft?.website ?? project?.website ?? shared?.website ?? "");
  const [repositoryUrl, setRepositoryUrl] = useState(draft?.repositoryUrl ?? project?.repositoryUrl ?? "");
  const [deployAfterSave, setDeployAfterSave] = useState(draft?.deployAfterSave ?? false);
  const [images, setImages] = useState<ImageDraft[]>(() => kept?.images ?? (project?.images ?? []).map((image) => ({ ...image, key: image.id })));
  const [processing, setProcessing] = useState(false);
  const [coOwners, setCoOwners] = useState<Maker[]>(() => draft?.coOwners.filter(({ handle }) => handle !== currentHandle) ?? (project ? projectOwners(project).filter(({ handle }) => handle !== project.maker.handle) : []));
  const [aiStack, setAiStack] = useState<ProjectAiTool[]>(draft?.aiStack ?? project?.aiStack ?? []);
  const [links, setLinks] = useState(draft?.links ?? project?.links ?? []);
  const locale = useLocale();
  const [text, setText] = useState({ tagline: draft?.tagline ?? project?.tagline ?? shared?.tagline ?? "", description: draft?.description ?? project?.description ?? "" });
  const [translations, setTranslations] = useState(() => draft?.translations ?? Object.fromEntries(projectLocales.map((item) => [item, translationDraft(project?.translations?.[item])])) as Record<Locale, TranslationDraft>);
  const [languagesOpen, setLanguagesOpen] = useState(false);
  const entersCup = Boolean(cup) && !project;
  const [cupAgreed, setCupAgreed] = useState(draft?.cupAgreed ?? false);
  const [hasDetails] = useState(() => Boolean(draft && (draft.kind || draft.repositoryUrl || draft.technologies.length || draft.links.length || draft.aiStack.length
    || draft.estimates.length || draft.coOwners.length || draft.category !== "other" || draft.businessModel !== "free")));
  const textChanged = text.tagline !== project?.tagline || text.description !== project?.description;
  const language = (!textChanged && project?.language) || (detectProjectLanguage(text) ?? locale);
  const otherLocales = projectLocales.filter((item) => item !== language);
  const translate = (item: Locale, patch: Partial<TranslationDraft>) => setTranslations((current) => ({ ...current, [item]: { ...current[item], ...patch } }));
  const labelledLinks = links.filter(({ label }) => label);
  const skills = aiStack.filter((item) => item.kind === "skill" && item.name.trim());
  const offer = !cup && !project?.preview && suggestDeployment({ website, repositoryUrl, kind: project?.kind, stage, tags: technologies, links,
    images });
  const deploy = offer && deployAfterSave;
  const needsWebsite = !deploy && stage !== "idea" && stage !== "building";

  // Keep an unpublished project on this device from the first change, so any way of signing in leads back to it.
  const [draftId] = useState(() => kept?.id ?? String(Date.now()));
  const snapshot = JSON.stringify({ name, ...text, website, repositoryUrl, category, kind, stage, businessModel, technologies, aiStack, links, coOwners, deployAfterSave, translations, estimates, cupAgreed });
  const opened = useRef({ snapshot, images });
  const changed = useRef(Boolean(kept));
  const keeping = !project && (guest || Boolean(kept));
  const [unsaved, setUnsaved] = useState<"images" | "all">();
  const unsavedNotice = useRef<HTMLDivElement>(null);
  useEffect(() => { if (unsaved) unsavedNotice.current?.focus(); }, [unsaved]);
  const keepFields = () => saveDraftFields({ id: draftId, share, savedAt: Date.now(), imageCount: images.length, fields: JSON.parse(snapshot) });
  const keepImages = () => saveDraftImages({ id: draftId, images });
  const keepChanges = useEffectEvent((part: "fields" | "images") => {
    const { current } = opened;
    changed.current ||= snapshot !== current.snapshot || images !== current.images;
    if (keeping && changed.current) void (part === "fields" ? keepFields() : keepImages());
  });
  useEffect(() => keepChanges("fields"), [snapshot, images.length]);
  useEffect(() => keepChanges("images"), [images]);

  /** Leave for sign-in only once the form is safely stored, or after saying what would be lost. */
  async function signIn() {
    setUnsaved(undefined);
    if (changed.current) {
      setPending(true);
      const [fieldsKept, imagesKept] = await Promise.all([keepFields(), keepImages()]);
      setPending(false);
      if (!fieldsKept || (!imagesKept && images.length)) {
        setUnsaved(fieldsKept ? "images" : "all");
        return;
      }
    }
    router.push(loginHref);
  }

  function applyLaunchImport(url: string, suggestion?: LaunchSuggestion) {
    if (!started.current) {
      started.current = true;
      track("project_submit_start");
    }
    setWebsite((current) => current.trim() ? current : url);
    if (!suggestion) return;
    setName((current) => current.trim() ? current : suggestion.name);
    setText((current) => ({
      tagline: current.tagline.trim() ? current.tagline : suggestion.tagline,
      description: current.description.trim() ? current.description : suggestion.description,
    }));
  }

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
    if (!project && !started.current) {
      started.current = true;
      track("project_submit_start");
    }
    if (guest) {
      setFailure("");
      await signIn();
      return;
    }
    const coOwnerHandles = manageOwners ? coOwners.map(({ handle }) => handle) : undefined;
    setPending(true);
    setFailure("");
    try {
      const saved = await api<Project>(project ? `/projects/${encodeURIComponent(project.slug)}` : "/projects", {
        method: project ? "PATCH" : "POST",
        body: JSON.stringify({
          ...payload, language,
          translations: Object.fromEntries(otherLocales.map((item) => [item, translationPayload(translations[item], labelledLinks, skills)])),
          stage: deploy ? "building" : stage, coOwnerHandles, category, kind: kind || null,
          businessCategory: project?.businessCategory ?? "software", repositoryUrl: payload.repositoryUrl || null,
          monthlyRevenue: monthlyRevenue == null ? undefined : monthlyRevenue === "" ? null : Number(monthlyRevenue),
          monthlyEstimates: estimates.map(({ month, users, revenue, currency }) => ({
            month, users: users === "" ? null : Number(users), revenue: revenue === "" ? null : Number(revenue), currency,
          })),
          tags: technologies, aiStack, links,
          images: images.map((image) => "id" in image ? { id: image.id, kind: image.kind } : { data: image.data, kind: image.kind }),
        }),
      });
      if (!project) {
        if (kept) await clearProjectDraft();
        track("project_submit_complete");
        track("project_publish", { project_id: saved.slug });
      }
      if (entersCup) {
        // Entering can fail on its own: the round closed, or this maker already has an entry. The cup page explains it.
        const joined = await api("/vibe/entries", { method: "POST", body: JSON.stringify({ slug: saved.slug }) }).then(() => true, () => false);
        if (joined) {
          track("vibe_entry", { project_id: saved.slug });
          router.push("/vibe?entered=1");
          return;
        }
      }
      router.push(cup ? `/vibe?project=${encodeURIComponent(saved.slug)}` : deploy ? `/deployments?project=${encodeURIComponent(saved.slug)}` : `/projects/${encodeURIComponent(saved.slug)}`);
    } catch (error) {
      setFailure(errorMessage(error, t("Could not save the project. Check your details and try again.")));
    } finally {
      setPending(false);
    }
  }

  const formId = useId();
  const ready = !pending && !processing && images.some(({ kind }) => kind !== "icon");
  const missingImages = kept ? Math.max(0, kept.imageCount - kept.images.length) : 0;

  return (<>
    {guest && <section className={styles.recovery}>
      <p>{t("Fill in the form without an account. Sign in when you are ready to publish. Your form stays on this device.")}</p>
      <button className="button" type="button" disabled={pending || processing} onClick={signIn}>{t("I already have an account")}</button>
    </section>}
    {kept && <section className={styles.recovery}>
      <p role="status">{guest ? t("We kept your project on this device.") : t("Your project is still here. Check it, then publish it yourself.")}
        {missingImages > 0 && <> {t("Your browser could not keep the images. Add them again.")}</>}</p>
      <button className="button" type="button" disabled={pending || processing} onClick={async () => {
        if (!window.confirm(t("Clear this form and start again?"))) return;
        await clearProjectDraft();
        onClear?.();
      }}>{t("Clear the form")}</button>
      {!guest && <button className="button primary" type="submit" form={formId} disabled={!ready}>{t("Publish now")}</button>}
    </section>}
    {!project && !guest && !kept && <LaunchImport initialUrl={draft?.website || shared?.website} disabled={pending} onApply={applyLaunchImport} />}
    <form id={formId} method="post" onSubmit={submit} onChangeCapture={() => {
      if (!project && !started.current) {
        started.current = true;
        track("project_submit_start");
      }
    }} className={`${styles.form} ${styles.projectEditor}`}>
      <div className={styles.editorColumn}>
        <fieldset className={styles.editorSection}>
          <legend><span><FileText size={17} aria-hidden />{t("Product details")}</span></legend>
          <label>{t("Product name")}
            <input name="name" dir="auto" minLength={2} maxLength={80} value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>{t("Short description")}
            <input name="tagline" dir="auto" minLength={5} maxLength={160} value={text.tagline} onChange={(event) => setText({ ...text, tagline: event.target.value })} required />
          </label>
          <label>{t("About the product")}
            <textarea name="description" dir="auto" minLength={10} maxLength={4000} value={text.description} onChange={(event) => setText({ ...text, description: event.target.value })} required />
          </label>
        </fieldset>
      </div>
      <div className={styles.editorColumn}>
        <ProjectImages images={images} onChange={setImages} processing={processing} onProcessing={setProcessing} disabled={pending} />
        <fieldset className={styles.editorSection}>
          <legend><span><Link2 size={17} aria-hidden />{t("Product links")}</span></legend>
          <label>{t("Development stage")}
            <FilterSelect variant="field" label={t("Development stage")} name="stage" value={stage} onChange={(value) => setStage(value as Project["stage"])} required disabled={pending}
              options={Object.entries(stageLabels).map(([key, text]) => [key, t(text)] as const)} />
          </label>
          <label>{t("Product link")}
            <input name="website" type="url" dir="ltr" placeholder="https://example.com" value={website} onChange={event => { setWebsite(event.target.value); setDeployAfterSave(false); }} required={needsWebsite} aria-describedby="product-link-hint" />
            <small id="product-link-hint">{needsWebsite ? t("Add a link people can visit to try your product.") : t("Optional while you are exploring an idea or building. Add it when your product is ready to try.")}</small>
          </label>
          {offer && <div className={styles.deployOffer}>
            <label><input type="checkbox" checked={deployAfterSave} disabled={pending} onChange={event => setDeployAfterSave(event.target.checked)} />
              <span>{t("Get a public link after saving")}</span></label>
            <small>{t("Save as in development, then send the deployment request to your assistant. Visitors can open the verified preview from this project.")}</small>
          </div>}
        </fieldset>
      </div>
      <MoreDetails always={Boolean(project)} open={hasDetails}>
        <div className={styles.editorColumn}>
          <fieldset className={styles.editorSection}>
            <legend><span><FileText size={17} aria-hidden />{t("Category and links")}</span></legend>
          <label>{t("Category")}
            <FilterSelect variant="field" label={t("Category")} value={category} onChange={(v) => setCategory(v as Project["category"])}
              options={Object.entries(categoryLabels).map(([key, text]) => [key, t(text)] as const)} />
          </label>
          <label>{t("Project type")}
            <FilterSelect variant="field" label={t("Project type")} value={kind} onChange={setKind}
              options={[["", t("Other")], ...Object.entries(projectKindLabels).map(([key, text]) => [key, t(text)] as const)]} />
          </label>
          <label>{t("GitHub repository")} <small>{t("Optional")}</small>
            <input name="repositoryUrl" type="url" dir="ltr" placeholder="https://github.com/owner/repository"
              value={repositoryUrl} onChange={event => setRepositoryUrl(event.target.value)} />
          </label>
          <ProjectLinksEditor initial={links} onChange={setLinks} disabled={pending} />
          <details className={styles.otherLanguages} onToggle={(event) => setLanguagesOpen(event.currentTarget.open)}>
            <summary><span><Languages size={16} aria-hidden />{t("Other languages")} <small>{t("Optional")}</small></span><ChevronDown size={16} aria-hidden /></summary>
            <p>{t("Leave these empty and vhouse can translate your text automatically. Text you enter here is never replaced.")}</p>
            {languagesOpen && otherLocales.map((item) => <div key={item} role="group" aria-label={languageNames[item]}>
              <strong lang={item}>{languageNames[item]}</strong>
              <label>{t("Product name")}
                <input lang={item} dir="auto" minLength={2} maxLength={120} value={translations[item].name} onChange={(event) => translate(item, { name: event.target.value })} />
              </label>
              <label>{t("Short description")}
                <input lang={item} dir="auto" minLength={5} maxLength={160} value={translations[item].tagline} onChange={(event) => translate(item, { tagline: event.target.value })} />
              </label>
              <label>{t("About the product")}
                <textarea lang={item} dir="auto" minLength={10} maxLength={4000} value={translations[item].description} onChange={(event) => translate(item, { description: event.target.value })} />
              </label>
              {technologies.length > 0 && <label>{t("Tags")} <small>{t("Separate them with commas, in the same order: {tags}", { tags: technologies.join(locale === "fa" ? "، " : ", ") })}</small>
                <input lang={item} dir="auto" value={translations[item].tags} onChange={(event) => translate(item, { tags: event.target.value })} />
              </label>}
              {labelledLinks.map(({ url, label }) => <label key={url}>{t("Link title: {title}", { title: label })}
                <input lang={item} dir="auto" maxLength={100} value={translations[item].links[url] ?? ""}
                  onChange={(event) => translate(item, { links: { ...translations[item].links, [url]: event.target.value } })} />
              </label>)}
              {skills.map((skill) => {
                const draft = translations[item].skills[skill.id] ?? { name: "", notes: "" };
                const set = (patch: Partial<typeof draft>) => translate(item, { skills: { ...translations[item].skills, [skill.id]: { ...draft, ...patch } } });
                return <Fragment key={skill.id}>
                  <label>{t("Skill name: {name}", { name: skill.name })}
                    <input lang={item} dir="auto" maxLength={120} value={draft.name} onChange={(event) => set({ name: event.target.value })} />
                  </label>
                  {"notes" in skill && skill.notes && <label>{t("How {name} was used", { name: skill.name })}
                    <textarea lang={item} dir="auto" rows={2} maxLength={900} value={draft.notes} onChange={(event) => set({ notes: event.target.value })} />
                  </label>}
                </Fragment>;
              })}
            </div>)}
          </details>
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
        {manageOwners && !guest && <fieldset className={styles.editorSection}>
          <legend><span><UserRoundPlus size={17} aria-hidden />{t("Project owners")}</span></legend>
          <ProjectOwnerPicker primaryHandle={project?.maker.handle ?? currentHandle ?? ""} selected={coOwners} onChange={setCoOwners} disabled={pending} />
        </fieldset>}
        </div>
      </MoreDetails>
      {entersCup && <label className={styles.cupConsent}>
        <input type="checkbox" checked={cupAgreed} onChange={(event) => setCupAgreed(event.target.checked)} required />
        <span>{t("I vibe-coded this project and agree to the cup rules.")} <Link href="/vibe#cup-rules" target="_blank">{t("Read the rules")}</Link></span>
      </label>}
      {failure && <Status error>{failure}</Status>}
      {unsaved && <div className={`${styles.recovery} ${styles.editorNotice}`} role="alert" ref={unsavedNotice} tabIndex={-1}>
        <p className={styles.error}>{unsaved === "images"
          ? t("Your text is saved, but this browser could not keep your images. You will need to add them again after signing in.")
          : t("This browser could not keep your form. Copy your text before signing in, or it will be lost.")}</p>
        <button className="button" type="button" onClick={() => router.push(loginHref)}>{t("Sign in anyway")}</button>
      </div>}
      {guest && <p className={styles.editorNotice}>{t("Next you sign in and come back to this form. Nothing is published until you confirm.")}</p>}
      <button className="button primary" type="submit" disabled={!ready}>{pending ? t("Saving…") : guest ? t("Sign in to publish") : deploy ? t("Save and continue to deployment") : project ? t("Save changes") : entersCup ? t("Publish and enter the cup") : t("Publish product")}</button>
    </form>
  </>);
}

function EditProject({ slug, maker }: { slug: string; maker: Maker }) {
  const t = useTranslator();
  const project = useResource<Project>(`/projects/${encodeURIComponent(slug)}`);
  if (project.error) return <Status error>{t("This project is unavailable.")}</Status>;
  if (!project.data) return <Status>{t("Loading project…")}</Status>;
  if (!projectOwners(project.data).some(({ handle }) => handle === maker.handle)) return <Status error>{t("Only project owners can edit this project.")}</Status>;
  return <ProjectFields key={slug} project={project.data} currentHandle={maker.handle} manageOwners={project.data.maker.handle === maker.handle} />;
}

export function Submit({ cup, edit, shared }: { cup?: boolean; edit: string; shared?: SharedProject }) {
  const t = useTranslator();
  const router = useRouter();
  const session = useResource<Maker | null>("/auth/me");
  const share = new URLSearchParams();
  if (shared?.name) share.set("title", shared.name);
  if (shared?.tagline) share.set("text", shared.tagline);
  if (shared?.website) share.set("url", shared.website);
  const shareKey = share.toString();
  const query = [cup && "cup=vibe", shareKey].filter(Boolean).join("&");
  const destination = edit ? `/submit?edit=${encodeURIComponent(edit)}` : query ? `/submit?${query}` : "/submit";
  const loginHref = `/login?next=${encodeURIComponent(destination)}`;

  const [kept, setKept] = useState<KeptProject | null>();
  const [formKey, setFormKey] = useState(0);
  useEffect(() => {
    if (edit) return;
    let active = true;
    void loadProjectDraft<KeptProject["fields"]>(shareKey).then((found) => { if (active) setKept(found); });
    return () => { active = false; };
  }, [edit, shareKey]);

  // Visitors can fill in a new project before signing in. Editing always needs the owner's account.
  useEffect(() => {
    if (session.data === null && edit) router.replace(loginHref);
  }, [session.data, loginHref, router, edit]);

  return (
    <Page wide agentTask={edit ? "project_update" : cup ? null : "project"} beforeHeading={cup && !edit ? <AgentHint task="project" note={<Link href="/vibe?enter=1">{t("Published with MCP? Enter it on the cup page.")}</Link>} /> : undefined} title={edit ? t("Edit product") : t("List a product")} description={edit || cup ? undefined : t("Share an idea, show what you are building, or launch a product.")}>
      {cup && !edit && <p>{t("Fill in the essentials and add a screenshot. Publishing also enters your project in the Vibe Coding Cup.")}</p>}
      {edit && <Back href="/profile">{t("Back to profile")}</Back>}
      {session.error ? <Status error>{t("Could not load your account. Refresh the page.")}</Status>
        : session.data === undefined || (edit ? !session.data : kept === undefined) ? <Status>{t("Checking your account…")}</Status>
        : edit && session.data ? <EditProject slug={edit} maker={session.data} />
        : <ProjectFields key={`${shareKey}:${formKey}`} cup={cup} shared={shared} share={shareKey} kept={kept} loginHref={loginHref} currentHandle={session.data?.handle}
          onClear={() => { setKept(null); setFormKey((value) => value + 1); }} />}
    </Page>
  );
}

const prompts = [
  { icon: UserRoundPlus, question: "Who are you, and what are you building?", title: "Hi, I'm new here", body: "Who am I, and what am I working on?\nWho would I like to meet?" },
  { topic: "feedback", icon: Lightbulb, question: "What feedback would help your idea?", title: "I'd like feedback on my idea", body: "Who is this for, and what problem does it solve?\nWhat would I like feedback on?" },
] as const;

export function PostEditor({ kind, projectSlug, cupReview = false, fixedProject = false, feedbackRequest = false, showPrompts = false, guestLogin, onPublish }: {
  kind: "discussion" | "help" | "update";
  projectSlug?: string;
  cupReview?: boolean;
  fixedProject?: boolean;
  feedbackRequest?: boolean;
  showPrompts?: boolean;
  /** Visitors can write first. Their text waits in this tab while they sign in. */
  guestLogin?: string;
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
  const router = useRouter();
  const heldKey = cupReview ? "vhouse:cup-comment:" + projectSlug : "";
  useEffect(() => {
    if (!heldKey || !bodyField.current) return;
    try {
      const held = sessionStorage.getItem(heldKey);
      if (!held || bodyField.current.value) return;
      bodyField.current.value = held;
      if (!guestLogin) setNotice(t("Your comment is ready. Check it and post it."));
    } catch { /* Storage is optional. */ }
  }, [heldKey, guestLogin, t]);
  const chooseProject = !fixedProject && (kind === "update" || !projectSlug);
  const dashboard = useResource<Project[]>(chooseProject ? (kind === "update" ? "/dashboard" : "/projects") : null);
  const [selected, setSelected] = useState(projectSlug ?? "");
  const selectedProject = dashboard.data?.some((project) => project.slug === selected) ? selected : "";
  const projectComment = kind === "discussion" && fixedProject;
  const heading = feedbackRequest ? t("Request feedback") : kind === "help" ? t("Post request") : kind === "update" ? t("Post update") :
    projectComment ? t("Post comment") : projectSlug ? t("Post feedback") : t("Start a discussion");

  async function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const payload = Object.fromEntries(formValues(event));
    if (!payload.projectSlug) delete payload.projectSlug;
    if (!payload.topic) delete payload.topic;
    if (cupReview) {
      const text = String(payload.body).normalize("NFKC").replace(/\p{Cf}/gu, "").trim().replace(/\s+/gu, " ");
      if (Array.from(text).length < 40 || !/[\p{L}\p{N}]/u.test(text)) {
        setFailure(t("Describe your test in at least 40 characters."));
        return;
      }
    }
    if (guestLogin) {
      try { sessionStorage.setItem(heldKey, String(payload.body)); }
      catch {
        setFailure(t("This browser could not keep your comment. Copy it before signing in."));
        return;
      }
      router.push(guestLogin);
      return;
    }
    if (feedbackRequest) payload.topic = "feedback";
    setPending(true);
    setFailure("");
    setNotice("");
    try {
      const post = await api<Post>("/posts", {
        method: "POST",
        body: JSON.stringify({ kind, ...payload, ...(projectSlug && (fixedProject || kind === "discussion") ? { projectSlug } : {}) }),
      });
      if (projectComment) track("comment_created", { project_id: projectSlug });
      if (post.topic === "feedback") track("feedback_request", { project_id: post.projectSlug ?? undefined });
      form.reset();
      try { if (heldKey) sessionStorage.removeItem(heldKey); } catch { /* Storage is optional. */ }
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
      {cupReview ? <input type="hidden" name="title" value={t("Cup feedback")}/> : <label>{t("Title")}
        <input ref={titleField} name="title" dir="auto" minLength={4} maxLength={140} required />
      </label>}
      <label>{kind === "help" ? t("What help do you need?") : projectComment ? t("Your comment") : t("Body")}
        <textarea ref={bodyField} name="body" dir="auto"
          placeholder={cupReview ? t("I tried exporting on mobile. The download button was hidden behind the keyboard.") : undefined}
          minLength={cupReview ? 40 : 8} maxLength={4000} required />
      </label>
      {failure && <Status error>{failure}</Status>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      <button type="submit" className="button primary" disabled={pending || (kind === "update" && chooseProject && !dashboard.data?.length)}>{pending ? t("Publishing…") : guestLogin ? t("Sign in to post") : heading}</button>
    </form>
  );
}
