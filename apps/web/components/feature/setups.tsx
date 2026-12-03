"use client";

import { ArrowUpRight, BookOpen, Github, Heart, Layers3, Link2, PenTool, Plus, Search, Sparkles, Terminal, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../../lib/api";
import { setupExamples, type SetupExample } from "../../lib/setup-examples";
import { setupCategories, type Setup, type SetupLink, type SetupCategory, type SetupPage, type SetupSort, type SetupSummary, type SetupVoteResult } from "../../lib/setups";
import { formatNumber, type Maker } from "../../lib/types";
import { Back, formatDate, isApiStatus, MakerAvatar, MakerLink, Status, useResource } from "./shared";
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
  const Icon = categoryIcons[category];
  return <span className={styles.category} data-category={category}><Icon size={15} aria-hidden />{setupCategories[category]}</span>;
}

function SetupByline({ setup }: { setup: SetupSummary }) {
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
      else setError("Could not save your vote. Try again.");
    } finally {
      setPending(false);
    }
  }

  const count = `${formatNumber(setup.votes)} ${setup.votes === 1 ? "vote" : "votes"}`;
  return (
    <div className={styles.voteBox}>
      {session === null || expired ? (
        <Link className={styles.heart} href={login} aria-label={`Sign in to vote for ${setup.title}. ${count}`}>{contents}</Link>
      ) : (
        <button className={styles.heart} type="button" onClick={vote} disabled={pending || !session}
          aria-pressed={setup.voted} aria-label={`Vote for ${setup.title}. ${count}`}>{contents}</button>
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
    <Status error>Could not load setups.</Status>
    <button className="button" type="button" onClick={() => setAttempt((value) => value + 1)}>Try again</button>
  </div>;
  if (!first.data) return <Status>Loading setups…</Status>;
  if (!entries.length) return (
    <div className={styles.empty}>
      <Layers3 size={26} aria-hidden />
      <h2>{category === "all" ? "Start the setup library" : `No setups in ${setupCategories[category]} yet`}</h2>
      <p>Share a workflow someone can try on their next project.</p>
    </div>
  );

  return (
    <>
      <ul className={styles.feed} aria-label="Published setups">
        {entries.map((setup, index) => {
          const rank = sort === "top" && setup.votes > 0 && index < 3 ? index + 1 : undefined;
          return (
            <li key={setup.id} className={styles.card} data-rank={rank}>
              <article>
                <div className={styles.cardHeader}>
                  <CategoryLabel category={setup.category} />
                  {rank && <span className={styles.rank}><Sparkles size={14} aria-hidden /> Top #{rank}</span>}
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
      {error && <Status error>Could not load more setups. Try again.</Status>}
      {cursor && <button className={`button ${styles.more}`} type="button" disabled={loading} onClick={() => void loadMore(cursor)}>
        {loading ? "Loading…" : "Load more setups"}
      </button>}
    </>
  );
}

export function SetupsBoard() {
  const session = useResource<Maker | null>("/auth/me");
  const [category, setCategory] = useState<SetupCategory | "all">("all");
  const [sort, setSort] = useState<SetupSort>("top");

  return (
    <div className={`shell ${styles.shell}`}>
      <Back href="/community">Community</Back>
      <header className={styles.banner}>
        <div>
          <h1>Setups</h1>
          <p>Show what you built and share the skills, prompts, and steps someone else can try.</p>
        </div>
        <div className={styles.bannerActions}>
          <Link className="button primary" href="/setups/new">Share a setup <ArrowUpRight size={16} aria-hidden /></Link>
          <a className="button" href="#setup-examples-title">Browse examples</a>
        </div>
      </header>
      <div className={styles.controls}>
        <div className={styles.filters} role="group" aria-label="Filter setups by category">
          <button type="button" aria-pressed={category === "all"} onClick={() => setCategory("all")}>All setups</button>
          {categories.map((key) => <button key={key} type="button" aria-pressed={category === key} onClick={() => setCategory(key)}>
            {setupCategories[key]}
          </button>)}
        </div>
        <label className={styles.sort}>
          <span>Sort by</span>
          <select value={sort} onChange={(event) => setSort(event.target.value === "latest" ? "latest" : "top")}>
            <option value="top">Top voted</option>
            <option value="latest">Newest</option>
          </select>
        </label>
      </div>
      {session.error ? <Status error>Could not load your account. Refresh to vote.</Status> : null}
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
  return (
    <div className={styles.resourceActions}>
      {outputUrl && <a href={outputUrl}><ArrowUpRight size={15} aria-hidden />View what was built</a>}
      {repositoryUrl && <a href={repositoryUrl}><Github size={15} aria-hidden />GitHub repository</a>}
      {guide && <a href="#setup-workflow"><BookOpen size={15} aria-hidden />How to use it</a>}
    </div>
  );
}

function SetupExamples() {
  return (
    <section className={styles.examples} aria-labelledby="setup-examples-title">
      <h2 id="setup-examples-title">Example setups</h2>
      <ul>
        {setupExamples.map((example) => (
          <li key={example.slug}>
            <Link href={`/setups/examples/${example.slug}`} aria-labelledby={`example-${example.slug}`}>
              <Image src={`/setup-examples/${example.images[0].file}`} alt="" width={640} height={360}
                sizes="(max-width: 600px) 38vw, 160px" />
              <div>
                <CategoryLabel category={example.category} />
                <h3 id={`example-${example.slug}`}>{example.title}</h3>
                <span className={styles.credit}>By {example.author}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SetupComposer() {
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
      setError(isApiStatus(error, 401) ? "Sign in again to share your setup." :
        error instanceof ApiError && error.status === 400 ? "Check the required fields and make sure the links are full web addresses." :
          "Could not publish your setup. Try again.");
      setSending(false);
    }
  }

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/setups">All setups</Back>
      <header className={styles.entryHeader}>
        <h1>Share a setup</h1>
        <p>Give another maker enough detail to repeat your workflow.</p>
      </header>
      {session.error ? <Status error>Could not load your account. Refresh the page.</Status> :
        session.data === undefined ? <Status>Checking your account…</Status> :
          session.data === null ? <Link className="button primary" href="/login?next=%2Fsetups%2Fnew">Sign in to share</Link> : (
            <form className={`${feature.form} ${styles.editor}`} method="post" onSubmit={submit}>
              <fieldset>
                <legend>Describe your setup</legend>
                <label>Category
                  <select name="category" value={category} onChange={(event) => setCategory(event.target.value as SetupCategory)}>
                    {categories.map((key) => <option key={key} value={key}>{setupCategories[key]}</option>)}
                  </select>
                </label>
                <label>Title<input name="title" dir="auto" minLength={4} maxLength={100} required /></label>
                <label>Summary
                  <input name="summary" dir="auto" minLength={12} maxLength={220} required aria-describedby="setup-summary-hint" />
                </label>
                <small id="setup-summary-hint">What does this setup help someone do?</small>
              </fieldset>
              <fieldset>
                <legend>What you built <span>Optional</span></legend>
                <label>Result
                  <textarea name="outcome" dir="auto" className={styles.toolsInput} rows={2} maxLength={1000}
                    placeholder="What did you make? What should someone look for?" />
                </label>
                <label>Demo, video, or project link
                  <input name="outputUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://…" />
                </label>
              </fieldset>
              <fieldset>
                <legend>How to use it</legend>
                <label>Workflow
                  <textarea name="workflow" dir="auto" rows={5} minLength={20} maxLength={6000} required aria-describedby="setup-workflow-hint" />
                </label>
                <small id="setup-workflow-hint">{workflowHints[category]}</small>
                <label>Skills or tools <small>Optional</small>
                  <textarea name="tools" dir="auto" className={styles.toolsInput} rows={2} maxLength={800} />
                </label>
                <label>Reusable prompt <small>Optional. Remove any keys or private information.</small>
                  <textarea name="prompt" dir="auto" rows={4} maxLength={4000} />
                </label>
              </fieldset>
              <fieldset>
                <legend>Source and resources <span>Optional</span></legend>
                <label>GitHub repository
                  <input name="repositoryUrl" type="url" dir="ltr" maxLength={2048} placeholder="https://github.com/owner/repository" />
                </label>
                {links.map((link, index) => (
                  <div className={styles.linkFields} key={link.id}>
                    <label>Link {index + 1} URL
                      <input type="url" dir="ltr" maxLength={2048} value={link.url} autoFocus onChange={(event) => changeLink(link.id, "url", event.target.value)} />
                    </label>
                    <label>Link {index + 1} label
                      <input dir="auto" maxLength={80} value={link.label} onChange={(event) => changeLink(link.id, "label", event.target.value)} />
                    </label>
                    <button className="button" type="button" aria-label={`Remove link ${index + 1}`} onClick={() => {
                      setLinks((current) => current.filter(({ id }) => id !== link.id));
                      requestAnimationFrame(() => addLinkButton.current?.focus());
                    }}><X size={16} aria-hidden /></button>
                  </div>
                ))}
                <button className="button" type="button" ref={addLinkButton} disabled={links.length >= 4} onClick={() => {
                  const id = nextLinkId.current++;
                  setLinks((current) => [...current, { id, label: "", url: "" }]);
                }}><Plus size={16} aria-hidden /> Add a resource link</button>
              </fieldset>
              {error && <Status error>{error}</Status>}
              <button type="submit" className="button primary" disabled={sending}>{sending ? "Publishing…" : "Publish setup"}</button>
            </form>
          )}
    </div>
  );
}

function CopyButton({ label, text, confirmation }: { label: string; text?: string; confirmation: string }) {
  const [notice, setNotice] = useState("");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text ?? new URL(window.location.pathname, window.location.origin).href);
      setNotice(confirmation);
    } catch {
      setNotice(text ? "Select the prompt text to copy it." : "Copy the link from your address bar.");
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
  return (
    <section className={styles.entrySection} aria-labelledby="setup-prompt">
      <div className={styles.promptHeader}>
        <h2 id="setup-prompt">Reusable prompt</h2>
        <CopyButton label="Copy prompt" text={prompt} confirmation="Prompt copied." />
      </div>
      <pre dir="auto">{prompt}</pre>
    </section>
  );
}

function SetupLinks({ links }: { links?: SetupLink[] }) {
  if (!links?.length) return null;
  return (
    <section className={styles.entrySection} aria-labelledby="setup-links">
      <h2 id="setup-links">Resource links</h2>
      <ul className={styles.linkList}>
        {links.map(({ label, url }, index) => (
          <li key={`${url}-${index}`}><a href={url}><Link2 size={16} aria-hidden /><span dir="auto">{label || url}</span></a></li>
        ))}
      </ul>
    </section>
  );
}

export function SetupExampleDetail({ example }: { example: SetupExample }) {
  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/setups">All setups</Back>
      <header className={styles.entryHeader}>
        <CategoryLabel category={example.category} />
        <h1>{example.title}</h1>
        <p>{example.summary}</p>
        <p className={styles.credit}>Example by {example.author}</p>
        <div className={styles.cardFooter}>
          <SetupActions outputUrl={example.outputUrl} repositoryUrl={example.repositoryUrl} guide />
          <CopyButton label="Copy setup link" confirmation="Setup link copied." />
        </div>
      </header>
      <section className={styles.entrySection} aria-labelledby="setup-result">
        <h2 id="setup-result">What was built</h2>
        <p>{example.outcome}</p>
        <div className={styles.gallery}>
          {example.images.map(({ file, caption, source }) => (
            <figure key={file}>
              <a href={source} aria-label={`View ${caption} on GitHub`}>
                <Image src={`/setup-examples/${file}`} alt={caption} width={1280} height={720}
                  sizes="(max-width: 600px) 90vw, 640px" />
              </a>
              <figcaption>{caption}</figcaption>
            </figure>
          ))}
        </div>
        <p className={styles.credit}>Images by {example.author}. <a href={example.license.url}>{example.license.label} license</a></p>
      </section>
      <section className={styles.entrySection} aria-labelledby="setup-workflow">
        <h2 id="setup-workflow">How to use it</h2>
        <p>{example.tools}</p>
        <ol className={styles.steps}>
          {example.steps.map((step) => <li key={step}>{step.split("`").map((part, index) =>
            index % 2 === 1 ? <code key={index}>{part}</code> : part)}</li>)}
        </ol>
      </section>
      <SetupLinks links={example.links} />
      <Link className="button primary" href="/setups/new">Share your setup <ArrowUpRight size={16} aria-hidden /></Link>
    </div>
  );
}

export function SetupDetail({ id, initialSetup }: { id: string; initialSetup: Setup | null }) {
  const session = useResource<Maker | null>("/auth/me");
  const resource = useResource<Setup>(initialSetup ? null : setupHref(id));
  const entry = resource.data ?? initialSetup;
  const [vote, setVote] = useState<SetupVoteResult>();

  return (
    <div className={`shell ${styles.shell} ${styles.narrow}`}>
      <Back href="/setups">All setups</Back>
      {resource.error ? <Status error>{isApiStatus(resource.error, 404) ? "Setup not found." : "Could not load this setup."}</Status> :
        !entry ? <Status>Loading setup…</Status> : (
          <>
            <header className={styles.entryHeader}>
              <CategoryLabel category={entry.category} />
              <h1 dir="auto">{entry.title}</h1>
              <p dir="auto">{entry.summary}</p>
              <div className={styles.cardFooter}>
                <SetupByline setup={entry} />
                <div className={styles.entryActions}>
                  <CopyButton label="Copy setup link" confirmation="Setup link copied." />
                  <HeartVote setup={{ ...entry, ...vote }} session={session.data} onVote={setVote} />
                </div>
              </div>
              <SetupActions outputUrl={entry.outputUrl} repositoryUrl={entry.repositoryUrl} guide />
              {session.error ? <Status error>Could not load your account. Refresh to vote.</Status> : null}
            </header>
            {entry.outcome && <section className={styles.entrySection} aria-labelledby="setup-result">
              <h2 id="setup-result">What was built</h2>
              <p dir="auto">{entry.outcome}</p>
            </section>}
            {entry.tools && <section className={styles.entrySection} aria-labelledby="setup-tools">
              <h2 id="setup-tools">Skills and tools</h2>
              <p dir="auto">{entry.tools}</p>
            </section>}
            <section className={styles.entrySection} aria-labelledby="setup-workflow">
              <h2 id="setup-workflow">How to use it</h2>
              <p dir="auto">{entry.workflow}</p>
            </section>
            {entry.prompt && <PromptBlock prompt={entry.prompt} />}
            <SetupLinks links={entry.links} />
          </>
        )}
    </div>
  );
}
