"use client";
import { AgentHint } from "./agent-hint";

import { FilterSelect } from "../ui/select";
import { useFormats, useTranslator } from "../ui/locale-provider";
import { LoadingIndicator } from "../ui/loading-indicator";
import { ArrowUpRight, BookOpen, Github, Heart, Layers3, Link2, PenTool, Plus, Search, Sparkles, Terminal, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { setupExamples, type SetupExample } from "../../lib/setup-examples";
import { setupCategories, type Setup, type SetupLink, type SetupCategory, type SetupPage, type SetupSort, type SetupSummary, type SetupVoteResult } from "../../lib/setups";
import { type Maker } from "../../lib/types";
import { Back, isApiStatus, MakerAvatar, MakerLink, Status, useResource } from "./shared";
import feature from "./feature.module.css";
import styles from "./setups.module.css";

const categories = Object.keys(setupCategories) as SetupCategory[];
const categoryIcons = { skills: Layers3, prompts: Terminal, research: Search, design: PenTool, recipes: BookOpen };
const workflowHints = {
  skills: "Which skills do you load first, and what does each one handle?",
  prompts: "How do you brief the model, check its output, and iterate?",
  research: "How do you find sources, compare evidence, and capture findings?",
  design: "How do you go from references and constraints to a design you can test?",
  recipes: "List the inputs, steps, and the result someone should expect.",
} satisfies Record<SetupCategory, string>;

function setupHref(id: string) {
  return `/setups/${encodeURIComponent(id)}`;
}

function CategoryLabel({ category }: { category: SetupCategory }) {
  const t = useTranslator();
  const Icon = categoryIcons[category];
  return <span className={styles.category} data-category={category}><Icon size={15} aria-hidden />{t(setupCategories[category])}</span>;
}

function SetupByline({ setup }: { setup: SetupSummary }) {
  const { formatDate } = useFormats();
  return (
    <div className={styles.byline}>
      <MakerAvatar maker={setup.maker} className={feature.commentAvatar} />
      <MakerLink maker={setup.maker} />
      <time dateTime={setup.createdAt}>{formatDate(setup.createdAt)}</time>
    </div>
  );
}

function HeartVote({ setup, session, onVote }: {
  setup: SetupSummary;
  session: Maker | null | undefined;
  onVote: (result: SetupVoteResult) => void;
}) {
  const { formatNumber } = useFormats();
  const t = useTranslator();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [expired, setExpired] = useState(false);
  const login = `/login?next=${encodeURIComponent(setupHref(setup.id))}`;
  const contents = <><Heart size={18} aria-hidden /><span aria-hidden>{formatNumber(setup.votes)}</span></>;

  async function vote() {
    setPending(true);
    setError("");
    try {
      onVote(await api<SetupVoteResult>(`${setupHref(setup.id)}/vote`, {
        method: "PUT",
        body: JSON.stringify({ voted: !setup.voted }),
      }));
    } catch (error) {
      if (isApiStatus(error, 401)) setExpired(true);
      else setError(t("Could not save your vote. Try again."));
    } finally {
      setPending(false);
    }
  }

  const count = `${formatNumber(setup.votes)} ${t(setup.votes === 1 ? "vote" : "votes")}`;
  return (
    <div className={styles.voteBox}>
      {session === null || expired ? (
        <Link className={styles.heart} href={login} aria-label={t("Sign in to vote for {name}. {count}", { name: setup.title, count })}>{contents}</Link>
      ) : (
        <button className={styles.heart} type="button" onClick={vote} disabled={pending || !session}
          aria-pressed={setup.voted} aria-label={t("Vote for {name}. {count}", { name: setup.title, count })}>{contents}</button>
      )}
      {error && <span className={styles.voteError} role="alert">{error}</span>}
    </div>
  );
}

function SetupFeed({ category, sort, session }: {
  category: SetupCategory | "all";
  sort: SetupSort;
  session: Maker | null | undefined;
}) {
  const t = useTranslator();
  const params = new URLSearchParams({ sort });
  if (category !== "all") params.set("category", category);
  const path = `/setups?${params}`;
  const [attempt, setAttempt] = useState(0);
  const first = useResource<SetupPage>(path, attempt);
  const [additional, setAdditional] = useState<SetupPage>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [votes, setVotes] = useState<Record<string, SetupVoteResult>>({});
  const cursor = (additional ?? first.data)?.nextCursor;
  const seen = new Set<string>();
  const entries = [...(first.data?.items ?? []), ...(additional?.items ?? [])].filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  }).map((setup) => ({ ...setup, ...votes[setup.id] }));

  if (sort === "top") entries.sort((a, b) => b.votes - a.votes || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));

  async function loadMore(after: string) {
    setLoading(true);
    setError(false);
    try {
      const page = await api<SetupPage>(`${path}&after=${encodeURIComponent(after)}`);
      setAdditional((current) => ({ ...page, items: [...(current?.items ?? []), ...page.items] }));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }

  if (first.error) return <div className={styles.feedback}>
    <Status error>{t("Could not load setups.")}</Status>
    <button className="button" type="button" onClick={() => setAttempt((value) => value + 1)}>{t("Try again")}</button>
  </div>;
  if (!first.data) return <LoadingIndicator label={t("Loading setups…")} />;
  if (!entries.length) return (
    <div className={styles.empty}>
      <Layers3 size={26} aria-hidden />
      <h2>{category === "all" ? t("Start the setup library") : t("No setups in {category} yet", { category: t(setupCategories[category]) })}</h2>
      <p>{t("Share a workflow someone can try on their next project.")}</p>
    </div>
  );

  return (
    <>
      <ul className={styles.feed} aria-label={t("Published setups")}>
        {entries.map((setup, index) => {
          const rank = sort === "top" && setup.votes > 0 && index < 3 ? index + 1 : undefined;
          return (
            <li key={setup.id} className={styles.card} data-rank={rank}>
              <article>
                <div className={styles.cardHeader}>
                  <CategoryLabel category={setup.category} />
                  {rank && <span className={styles.rank}><Sparkles size={14} aria-hidden /> {t("Top #")}{rank}</span>}
                </div>
                <h2 dir="auto"><Link href={setupHref(setup.id)}>{setup.title}</Link></h2>
                <p className={styles.summary} dir="auto">{setup.summary}</p>
                {(setup.outputUrl || setup.repositoryUrl) && <SetupActions outputUrl={setup.outputUrl} repositoryUrl={setup.repositoryUrl} />}
                <div className={styles.cardFooter}>
                  <SetupByline setup={setup} />
                  <HeartVote setup={setup} session={session} onVote={(result) => setVotes((current) => ({ ...current, [setup.id]: result }))} />
                </div>
              </article>
            </li>
          );
        })}
      </ul>
      {error && <Status error>{t("Could not load more setups. Try again.")}</Status>}
      {cursor && <button className={`button ${styles.more}`} type="button" disabled={loading} onClick={() => void loadMore(cursor)}>
        {loading ? t("Loading…") : t("Load more setups")}
      </button>}
    </>
  );
}

export function SetupsBoard() {
  const t = useTranslator();
  const session = useResource<Maker | null>("/auth/me");
  const [category, setCategory] = useState<SetupCategory | "all">("all");
  const [sort, setSort] = useState<SetupSort>("top");

  return (
    <div className={`shell ${styles.shell}`}>
      <AgentHint task="setup" />
      <Back href="/community">{t("Community")}</Back>
      <header className={styles.banner}>
        <div>
          <h1>{t("Setups")}</h1>
          <p>{t("Show what you built and share the skills, prompts, and steps someone else can try.")}</p>
        </div>
        <div className={styles.bannerActions}>
          <Link className="button primary" href="/setups/new">{t("Share a setup")} <ArrowUpRight size={16} aria-hidden /></Link>
          <a className="button" href="#setup-examples-title">{t("Browse examples")}</a>
        </div>
      </header>
      <div className={styles.controls}>
        <div className={styles.filters} role="group" aria-label={t("Filter setups by category")}>
          <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>{t("All setups")}</button>
          {categories.map((key) => <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
            {t(setupCategories[key])}
          </button>)}
        </div>
        <label className={styles.sort}>
          <span>{t("Sort by")}</span>
          <select value={sort} onChange={(event) => setSort(event.target.value === "latest" ? "latest" : "top")}>
            <option value="top">{t("Top voted")}</option>
            <option value="latest">{t("Newest")}</option>
          </select>
        </label>
      </div>
      {session.error ? <Status error>{t("Could not load your account. Refresh to vote.")}</Status> : null}
      <SetupFeed key={`${category}:${sort}`} category={category} sort={sort} session={session.data} />
      <SetupExamples />
    </div>
  );
}

function SetupActions({ outputUrl, repositoryUrl, guide = false }: {
  outputUrl: string;
  repositoryUrl: string;
  guide?: boolean;
}) {
  const t = useTranslator();
  return (
    <div className={styles.resourceActions}>
      {outputUrl && <a href={outputUrl}><ArrowUpRight size={15} aria-hidden />{t("View what was built")}</a>}
      {repositoryUrl && <a href={repositoryUrl}><Github size={15} aria-hidden />{t("GitHub repository")}</a>}
      {guide && <a href="#setup-workflow"><BookOpen size={15} aria-hidden />{t("How to use it")}</a>}
    </div>
  );
}

function SetupExamples() {
  const t = useTranslator();
  return (
    <section className={styles.examples} aria-labelledby="setup-examples-title">
      <h2 id="setup-examples-title">{t("Example setups")}</h2>
      <ul>
        {setupExamples.map((example) => (
          <li key={example.slug}>
            <Link href={`/setups/examples/${example.slug}`} aria-labelledby={`example-${example.slug}`}>
              <Image src={`/setup-examples/${example.images[0].file}`} alt="" width={640} height={360}
                sizes="(max-width: 600px) 38vw, 160px" />
              <div>
                <CategoryLabel category={example.category} />
                <h3 id={`example-${example.slug}`}>{t(example.title)}</h3>
                <span className={styles.credit}>{t("By")} {example.author}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SetupComposer() {
  const t = useTranslator();
  const router = useRouter();
  const session = useResource<Maker | null>("/auth/me");
  const [category, setCategory] = useState<SetupCategory>("skills");
  const [sending, setSending] = useState(false);
  const [links, setLinks] = useState<Array<SetupLink & { id: number }>>([]);
  const nextLinkId = useRef(0);
  const addLinkButton = useRef<HTMLButtonElement>(null);

  function changeLink(id: number, field: keyof SetupLink, value: string) {
    setLinks((current) => current.map((link) => link.id === id ? { ...link, [field]: value } : link));
  }

  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setSending(true);
    setError("");
    try {
      const resources = links.filter(({ url }) => url.trim()).map(({ url, label }) => ({ url, label }));
      const { id } = await api<{ id: string }>("/setups", {
        method: "POST",
        body: JSON.stringify({ ...Object.fromEntries(form), links: resources }),
      });
      router.push(setupHref(id));
    } catch (error) {
      setError(isApiStatus(error, 401) ? t("Sign in again to share your setup.") :
        error instanceof ApiError && error.status === 400 ? t("Check the required fields and make sure the links are full web addresses.") :
          t("Could not publish your setup. Try again."));
      setSending(false);
    }
  }

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <AgentHint task="setup" />
      <Back href="/setups">{t("All setups")}</Back>
      <header className={styles.entryHeader}>
        <h1>{t("Share a setup")}</h1>
        <p>{t("Give another builder enough detail to repeat your workflow.")}</p>
      </header>
      {session.error ? <Status error>{t("Could not load your account. Refresh the page.")}</Status> :
        session.data === undefined ? <Status>{t("Checking your account…")}</Status> :
          session.data === null ? <Link className="button primary" href="/login?next=%2Fsetups%2Fnew">{t("Sign in to share")}</Link> : (
            <form className={`${feature.form} ${styles.editor}`} method="post" onSubmit={submit}>
              <fieldset>
                <legend>{t("Describe your setup")}</legend>
                <label>{t("Category")}
                  <FilterSelect variant="field" label={t("Category")} name="category" value={category}
                    onChange={value => setCategory(value as SetupCategory)}
                    options={categories.map(key => [key, t(setupCategories[key])])} />
                </label>
                <label>{t("Title")}<input name="title" dir="auto" minLength={4} maxLength={100} required /></label>
                <label>{t("Summary")}
                  <input name="summary" dir="auto" minLength={12} maxLength={220} required aria-describedby="setup-summary-hint" />
                </label>
                <small id="setup-summary-hint">{t("What does this setup help someone do?")}</small>
              </fieldset>
              <fieldset>
                <legend>{t("What you built")} <span>{t("Optional")}</span></legend>
                <label>{t("Result")}
                  <textarea name="outcome" dir="auto" className={styles.toolsInput} rows={2} maxLength={1000}
                    placeholder={t("What did you make? What should someone look for?")} />
                </label>
                <label>{t("Demo, video, or project link")}
                  <input name="outputUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://…" />
                </label>
              </fieldset>
              <fieldset>
                <legend>{t("How to use it")}</legend>
                <label>{t("Workflow")}
                  <textarea name="workflow" dir="auto" rows={5} minLength={20} maxLength={6000} required aria-describedby="setup-workflow-hint" />
                </label>
                <small id="setup-workflow-hint">{t(workflowHints[category])}</small>
                <label>{t("Skills or tools")} <small>{t("Optional")}</small>
                  <textarea name="tools" dir="auto" className={styles.toolsInput} rows={2} maxLength={800} />
                </label>
                <label>{t("Reusable prompt")} <small>{t("Optional. Remove any keys or private information.")}</small>
                  <textarea name="prompt" dir="auto" rows={4} maxLength={4000} />
                </label>
              </fieldset>
              <fieldset>
                <legend>{t("Source and resources")} <span>{t("Optional")}</span></legend>
                <label>{t("GitHub repository")}
                  <input name="repositoryUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://github.com/owner/repository" />
                </label>
                {links.map((link, index) => (
                  <div className={styles.linkFields} key={link.id}>
                    <label>{t("Link")} {index + 1} {t("URL")}
                      <input type="url" dir="ltr" maxLength={2048} value={link.url} autoFocus onChange={(event) => changeLink(link.id, "url", event.target.value)} />
                    </label>
                    <label>{t("Link")} {index + 1} {t("label")}
                      <input dir="auto" maxLength={80} value={link.label} onChange={(event) => changeLink(link.id, "label", event.target.value)} />
                    </label>
                    <button className="button" type="button" aria-label={t("Remove link {index}", { index: index + 1 })} onClick={() => {
                      setLinks((current) => current.filter(({ id }) => id !== link.id));
                      requestAnimationFrame(() => addLinkButton.current?.focus());
                    }}><X size={16} aria-hidden /></button>
                  </div>
                ))}
                <button className="button" type="button" ref={addLinkButton} disabled={links.length >= 4} onClick={() => {
                  const id = nextLinkId.current++;
                  setLinks((current) => [...current, { id, label: "", url: "" }]);
                }}><Plus size={16} aria-hidden /> {t("Add a resource link")}</button>
              </fieldset>
              {error && <Status error>{error}</Status>}
              <button type="submit" className="button primary" disabled={sending}>{sending ? t("Publishing…") : t("Publish setup")}</button>
            </form>
          )}
    </div>
  );
}

function CopyButton({ label, text, confirmation }: { label: string; text?: string; confirmation: string }) {
  const t = useTranslator();
  const [notice, setNotice] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text ?? new URL(window.location.pathname, window.location.origin).href);
      setNotice(t(confirmation));
    } catch {
      setNotice(text ? t("Select the prompt text to copy it.") : t("Copy the link from your address bar."));
    }
  }

  return (
    <div className={styles.copyAction}>
      <button className="button" type="button" onClick={copy}>{label}</button>
      <span role="status" className={styles.copyNotice}>{notice}</span>
    </div>
  );
}

function PromptBlock({ prompt }: { prompt: string }) {
  const t = useTranslator();
  return (
    <section className={styles.entrySection} aria-labelledby="setup-prompt">
      <div className={styles.promptHeader}>
        <h2 id="setup-prompt">{t("Reusable prompt")}</h2>
        <CopyButton label={t("Copy prompt")} text={prompt} confirmation="Prompt copied." />
      </div>
      <pre dir="auto">{prompt}</pre>
    </section>
  );
}

function SetupLinks({ links }: { links?: SetupLink[] }) {
  const t = useTranslator();
  if (!links?.length) return null;
  return (
    <section className={styles.entrySection} aria-labelledby="setup-links">
      <h2 id="setup-links">{t("Resource links")}</h2>
      <ul className={styles.linkList}>
        {links.map(({ label, url }, index) => (
          <li key={`${url}-${index}`}><a href={url}><Link2 size={16} aria-hidden /><span dir="auto">{label || url}</span></a></li>
        ))}
      </ul>
    </section>
  );
}

export function SetupExampleDetail({ example }: { example: SetupExample }) {
  const t = useTranslator();
  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <AgentHint task="setup" />
      <Back href="/setups">{t("All setups")}</Back>
      <header className={styles.entryHeader}>
        <CategoryLabel category={example.category} />
        <h1>{t(example.title)}</h1>
        <p>{t(example.summary)}</p>
        <p className={styles.credit}>{t("Example by")} {example.author}</p>
        <div className={styles.cardFooter}>
          <SetupActions outputUrl={example.outputUrl} repositoryUrl={example.repositoryUrl} guide />
          <CopyButton label={t("Copy setup link")} confirmation="Setup link copied." />
        </div>
      </header>
      <section className={styles.entrySection} aria-labelledby="setup-result">
        <h2 id="setup-result">{t("What was built")}</h2>
        <p>{t(example.outcome)}</p>
        <div className={styles.gallery}>
          {example.images.map(({ file, caption, source }) => (
            <figure key={file}>
              <a href={source} aria-label={t("View {caption} on GitHub", { caption: t(caption) })}>
                <Image src={`/setup-examples/${file}`} alt={t(caption)} width={1280} height={720}
                  sizes="(max-width: 600px) 90vw, 640px" />
              </a>
              <figcaption>{t(caption)}</figcaption>
            </figure>
          ))}
        </div>
        <p className={styles.credit}>{t("Images by")} {example.author}. <a href={example.license.url}>{t("License {name}", { name: example.license.label })}</a></p>
      </section>
      <section className={styles.entrySection} aria-labelledby="setup-workflow">
        <h2 id="setup-workflow">{t("How to use it")}</h2>
        <p>{t(example.tools)}</p>
        <ol className={styles.steps}>
          {example.steps.map((step) => <li key={step}>{t(step).split("`").map((part, index) =>
            index % 2 === 1 ? <code key={index} dir="ltr">{part}</code> : part)}</li>)}
        </ol>
      </section>
      <SetupLinks links={example.links.map((link) => ({ ...link, label: t(link.label) }))} />
      <Link className="button primary" href="/setups/new">{t("Share your setup")} <ArrowUpRight size={16} aria-hidden /></Link>
    </div>
  );
}

export function SetupDetail({ id, initialSetup }: { id: string; initialSetup: Setup | null }) {
  const t = useTranslator();
  const session = useResource<Maker | null>("/auth/me");
  const resource = useResource<Setup>(initialSetup ? null : setupHref(id));
  const entry = resource.data ?? initialSetup;
  const [vote, setVote] = useState<SetupVoteResult>();

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <AgentHint task="setup" />
      <Back href="/setups">{t("All setups")}</Back>
      {resource.error ? <Status error>{isApiStatus(resource.error, 404) ? t("Setup not found.") : t("Could not load this setup.")}</Status> :
        !entry ? <LoadingIndicator label={t("Loading setup…")} /> : (
          <>
            <header className={styles.entryHeader}>
              <CategoryLabel category={entry.category} />
              <h1 dir="auto">{entry.title}</h1>
              <p dir="auto">{entry.summary}</p>
              <div className={styles.cardFooter}>
                <SetupByline setup={entry} />
                <div className={styles.entryActions}>
                  <CopyButton label={t("Copy setup link")} confirmation="Setup link copied." />
                  <HeartVote setup={{ ...entry, ...vote }} session={session.data} onVote={setVote} />
                </div>
              </div>
              <SetupActions outputUrl={entry.outputUrl} repositoryUrl={entry.repositoryUrl} guide />
              {session.error ? <Status error>{t("Could not load your account. Refresh to vote.")}</Status> : null}
            </header>
            {entry.outcome && <section className={styles.entrySection} aria-labelledby="setup-result">
              <h2 id="setup-result">{t("What was built")}</h2>
              <p dir="auto">{entry.outcome}</p>
            </section>}
            {entry.tools && <section className={styles.entrySection} aria-labelledby="setup-tools">
              <h2 id="setup-tools">{t("Skills and tools")}</h2>
              <p dir="auto">{entry.tools}</p>
            </section>}
            <section className={styles.entrySection} aria-labelledby="setup-workflow">
              <h2 id="setup-workflow">{t("How to use it")}</h2>
              <p dir="auto">{entry.workflow}</p>
            </section>
            {entry.prompt && <PromptBlock prompt={entry.prompt} />}
            <SetupLinks links={entry.links} />
          </>
        )}
    </div>
  );
}
